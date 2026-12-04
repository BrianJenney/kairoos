import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dateFromIso, ljubljanaDate, ljubljanaYesterday, shouldRebuildYesterday, zonedParts } from "./ljubljanaTime";
import {
  aggregateDaily,
  applyReconciledSnapshot,
  sumPerformance,
  toLeaderboard,
  type DailySourceBooking,
  type DailySourceEod,
} from "./metrics";
import {
  canonicalizeOfferName,
  offerAllowed,
  offerFromClientEmail,
  PILOT_OFFER_KEY,
  resolveAllowlist,
} from "./offers";
import { canLogOutcome } from "./outcomes";
import { interpretRosterRow, matchCaller, type DirectoryEntry } from "./roster";
import { applyParsed, bookingKey, emptyFold, setOutcome, type FoldState } from "./tallyFold";
import { parseTallyPayload } from "./tallyParse";

const directory: DirectoryEntry[] = [
  {
    id: "caller_alex",
    name: "Alex Setter",
    email: "alex.setter@example.com",
    rosterEmail: null,
    rosterStatus: "ACTIVE",
  },
  {
    id: "caller_claudia",
    name: "Claudia Diaconu",
    email: "claudiaeleven@proton.me",
    rosterEmail: null,
    rosterStatus: "ACTIVE",
  },
  {
    id: "caller_fetni",
    name: "Fetni Bourhane",
    email: "bourhane.fetni7009@gmail.com",
    rosterEmail: null,
    rosterStatus: "ACTIVE",
  },
  {
    id: "caller_sam",
    name: "Sam Setter",
    email: "sam.setter@example.com",
    rosterEmail: null,
    rosterStatus: "ACTIVE",
  },
];

function ingest(state: FoldState, payload: unknown, now?: Date) {
  const parsed = parseTallyPayload(payload, now);
  if (!parsed.ok) throw new Error(parsed.error);
  return applyParsed(state, parsed, directory);
}

function sources(state: FoldState): { eods: DailySourceEod[]; bookings: DailySourceBooking[] } {
  return {
    eods: [...state.eods.values()].map((row) => ({
      callerKey: row.callerKey,
      callerId: row.callerId,
      callerName: row.callerName,
      offerKey: row.offerKey,
      reportDate: row.reportDate,
      dials: row.dials,
      contacts: row.contacts,
      reportedBookings: row.reportedBookings,
      excluded: row.countsExcluded,
    })),
    bookings: [...state.bookings.values()].map((row) => ({
      callerKey: row.callerKey,
      callerId: row.callerId,
      callerName: row.callerName,
      offerKey: row.offerKey,
      reportDate: row.reportDate,
      outcome: row.outcome,
      excluded: row.countExcluded,
    })),
  };
}

function yummyEod(submissionId: string, dials = 120) {
  return {
    eventId: `evt_${submissionId}`,
    createdAt: "2026-11-24T19:50:37.000Z",
    data: {
      submissionId,
      formId: "Y5XvbB",
      createdAt: "2026-11-24T19:50:37.000Z",
      fields: [
        { label: "NAME", value: "Alex Setter" },
        { label: "YOUR EMAIL", value: "alex.setter@example.com" },
        { label: "NAME OF THE COMPANY", value: ["YUMMY IMAGE MEDIA"] },
        { label: "DIALS TODAY", value: dials },
        { label: "CONTACTS TODAY", value: 31 },
        { label: "CALLS BOOKED TODAY", value: 2 },
      ],
    },
  };
}

function yummyHandoff(submissionId: string, prospectEmail: string, when: string) {
  return {
    eventId: `evt_${submissionId}`,
    data: {
      submissionId,
      formId: "kbdBoe",
      createdAt: "2026-11-24T19:10:46.000Z",
      fields: [
        { label: "Prospect's name", value: "Jordan Hale" },
        { label: "Prospect's email", value: prospectEmail },
        { label: "Date and Time ", value: when },
        { label: "Client’s email", value: "skool@yummyimagemedia.com" },
        { label: "Your email", value: "alex.setter@example.com" },
      ],
    },
  };
}

describe("offer names and handoff inboxes", () => {
  it("collapses Yummy labels and maps skool@ to Yummy Image Media", () => {
    const labels = ["Yummy Image Media", "YUMMY IMAGE MEDIA", "Yummy Media"];
    const keys = labels.map((label) => canonicalizeOfferName(label)?.key);
    assert.deepEqual(keys, [PILOT_OFFER_KEY, PILOT_OFFER_KEY, PILOT_OFFER_KEY]);
    assert.equal(offerFromClientEmail("skool@yummyimagemedia.com")?.canonical, "Yummy Image Media");
    assert.equal(offerFromClientEmail("anthony@yummyimagemedia.com")?.key, PILOT_OFFER_KEY);
    assert.equal(offerFromClientEmail("new.inbox@yummyimagemedia.com")?.key, PILOT_OFFER_KEY);
  });

  it("adds ST8 and leaves an unknown inbox unmatched", () => {
    assert.equal(canonicalizeOfferName("ST8")?.canonical, "ST8 Creative Solutions");
    assert.equal(canonicalizeOfferName("ST8 Creative Solutions")?.key, "st8");
    assert.equal(offerFromClientEmail("someone@example.com"), null);
    assert.equal(offerFromClientEmail("tobi@ricfittraining.com")?.canonical, "RicFit");
  });

  it("keeps the new board on the pilot offer until the allowlist is opened", () => {
    assert.deepEqual(resolveAllowlist(undefined), [PILOT_OFFER_KEY]);
    assert.equal(offerAllowed("ricfit", resolveAllowlist(undefined)), false);
    assert.equal(offerAllowed("ricfit", resolveAllowlist("*")), true);
    assert.equal(offerAllowed("st8", resolveAllowlist("st8, yummy-image-media")), true);
  });
});

describe("roster status and caller matching", () => {
  it("treats On Offer Left as inactive and column I as onboarding status only", () => {
    const leftOffer = interpretRosterRow({
      fullName: "Pio Elias Haddad",
      email: "piohaddad10@gmail.com",
      onOffer: "  LEFT ",
      status: "ACTIVE",
    });
    assert.equal(leftOffer.left, true);
    assert.equal(leftOffer.working, false);
    assert.equal(leftOffer.offer, null);
    assert.equal(leftOffer.rosterStatus, "ACTIVE");

    const ramp = interpretRosterRow({
      fullName: "Hunter",
      email: "hunterthecloser@gmail.com",
      onOffer: "Yummy Image Media",
      status: "RAMP UP",
    });
    assert.equal(ramp.working, true);
    assert.equal(ramp.left, false);
    assert.equal(ramp.offer?.key, PILOT_OFFER_KEY);

    const onboarding = interpretRosterRow({
      fullName: "New Caller",
      email: "new.caller@example.com",
      onOffer: "Kairo",
      status: "onboarding",
    });
    assert.equal(onboarding.working, true);
    assert.equal(onboarding.rosterStatus, "ONBOARDING");

    const reached = interpretRosterRow({
      fullName: "Nika Emeka",
      email: "emekanika@gmail.com",
      onOffer: "Kairo",
      status: "REACHED OUT",
    });
    assert.equal(reached.working, false);
    assert.equal(reached.left, false);
    assert.equal(reached.offer?.canonical, "Kairo");

    const blankStatus = interpretRosterRow({
      fullName: "Old Caller",
      email: "old@example.com",
      onOffer: "Kairo",
      status: "",
    });
    assert.equal(blankStatus.rosterStatus, null);
    assert.equal(blankStatus.working, false);

    const leftInStatusColumn = interpretRosterRow({
      fullName: "Lucas Harraca",
      email: "lucas@example.com",
      onOffer: "Kairo",
      status: "Left",
    });
    assert.equal(leftInStatusColumn.rosterStatus, null);
    assert.equal(leftInStatusColumn.left, false);
    assert.equal(leftInStatusColumn.offer?.canonical, "Kairo");
    assert.equal(leftInStatusColumn.working, false);
  });

  it("uses the email hiding in the phone column and the Claudia alias", () => {
    const fetni = interpretRosterRow({
      fullName: "Fetni Bourhane",
      email: "213 773 38 66 87",
      phone: "bourhane.fetni7009@gmail.com",
      onOffer: "Kairo",
      status: "ACTIVE",
    });
    assert.equal(fetni.stableEmail, "bourhane.fetni7009@gmail.com");
    assert.equal(fetni.working, true);

    const byAliasEmail = matchCaller({ email: "claudiadiaconu76@gmail.com", name: "Diaconu Claudia" }, directory);
    assert.equal(byAliasEmail?.id, "caller_claudia");
    const byNameOnly = matchCaller({ email: "not-an-email", name: "Borhane" }, directory);
    assert.equal(byNameOnly?.id, "caller_fetni");
    assert.equal(matchCaller({ email: "typo@example.com", name: "Claudia D" }, directory), null);
    assert.equal(matchCaller({ email: null, name: "Alex" }, directory), null);
  });
});

describe("Yummy Image Media end to end", () => {
  it("counts each number once, dedupes retries, and keeps a reschedule as one booking", () => {
    const state = emptyFold();
    assert.equal(ingest(state, yummyEod("eod_example_001")).status, "eod");
    assert.equal(ingest(state, yummyEod("eod_example_001")).status, "duplicate");
    assert.equal(ingest(state, yummyEod("eod_example_002", 140)).status, "eod");

    const first = ingest(state, yummyHandoff("handoff_example_001", "jordan@examplejeweler.com", "Tuesday 1st December 1pm PST"));
    assert.equal(first.status, "booking");
    assert.equal(ingest(state, yummyHandoff("handoff_example_001", "jordan@examplejeweler.com", "Tuesday 1st December 1pm PST")).status, "duplicate");
    const moved = ingest(state, yummyHandoff("handoff_example_002", "Jordan@ExampleJeweler.com", "Wednesday 2nd December 2pm PST"));
    assert.equal(moved.status, "booking");
    assert.equal(state.bookings.size, 1);
    const booking = [...state.bookings.values()][0];
    assert.equal(booking.offerKey, PILOT_OFFER_KEY);
    assert.equal(booking.callerId, "caller_alex");
    assert.equal(booking.reportDate, "2026-11-24");
    assert.equal(booking.appointmentText, "Wednesday 2nd December 2pm PST");
    setOutcome(state, bookingKey(PILOT_OFFER_KEY, "jordan@examplejeweler.com"), "CLOSED");

    ingest(state, {
      data: {
        submissionId: "ricfit_handoff_example_001",
        formId: "PR9p9P",
        createdAt: "2026-11-27T20:41:42.000Z",
        fields: [
          { label: "Your name", value: "Sam Setter" },
          { label: "Your email", value: "sam.setter@example.com" },
          { label: "Closer's name", value: "Alex Closer" },
          { label: "Closer's email", value: "alex.closer@example.com" },
          { label: "Date and Time", value: "Fri Nov 27, 4 PM" },
          { label: "Prospect's time zone", value: ["Eastern (ET)"] },
          { label: "Player's name", value: "Jordan Player" },
          { label: "Player's email", value: "jordan.player@example.com" },
        ],
      },
    });
    ingest(state, {
      data: {
        submissionId: "unmatched_001",
        formId: "kbdBoe",
        createdAt: "2026-11-24T19:10:46.000Z",
        fields: [
          { label: "Prospect's email", value: "other@example.com" },
          { label: "Client's email", value: "jensen@nvidia.com" },
          { label: "Your email", value: "alex.setter@example.com" },
        ],
      },
    });

    const { eods, bookings } = sources(state);
    const daily = aggregateDaily(eods, bookings);
    const pilot = daily.filter((row) => offerAllowed(row.offerKey, resolveAllowlist(undefined)));
    const lines = sumPerformance(pilot);
    assert.equal(lines.length, 1);
    const yummy = lines[0];
    assert.equal(yummy.callerId, "caller_alex");
    assert.equal(yummy.dials, 140);
    assert.equal(yummy.contacts, 31);
    assert.equal(yummy.bookings, 1);
    assert.equal(yummy.shows, 1);
    assert.equal(yummy.closes, 1);
    assert.equal(yummy.reportedBookings, 2);
    assert.equal(yummy.closeRate, 1);

    const everyone = sumPerformance(daily.filter((row) => offerAllowed(row.offerKey, resolveAllowlist("*"))));
    assert.equal(everyone.some((row) => row.offerKey === "ricfit" && row.bookings === 1), true);
    assert.equal(everyone.some((row) => row.offerKey.startsWith("unmatched:")), false);
    const unmatched = daily.find((row) => row.offerKey.startsWith("unmatched:"));
    assert.equal(unmatched?.bookings, 1);
    assert.equal(unmatched?.offerKey, "unmatched:jensen@nvidia.com");

    const board = toLeaderboard(lines);
    assert.equal(board[0].closes, 1);
    assert.equal(board[0].bookings, 1);
  });

  it("rebuilds yesterday from source and ignores a drifted copy", () => {
    const state = emptyFold();
    ingest(state, yummyEod("eod_example_001"));
    ingest(state, yummyHandoff("handoff_example_001", "jordan@examplejeweler.com", "Tuesday 1st December 1pm PST"));
    const { eods, bookings } = sources(state);
    const live = aggregateDaily(eods, bookings);
    const rebuilt = aggregateDaily(eods, bookings);
    assert.deepEqual(rebuilt, live);

    const drifted = live.map((row) => ({ ...row, bookings: row.bookings + 5, dials: row.dials + 100 }));
    const merged = applyReconciledSnapshot(drifted, rebuilt, "2026-11-24", true);
    assert.deepEqual(merged, live);
    assert.deepEqual(applyReconciledSnapshot(drifted, rebuilt, "2026-11-24", false), drifted);
  });
});

describe("Europe/Ljubljana reconciliation clock", () => {
  it("runs at 09:00 local in winter and summer, and catches up later the same day", () => {
    const winterNine = new Date("2026-01-15T08:00:00.000Z");
    const winterEight = new Date("2026-01-15T07:00:00.000Z");
    const summerNine = new Date("2026-07-15T07:00:00.000Z");
    const summerTen = new Date("2026-07-15T08:00:00.000Z");

    assert.equal(zonedParts(winterNine).hour, 9);
    assert.equal(ljubljanaDate(winterNine), "2026-01-15");
    assert.equal(ljubljanaYesterday(winterNine), "2026-01-14");
    assert.equal(shouldRebuildYesterday(winterNine, false), true);
    assert.equal(shouldRebuildYesterday(winterEight, false), false);

    assert.equal(zonedParts(summerNine).hour, 9);
    assert.equal(ljubljanaYesterday(summerNine), "2026-07-14");
    assert.equal(shouldRebuildYesterday(summerNine, true), true);
    assert.equal(shouldRebuildYesterday(summerTen, true), false);
    assert.equal(shouldRebuildYesterday(summerTen, false), true);
    assert.equal(shouldRebuildYesterday(winterEight, false, true), true);
  });

  it("keeps the calendar date across the DST boundaries", () => {
    const springMorning = new Date("2026-03-29T07:00:00.000Z");
    assert.equal(zonedParts(springMorning).hour, 9);
    assert.equal(ljubljanaYesterday(springMorning), "2026-03-28");

    const fallMorning = new Date("2026-10-25T08:00:00.000Z");
    assert.equal(zonedParts(fallMorning).hour, 9);
    assert.equal(ljubljanaDate(fallMorning), "2026-10-25");
    assert.equal(ljubljanaYesterday(fallMorning), "2026-10-24");

    const lateNightUtc = new Date("2026-11-24T23:30:00.000Z");
    assert.equal(ljubljanaDate(lateNightUtc), "2026-11-25");
    assert.equal(dateFromIso("2026-11-25").toISOString(), "2026-11-25T00:00:00.000Z");
  });
});

describe("who can log an outcome", () => {
  it("lets admins, closers, and the booking's closer email log it", () => {
    const booking = { closerEmail: "Alex.Closer@example.com" };
    assert.equal(canLogOutcome({ role: "ADMIN", email: "tian@kairoscales.com" }, booking), true);
    assert.equal(canLogOutcome({ role: "CLOSER", email: "hunter@example.com" }, { closerEmail: null }), true);
    assert.equal(canLogOutcome({ role: "CALLER", email: "alex.closer@example.com" }, booking), true);
    assert.equal(canLogOutcome({ role: "CALLER", email: "alex.setter@example.com" }, booking), false);
  });
});
