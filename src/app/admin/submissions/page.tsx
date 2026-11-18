import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Label, Select, TextInput, Textarea } from "@/components/ui/FormControls";
import { eodReportDateFromInstant, formatIsoDate } from "@/lib/eodDate";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { prisma } from "@/lib/prisma";
import {
  createEodSubmissionAdmin,
  deleteEodSubmission,
  updateEodSubmission,
} from "@/app/admin/actions";

const PAGE_SIZE = 25;
const TH = "border-b border-slate-200 bg-slate-50 px-3 py-2";

export default async function SubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; clientId?: string; offerId?: string }>;
}) {
  await auth.protect();
  const admin = await getCallerForCurrentUser();
  if (!admin || admin.role !== "ADMIN") {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-800">
          Admin access required
        </h1>
      </div>
    );
  }

  const { q, page: pageParam, clientId, offerId } = await searchParams;
  const page = Math.max(1, Number(pageParam) || 1);

  const where = {
    ...(q ? { caller: { name: { contains: q, mode: "insensitive" as const } } } : {}),
    ...(clientId ? { clientId } : {}),
    ...(offerId ? { offerId } : {}),
  };

  const [submissions, totalCount, callers, clients, offers] = await Promise.all([
    prisma.eodSubmission.findMany({
      where,
      include: { caller: true },
      orderBy: { reportDate: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
    prisma.eodSubmission.count({ where }),
    prisma.caller.findMany({ orderBy: { name: "asc" } }),
    prisma.client.findMany({ orderBy: { name: "asc" } }),
    prisma.offer.findMany({ include: { client: true }, orderBy: { name: "asc" } }),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const extraParams = `${q ? `&q=${encodeURIComponent(q)}` : ""}${
    clientId ? `&clientId=${encodeURIComponent(clientId)}` : ""
  }${offerId ? `&offerId=${encodeURIComponent(offerId)}` : ""}`;
  const pageLink = (targetPage: number) =>
    `/admin/submissions?page=${targetPage}${extraParams}`;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-6 py-10">
      <div>
        <Link href="/admin" className="text-sm text-slate-500 hover:text-slate-700">
          ← Back to admin
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-800">
          End-of-day submissions
        </h1>
        <p className="text-slate-500">
          Every report logged, across every caller. Edit or remove any row.
        </p>
      </div>

      <Card>
        <h2 className="mb-4 text-lg font-semibold text-slate-800">Add a report</h2>
        <form
          action={createEodSubmissionAdmin}
          className="flex flex-wrap items-end gap-2"
        >
          <div>
            <Label htmlFor="callerId">Caller</Label>
            <Select id="callerId" name="callerId" required className="w-40">
              {callers.map((caller) => (
                <option key={caller.id} value={caller.id}>
                  {caller.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="reportOfferId">Offer</Label>
            <Select id="reportOfferId" name="offerId" className="w-44">
              <option value="">Caller&apos;s only offer / none</option>
              {offers.map((offer) => (
                <option key={offer.id} value={offer.id}>
                  {offer.client.name} — {offer.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="reportDate">Date</Label>
            <TextInput
              id="reportDate"
              name="reportDate"
              type="date"
              defaultValue={formatIsoDate(eodReportDateFromInstant(new Date()))}
              required
              className="w-36"
            />
          </div>
          <div>
            <Label htmlFor="dials">Dials</Label>
            <TextInput id="dials" name="dials" type="number" defaultValue={0} className="w-20" />
          </div>
          <div>
            <Label htmlFor="pickups">Pickups</Label>
            <TextInput id="pickups" name="pickups" type="number" defaultValue={0} className="w-20" />
          </div>
          <div>
            <Label htmlFor="sets">Sets</Label>
            <TextInput id="sets" name="sets" type="number" defaultValue={0} className="w-20" />
          </div>
          <div>
            <Label htmlFor="leads">Leads</Label>
            <TextInput id="leads" name="leads" type="number" defaultValue={0} className="w-20" />
          </div>
          <div className="min-w-[10rem] flex-1">
            <Label htmlFor="notes">Notes</Label>
            <Textarea id="notes" name="notes" rows={1} />
          </div>
          <div className="min-w-[10rem]">
            <Label htmlFor="recordingLinks">Recordings</Label>
            <Textarea
              id="recordingLinks"
              name="recordingLinks"
              rows={1}
              placeholder="One link per line"
            />
          </div>
          <Button type="submit" variant="primary" size="sm">
            Add
          </Button>
        </form>
      </Card>

      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-800">All reports</h2>
          <form method="GET" className="flex items-center gap-2">
            <TextInput
              type="search"
              name="q"
              defaultValue={q ?? ""}
              placeholder="Search by caller name"
              className="w-64"
            />
            <Select name="clientId" defaultValue={clientId ?? ""} className="w-40">
              <option value="">All clients</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </Select>
            <Select name="offerId" defaultValue={offerId ?? ""} className="w-48">
              <option value="">All offers</option>
              {offers.map((offer) => (
                <option key={offer.id} value={offer.id}>
                  {offer.client.name} — {offer.name}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="secondary" size="sm">
              Search
            </Button>
            {q || clientId || offerId ? (
              <Link
                href="/admin/submissions"
                className="text-sm text-slate-500 hover:text-slate-700"
              >
                Clear
              </Link>
            ) : null}
          </form>
        </div>
        {submissions.length === 0 ? (
          <p className="text-sm text-slate-500">
            {q || clientId || offerId ? "No reports match these filters." : "No reports logged yet."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            {submissions.map((submission) => (
              <form
                key={`form-${submission.id}`}
                id={`eod-${submission.id}`}
                action={updateEodSubmission}
              >
                <input type="hidden" name="submissionId" value={submission.id} />
                <input type="hidden" name="callerId" value={submission.callerId} />
              </form>
            ))}
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className={TH}>Caller</th>
                  <th className={TH}>Date</th>
                  <th className={`${TH} text-right`}>Dials</th>
                  <th className={`${TH} text-right`}>Pickups</th>
                  <th className={`${TH} text-right`}>Sets</th>
                  <th className={`${TH} text-right`}>Leads</th>
                  <th className={TH}>Notes</th>
                  <th className={TH}>Recordings</th>
                  <th className={TH} />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {submissions.map((submission) => {
                  const formId = `eod-${submission.id}`;
                  return (
                    <tr
                      key={`${submission.id}-${submission.updatedAt.getTime()}`}
                      className="align-top even:bg-slate-50/60 hover:bg-blue-50/60"
                    >
                      <td className="px-3 py-1.5 font-medium whitespace-nowrap text-slate-800">
                        {submission.caller.name}
                      </td>
                      <td className="px-3 py-1.5">
                        <TextInput
                          form={formId}
                          name="reportDate"
                          type="date"
                          defaultValue={submission.reportDate.toISOString().slice(0, 10)}
                          className="w-36"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <TextInput
                          form={formId}
                          name="dials"
                          type="number"
                          defaultValue={submission.dials}
                          className="w-16 text-right tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <TextInput
                          form={formId}
                          name="pickups"
                          type="number"
                          defaultValue={submission.pickups}
                          className="w-16 text-right tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <TextInput
                          form={formId}
                          name="sets"
                          type="number"
                          defaultValue={submission.sets}
                          className="w-16 text-right tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <TextInput
                          form={formId}
                          name="leads"
                          type="number"
                          defaultValue={submission.leads}
                          className="w-16 text-right tabular-nums"
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <Textarea
                          form={formId}
                          name="notes"
                          rows={1}
                          defaultValue={submission.notes ?? ""}
                          className="min-w-[8rem]"
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <Textarea
                          form={formId}
                          name="recordingLinks"
                          rows={1}
                          defaultValue={submission.recordingLinks.join("\n")}
                          className="min-w-[8rem]"
                        />
                      </td>
                      <td className="px-3 py-1.5">
                        <div className="flex gap-2">
                          <Button form={formId} type="submit" variant="secondary" size="sm">
                            Save
                          </Button>
                          <Button
                            form={formId}
                            type="submit"
                            variant="danger"
                            size="sm"
                            formAction={deleteEodSubmission}
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {totalPages > 1 ? (
          <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
            <span>
              Page {page} of {totalPages} ({totalCount} total)
            </span>
            <div className="flex gap-2">
              {page > 1 ? (
                <Link
                  href={pageLink(page - 1)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-50"
                >
                  ← Previous
                </Link>
              ) : null}
              {page < totalPages ? (
                <Link
                  href={pageLink(page + 1)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs hover:bg-slate-50"
                >
                  Next →
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
