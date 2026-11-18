import { readFileSync } from "node:fs";
import { resolveEodClient } from "../src/lib/eodAttribution";
import { parseEodCsv, type EodCsvRow } from "../src/lib/eodCsv";
import { formatIsoDate } from "../src/lib/eodDate";
import { matchByName } from "../src/lib/nameMatch";

const usage = `Usage: npx tsx scripts/import-eod-csv.ts <file.csv> [--client "ABCNS"] [--create-clients] [--write]

Reads a CSV export of one Google Sheet tab (or the EOD_Log tab). The first row
that has a date, a caller, and a metric is the header. A title row above it is ignored.

Without --write, this prints what would change and does not insert or update rows.
--create-clients creates missing client records, and only does so together with --write.
Callers are never created. Add them in Admin first, using the same email as the sheet.

Point DATABASE_URL at the database you mean to fill before running this.
`;

interface Cli {
  file: string;
  clientName: string | null;
  write: boolean;
  createClients: boolean;
}

function parseArgs(argv: string[]): Cli | { help: true } {
  if (argv.length === 0 || argv.includes("--help")) return { help: true };
  let file: string | null = null;
  let clientName: string | null = null;
  let write = false;
  let createClients = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--write") write = true;
    else if (arg === "--create-clients") createClients = true;
    else if (arg === "--client") {
      clientName = argv[index + 1] ?? null;
      index += 1;
      if (!clientName || clientName.startsWith("--")) {
        throw new Error("--client needs a name, for example --client \"ABCNS\".");
      }
    } else if (!arg.startsWith("--") && !file) file = arg;
    else throw new Error(`Unknown argument ${arg}`);
  }
  if (!file) throw new Error("Give the path to a CSV file.");
  return { file, clientName, write, createClients };
}

function databaseHost(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return "unparseable";
  }
}

type CallerRow = { id: string; name: string; email: string };
type ClientRow = { id: string; name: string; offers: { id: string; name: string; clientId: string }[] };

function matchCaller(callers: CallerRow[], row: EodCsvRow) {
  if (row.callerEmail) {
    const matches = callers.filter((caller) => caller.email.toLowerCase() === row.callerEmail!.toLowerCase());
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) return "ambiguous" as const;
    return null;
  }
  return matchByName(callers, row.callerName);
}

async function main() {
  const parsedArgs = parseArgs(process.argv.slice(2));
  if ("help" in parsedArgs) {
    console.log(usage);
    process.exit(process.argv.includes("--help") ? 0 : 1);
  }

  const text = readFileSync(parsedArgs.file, "utf8");
  const rows = parseEodCsv(text, { clientName: parsedArgs.clientName ?? undefined });
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is not set. This script did not read or write a database.");
    process.exit(1);
  }

  console.log(`${parsedArgs.write ? "Writing" : "Dry run"} against ${databaseHost(process.env.DATABASE_URL)}`);
  const { prisma } = await import("../src/lib/prisma");
  const { saveEodReport } = await import("../src/lib/saveEodReport");

  const [callers, clientRecords, links] = await Promise.all([
    prisma.caller.findMany({ where: { role: "CALLER" }, select: { id: true, name: true, email: true } }),
    prisma.client.findMany({ include: { offers: { select: { id: true, name: true, clientId: true } } } }),
    prisma.callerOffer.findMany({ select: { callerId: true, offerId: true } }),
  ]);
  const clients: ClientRow[] = clientRecords.map((client) => ({
    id: client.id,
    name: client.name,
    offers: client.offers,
  }));
  const offersFor = () => clients.flatMap((client) => client.offers);
  const offerIdsFor = (callerId: string) =>
    links.filter((link) => link.callerId === callerId).map((link) => link.offerId);

  let created = 0;
  let updated = 0;
  let skipped = 0;
  const clientsCreated: string[] = [];

  for (const row of rows) {
    if (row.error || !row.reportDate) {
      skipped += 1;
      console.log(`skip line ${row.line}: ${row.error ?? "Missing date"}`);
      continue;
    }

    const caller = matchCaller(callers, row);
    if (caller === "ambiguous" || !caller) {
      skipped += 1;
      console.log(
        `skip line ${row.line}: ${caller === "ambiguous" ? "ambiguous caller" : "no matching caller"} (${row.callerEmail ?? row.callerName})`,
      );
      continue;
    }

    if (row.clientName && matchByName(clients, row.clientName) === null && parsedArgs.createClients) {
      const name = row.clientName.trim();
      if (parsedArgs.write) {
        const createdClient = await prisma.client.create({ data: { name } });
        clients.push({ id: createdClient.id, name: createdClient.name, offers: [] });
      } else {
        clients.push({ id: `pending:${name.toLowerCase()}`, name, offers: [] });
      }
      clientsCreated.push(name);
      console.log(`${parsedArgs.write ? "created" : "would create"} client ${name}`);
    }

    const attributed = resolveEodClient({
      clientName: row.clientName,
      offerName: row.offerName,
      clients,
      offers: offersFor(),
      callerOfferIds: offerIdsFor(caller.id),
    });
    if (!attributed.clientId || attributed.clientId.startsWith("pending:")) {
      if (!parsedArgs.write && attributed.clientId?.startsWith("pending:")) {
        created += 1;
        console.log(
          `would import line ${row.line}: ${caller.name} ${formatIsoDate(row.reportDate)} ${row.clientName} (new client)`,
        );
        continue;
      }
      skipped += 1;
      console.log(`skip line ${row.line}: ${attributed.warning ?? "No client"}`);
      continue;
    }

    const existingWithOffer = await prisma.eodSubmission.findFirst({
      where: {
        callerId: caller.id,
        reportDate: row.reportDate,
        offerId: attributed.offerId,
      },
      select: { id: true },
    });
    const existing =
      existingWithOffer ??
      (attributed.offerId
        ? await prisma.eodSubmission.findFirst({
            where: {
              callerId: caller.id,
              reportDate: row.reportDate,
              offerId: null,
              OR: [{ clientId: null }, { clientId: attributed.clientId }],
            },
            select: { id: true },
          })
        : null);
    const verb = existing ? "update" : "import";
    if (!parsedArgs.write) {
      if (existing) updated += 1;
      else created += 1;
      console.log(`would ${verb} line ${row.line}: ${caller.name} ${formatIsoDate(row.reportDate)} ${row.clientName}`);
      continue;
    }

    await saveEodReport(
      caller.id,
      attributed.offerId,
      row.reportDate,
      {
        dials: row.dials,
        pickups: row.pickups,
        sets: row.sets,
        leads: row.leads,
        notes: row.notes,
        observations: row.observations,
        problems: row.problems,
        wins: row.wins,
        objections: row.objections,
      },
      { clientId: attributed.clientId },
    );
    if (existing) updated += 1;
    else created += 1;
    console.log(`${existing ? "updated" : "imported"} line ${row.line}: ${caller.name} ${formatIsoDate(row.reportDate)}`);
  }

  console.log(
    `${parsedArgs.write ? "Done" : "Dry run"}. ${created} new, ${updated} updated, ${skipped} skipped.` +
      (clientsCreated.length > 0 ? ` Clients: ${clientsCreated.join(", ")}.` : ""),
  );
  await prisma.$disconnect();
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
