import Link from "next/link";
import { logBookingOutcome } from "@/app/dashboard/actions";
import { LeaderboardTable } from "@/components/LeaderboardTable";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/FormControls";
import { offerDisplayName } from "@/lib/offers";
import { BOOKING_OUTCOMES, formatRate, type BookingOutcome, type LeaderboardEntry, type OfferLeaderboard, type PerformanceLine, type UnmatchedLine } from "@/lib/metrics";
import { outcomeLabel } from "@/lib/outcomes";

export interface OutcomeBookingRow {
  id: string;
  offerKey: string;
  prospectName: string | null;
  prospectEmail: string;
  setterName: string | null;
  appointmentText: string | null;
  outcome: BookingOutcome | null;
  reportDate: string;
}

const UNMATCHED_REASON: Record<UnmatchedLine["reason"], string> = {
  "unreadable-counts": "Counts were not whole numbers, so nothing was added",
  "missing-prospect": "No prospect email, so this was not counted as a booking",
  "unknown-offer": "Offer was not recognized",
  "unknown-caller": "Caller did not match the roster",
  "ambiguous-day": "This day already had more than one report, so it was not merged",
};

const TABS = [
  { id: "performance", label: "Caller Performance" },
  { id: "leaderboard", label: "Leaderboard" },
] as const;

export function FloorBoard({
  tab,
  hrefFor,
  performance,
  leaderboard,
  bookedLeaderboard,
  bookedByOffer,
  pilotLabel,
  yesterday,
  reconciledYesterday,
  bookings,
  unmatched,
}: {
  tab: "performance" | "leaderboard";
  hrefFor: (tab: "performance" | "leaderboard") => string;
  performance: PerformanceLine[];
  leaderboard: LeaderboardEntry[];
  bookedLeaderboard: LeaderboardEntry[];
  bookedByOffer: OfferLeaderboard[];
  pilotLabel: string;
  yesterday: string;
  reconciledYesterday: boolean;
  bookings: OutcomeBookingRow[];
  unmatched: UnmatchedLine[];
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <nav className="flex gap-1 border-b border-slate-200" aria-label="Performance boards">
          {TABS.map((item) => (
            <Link
              key={item.id}
              href={hrefFor(item.id)}
              aria-current={tab === item.id ? "page" : undefined}
              className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${
                tab === item.id
                  ? "border-blue-600 text-blue-700"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <p className="max-w-xl text-xs text-slate-500">
          {pilotLabel}. Dials and contacts come from end-of-day reports. Booked calls come from
          handoff forms. Shows and closes come from logged outcomes.
          {reconciledYesterday ? ` Yesterday (${yesterday}) was rebuilt from those sources.` : null}
        </p>
      </div>

      {tab === "performance" ? (
        <Card className="p-0">
          <PerformanceTable rows={performance} />
        </Card>
      ) : (
        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 text-lg font-semibold text-slate-900">Leaderboard</h2>
            <LeaderboardTable entries={leaderboard} />
          </Card>
          <Card>
            <h2 className="text-lg font-semibold text-slate-900">Booked calls</h2>
            <p className="mb-3 text-sm text-slate-500">
              Ranked by booked calls. A reschedule stays one booking, and the number typed on the end-of-day
              form is not added again.
            </p>
            <LeaderboardTable entries={bookedLeaderboard} />
          </Card>
          {bookedByOffer.length > 1
            ? bookedByOffer.map((board) => (
                <Card key={board.offerKey}>
                  <h2 className="mb-3 text-lg font-semibold text-slate-900">
                    Booked calls · {offerDisplayName(board.offerKey)}
                  </h2>
                  <LeaderboardTable entries={board.entries} />
                </Card>
              ))
            : null}
        </div>
      )}

      {unmatched.length > 0 ? (
        <Card className="p-0">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-lg font-semibold text-slate-900">Needs a match</h2>
            <p className="text-sm text-slate-500">
              These submissions are stored and left off the totals. They are not credited to another caller or offer.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2">Caller</th>
                  <th className="px-3 py-2">Offer</th>
                  <th className="px-3 py-2 text-right">Dials</th>
                  <th className="px-3 py-2 text-right">Contacts</th>
                  <th className="px-3 py-2 text-right">Bookings</th>
                  <th className="px-5 py-2">Why it is held</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {unmatched.map((row) => (
                  <tr key={`${row.callerKey}-${row.offerKey}-${row.reason}`}>
                    <td className="px-5 py-2 font-medium text-slate-800">{row.callerName}</td>
                    <td className="px-3 py-2">{offerDisplayName(row.offerKey)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{row.dials}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{row.contacts}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{row.bookings}</td>
                    <td className="px-5 py-2">{UNMATCHED_REASON[row.reason]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {bookings.length > 0 ? (
        <Card className="p-0">
          <div className="border-b border-slate-100 px-5 py-4">
            <h2 className="text-lg font-semibold text-slate-900">Bookings</h2>
            <p className="text-sm text-slate-500">One outcome per booking. A reschedule stays a single booking.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2">Booked</th>
                  <th className="px-3 py-2">Prospect</th>
                  <th className="px-3 py-2">Offer</th>
                  <th className="px-3 py-2">Setter</th>
                  <th className="px-3 py-2">Appointment</th>
                  <th className="px-5 py-2">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {bookings.map((booking) => (
                  <tr key={booking.id} className="align-top">
                    <td className="whitespace-nowrap px-5 py-3">{booking.reportDate}</td>
                    <td className="px-3 py-3">
                      <p className="font-medium text-slate-900">{booking.prospectName ?? "Unnamed"}</p>
                      <p className="text-xs text-slate-400">{booking.prospectEmail}</p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">{offerDisplayName(booking.offerKey)}</td>
                    <td className="whitespace-nowrap px-3 py-3">{booking.setterName ?? "—"}</td>
                    <td className="max-w-xs px-3 py-3">{booking.appointmentText ?? "—"}</td>
                    <td className="px-5 py-3">
                      <form action={logBookingOutcome} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="bookingId" value={booking.id} />
                        <Select
                          id={`outcome-${booking.id}`}
                          name="outcome"
                          required
                          defaultValue={booking.outcome ?? ""}
                          className="w-36"
                          aria-label={`Outcome for ${booking.prospectName ?? booking.prospectEmail}`}
                        >
                          <option value="" disabled>
                            Choose
                          </option>
                          {BOOKING_OUTCOMES.map((outcome) => (
                            <option key={outcome} value={outcome}>
                              {outcomeLabel(outcome)}
                            </option>
                          ))}
                        </Select>
                        <Button type="submit" size="sm">
                          Log outcome
                        </Button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

function PerformanceTable({ rows }: { rows: PerformanceLine[] }) {
  if (rows.length === 0) {
    return <p className="p-6 text-sm text-slate-500">No results for the offers on this board yet.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-slate-600">
        <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-2">Caller</th>
            <th className="px-3 py-2">Offer</th>
            <th className="px-3 py-2 text-right">Dials</th>
            <th className="px-3 py-2 text-right">Contacts</th>
            <th className="px-3 py-2 text-right">Bookings</th>
            <th className="px-3 py-2 text-right">Shows</th>
            <th className="px-3 py-2 text-right">Closes</th>
            <th className="px-3 py-2 text-right">Contact</th>
            <th className="px-3 py-2 text-right">Book</th>
            <th className="px-3 py-2 text-right">Show</th>
            <th className="px-3 py-2 text-right">Close</th>
            <th className="px-4 py-2 text-right">EOD booked</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={`${row.callerKey}-${row.offerKey}`} className="even:bg-slate-50/60">
              <td className="whitespace-nowrap px-4 py-2 font-medium text-slate-800">{row.callerName}</td>
              <td className="whitespace-nowrap px-3 py-2">{offerDisplayName(row.offerKey)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{row.dials}</td>
              <td className="px-3 py-2 text-right tabular-nums">{row.contacts}</td>
              <td className="px-3 py-2 text-right tabular-nums">{row.bookings}</td>
              <td className="px-3 py-2 text-right tabular-nums">{row.shows}</td>
              <td className="px-3 py-2 text-right tabular-nums">{row.closes}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatRate(row.contactRate)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatRate(row.bookingRate)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatRate(row.showRate)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{formatRate(row.closeRate)}</td>
              <td className="px-4 py-2 text-right tabular-nums text-slate-400">{row.reportedBookings}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
