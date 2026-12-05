import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Label, Select, TextInput } from "@/components/ui/FormControls";
import { directory, hasStoredDirectory } from "@/lib/directory";
import { refreshDirectory } from "@/lib/directoryStore";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { normalizeOfferLabel } from "@/lib/offers";
import {
  deleteCallerMatch,
  deleteClient,
  saveCallerMatch,
  saveClient,
  saveSettings,
} from "@/app/admin/directory/actions";

export const dynamic = "force-dynamic";

export default async function DirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  await auth.protect();
  const admin = await getCallerForCurrentUser();
  if (!admin || admin.role !== "ADMIN") {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-800">Admin access required</h1>
      </div>
    );
  }

  await refreshDirectory({ force: true });
  const { saved, error } = await searchParams;
  const current = directory();
  const offers = [...current.offers].sort((a, b) => a.canonical.localeCompare(b.canonical));
  const matches = [
    ...Object.entries(current.callerEmailAliases),
    ...Object.entries(current.callerNameAliases),
  ].sort(([a], [b]) => a.localeCompare(b));
  const playerOfferKey =
    current.offers.find((offer) => offer.canonical === current.tallyForms.playerHandoff?.offer)?.key ?? "";

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
      <div>
        <Link href="/admin" className="text-sm text-slate-500 hover:text-slate-700">
          ← Back to admin
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900">Client directory</h1>
        <p className="text-sm text-slate-500">
          How the app recognizes your clients and callers when reports and handoffs come in. Changes apply within
          a minute.
        </p>
        {!hasStoredDirectory() ? (
          <p className="mt-2 text-sm text-slate-500">
            This is the starting list. Your first save stores it in the app.
          </p>
        ) : null}
      </div>

      {saved ? (
        <p className="rounded-lg border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800">{saved}</p>
      ) : null}
      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{error}</p>
      ) : null}

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-800">Clients</h2>
          <p className="text-sm text-slate-500">
            Separate entries with commas. &ldquo;Also called&rdquo; is every way people type the client&apos;s name
            on forms and the roster. &ldquo;Client inboxes&rdquo; are the emails setters type on the handoff form.
            &ldquo;Whole domains&rdquo; counts every email at that domain as this client.
          </p>
        </div>

        {offers.map((offer) => (
          <Card key={offer.key} className="space-y-3">
            <form action={saveClient} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="key" value={offer.key} />
              <div>
                <Label htmlFor={`name-${offer.key}`}>Client name</Label>
                <TextInput id={`name-${offer.key}`} name="canonical" defaultValue={offer.canonical} required />
              </div>
              <div>
                <Label htmlFor={`aliases-${offer.key}`}>Also called</Label>
                <TextInput
                  id={`aliases-${offer.key}`}
                  name="aliases"
                  defaultValue={offer.aliases
                    .filter((alias) => alias !== normalizeOfferLabel(offer.canonical))
                    .join(", ")}
                />
              </div>
              <div>
                <Label htmlFor={`emails-${offer.key}`}>Client inboxes</Label>
                <TextInput id={`emails-${offer.key}`} name="emails" defaultValue={offer.emails.join(", ")} />
              </div>
              <div>
                <Label htmlFor={`domains-${offer.key}`}>Whole domains</Label>
                <TextInput id={`domains-${offer.key}`} name="domains" defaultValue={offer.domains.join(", ")} />
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" variant="primary" size="sm">
                  Save {offer.canonical}
                </Button>
              </div>
            </form>
            <form action={deleteClient}>
              <input type="hidden" name="key" value={offer.key} />
              <Button type="submit" variant="secondary" size="sm">
                Remove {offer.canonical}
              </Button>
            </form>
          </Card>
        ))}

        <Card>
          <h3 className="mb-3 font-medium text-slate-800">Add a client</h3>
          <form action={saveClient} className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="new-name">Client name</Label>
              <TextInput id="new-name" name="canonical" required />
            </div>
            <div>
              <Label htmlFor="new-aliases">Also called</Label>
              <TextInput id="new-aliases" name="aliases" />
            </div>
            <div>
              <Label htmlFor="new-emails">Client inboxes</Label>
              <TextInput id="new-emails" name="emails" />
            </div>
            <div>
              <Label htmlFor="new-domains">Whole domains</Label>
              <TextInput id="new-domains" name="domains" />
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" variant="primary" size="sm">
                Add client
              </Button>
            </div>
          </form>
        </Card>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-800">Caller matches</h2>
          <p className="text-sm text-slate-500">
            When a caller fills a form with a different email or a different spelling of their name, match it to
            the email on the roster so their numbers land on the right person.
          </p>
        </div>
        <Card className="space-y-4">
          {matches.length === 0 ? <p className="text-sm text-slate-500">No caller matches yet.</p> : null}
          {matches.length > 0 ? (
            <ul className="divide-y divide-slate-100">
              {matches.map(([typed, rosterEmail]) => (
                <li key={typed} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="text-slate-700">
                    {typed} <span className="text-slate-400">→</span> {rosterEmail}
                  </span>
                  <form action={deleteCallerMatch}>
                    <input type="hidden" name="typed" value={typed} />
                    <Button type="submit" variant="secondary" size="sm">
                      Remove
                    </Button>
                  </form>
                </li>
              ))}
            </ul>
          ) : null}
          <form action={saveCallerMatch} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div>
              <Label htmlFor="typed">What they typed (email or name)</Label>
              <TextInput id="typed" name="typed" required />
            </div>
            <div>
              <Label htmlFor="rosterEmail">Their roster email</Label>
              <TextInput id="rosterEmail" name="rosterEmail" type="email" required />
            </div>
            <Button type="submit" variant="primary" size="sm">
              Add match
            </Button>
          </form>
        </Card>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-800">Settings</h2>
          <p className="text-sm text-slate-500">
            The pilot client is the one Caller Performance shows until every client is turned on. Tally form ids
            are the last part of each form&apos;s link, such as tally.so/r/<strong>abc123</strong>.
          </p>
        </div>
        <Card>
          <form action={saveSettings} className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="pilotOfferKey">Pilot client</Label>
              <Select id="pilotOfferKey" name="pilotOfferKey" defaultValue={current.pilotOfferKey}>
                {offers.map((offer) => (
                  <option key={offer.key} value={offer.key}>
                    {offer.canonical}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="eodForms">End-of-day Tally forms</Label>
              <TextInput id="eodForms" name="eodForms" defaultValue={current.tallyForms.eod.join(", ")} />
            </div>
            <div>
              <Label htmlFor="handoffForms">Handoff Tally forms</Label>
              <TextInput
                id="handoffForms"
                name="handoffForms"
                defaultValue={current.tallyForms.handoff.join(", ")}
              />
            </div>
            <div>
              <Label htmlFor="playerFormId">Player handoff Tally form</Label>
              <TextInput
                id="playerFormId"
                name="playerFormId"
                defaultValue={current.tallyForms.playerHandoff?.formId ?? ""}
              />
            </div>
            <div>
              <Label htmlFor="playerOfferKey">Player handoff form belongs to</Label>
              <Select id="playerOfferKey" name="playerOfferKey" defaultValue={playerOfferKey}>
                <option value="">No client</option>
                {offers.map((offer) => (
                  <option key={offer.key} value={offer.key}>
                    {offer.canonical}
                  </option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" variant="primary" size="sm">
                Save settings
              </Button>
            </div>
          </form>
        </Card>
      </section>
    </div>
  );
}
