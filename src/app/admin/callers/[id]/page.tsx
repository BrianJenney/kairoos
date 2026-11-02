import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { TextInput, Textarea } from "@/components/ui/FormControls";
import { getCallerForCurrentUser } from "@/lib/getCallerForCurrentUser";
import { prisma } from "@/lib/prisma";
import { deleteEodSubmission, updateEodSubmission } from "@/app/admin/actions";

const TH = "border-b border-slate-200 bg-slate-50 px-3 py-2";

export default async function CallerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sort?: string }>;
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

  const { id } = await params;
  const { sort } = await searchParams;
  const sortOrder = sort === "asc" ? "asc" : "desc";

  const caller = await prisma.caller.findUnique({
    where: { id },
    include: {
      eodSubmissions: { orderBy: { reportDate: sortOrder } },
    },
  });

  if (!caller) notFound();

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-6 py-10">
      <div>
        <Link href="/admin" className="text-sm text-slate-500 hover:text-slate-700">
          ← Back to admin
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-800">
          {caller.name}
        </h1>
        <p className="text-slate-500">{caller.email}</p>
      </div>

      <Card>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-800">
            End-of-day reports
          </h2>
          <Link
            href={`/admin/callers/${caller.id}?sort=${sortOrder === "desc" ? "asc" : "desc"}`}
            className="text-sm text-blue-600 hover:underline"
          >
            Sort: {sortOrder === "desc" ? "Newest first" : "Oldest first"} ↕
          </Link>
        </div>
        {caller.eodSubmissions.length === 0 ? (
          <p className="text-sm text-slate-500">No reports logged yet.</p>
        ) : (
          <div className="overflow-x-auto">
            {caller.eodSubmissions.map((submission) => (
              <form
                key={`form-${submission.id}`}
                id={`eod-${submission.id}`}
                action={updateEodSubmission}
              >
                <input type="hidden" name="submissionId" value={submission.id} />
                <input type="hidden" name="callerId" value={caller.id} />
              </form>
            ))}
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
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
                {caller.eodSubmissions.map((submission) => {
                  const formId = `eod-${submission.id}`;
                  return (
                    <tr
                      key={`${submission.id}-${submission.updatedAt.getTime()}`}
                      className="align-top even:bg-slate-50/60 hover:bg-blue-50/60"
                    >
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
                          className="min-w-[10rem]"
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
      </Card>
    </div>
  );
}
