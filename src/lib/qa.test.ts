import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { ljubljanaDate, ljubljanaYesterday, shouldRebuildYesterday, zonedParts } from "./ljubljanaTime";
import {
  aggregateDaily,
  applyReconciledSnapshot,
  partitionDaily,
  summarizeUnmatched,
  sumPerformance,
  toLeaderboard,
  type DailySourceBooking,
  type DailySourceEod,
} from "./metrics";
import { canonicalizeOfferName, offerFromClientEmail, resolveAllowlist } from "./offers";
import { outcomeLogDecision } from "./outcomes";
import { eodToSource } from "./performanceSource";
import { interpretRosterRow, matchCaller, type DirectoryEntry } from "./roster";
import { secretsMatch } from "./secrets";
import { applyParsed, bookingKey, emptyFold, setOutcome, type FoldState } from "./tallyFold";
import { overlapsRecorded, parseCount, parseTallyPayload, recordedIds } from "./tallyParse";
import { conflictAction, pickLegacyEod } from "./uniqueViolation";
import { PILOT_OFFER_KEY } from "./testDirectory";

const directory: DirectoryEntry[] = [
  {
    id: "caller_alex",
    name: "Alex Setter",
    email: "alex.setter@example.com",
    rosterEmail: null,
    rosterStatus: "ACTIVE",
  },
  {
    id: "caller_left",
    name: "Lucas Harraca",
    email: "lucas@example.com",
    rosterEmail: null,
    rosterStatus: "INACTIVE",
  },
];

function ingest(state: FoldState, payload: unknown, now?: Date) {
  const parsed = parseTallyPayload(payload, now);
  if (!parsed.ok) throw new Error(parsed.error);
  return applyParsed(state, parsed, directory);
}

function board(state: FoldState, allowlist = resolveAllowlist(undefined)) {
  const daily = aggregateDaily(
    [...state.eods.values()].map((row) => ({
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
    [...state.bookings.values()].map((row) => ({
      callerKey: row.callerKey,
      callerId: row.callerId,
      callerName: row.callerName,
      offerKey: row.offerKey,
      reportDate: row.reportDate,
      outcome: row.outcome,
      excluded: row.countExcluded,
    })),
  );
  const parts = partitionDaily(daily, allowlist);
  return {
    daily,
    parts,
    credited: sumPerformance(parts.credited),
    unmatched: summarizeUnmatched(parts.unmatched),
    leaderboard: toLeaderboard(sumPerformance(parts.credited)),
  };
}

function dialsOf(rows: { dials: number }[]) {
  return rows.reduce((sum, row) => sum + row.dials, 0);
}

function eod(id: string, fields: Record<string, unknown>, at = "2026-11-24T19:50:37.000Z") {
  return {
    eventId: `evt_${id}`,
    data: {
      submissionId: id,
      formId: "EodF01",
      createdAt: at,
      fields: Object.entries(fields).map(([label, value]) => ({ label, value })),
    },
  };
}

function handoff(
  id: string,
  fields: Record<string, unknown>,
  at = "2026-11-24T19:10:46.000Z",
) {
  return {
    eventId: `evt_${id}`,
    data: {
      submissionId: id,
      formId: "HndF01",
      createdAt: at,
      fields: Object.entries(fields).map(([label, value]) => ({ label, value })),
    },
  };
}

describe("replayed and malformed Tally deliveries", () => {
  it("ignores a replay even when the second body claims more dials", () => {
    const state = emptyFold();
    ingest(state, eod("eod_1", {
      NAME: "Alex Setter",
      "YOUR EMAIL": "alex.setter@example.com",
      "NAME OF THE COMPANY": ["SUNNY IMAGE MEDIA"],
      "DIALS TODAY": 100,
      "CONTACTS TODAY": 10,
      "CALLS BOOKED TODAY": 4,
    }));
    assert.equal(ingest(state, eod("eod_1", {
      NAME: "Alex Setter",
      "YOUR EMAIL": "alex.setter@example.com",
      "NAME OF THE COMPANY": ["SUNNY IMAGE MEDIA"],
      "DIALS TODAY": 999,
      "CONTACTS TODAY": 999,
      "CALLS BOOKED TODAY": 9,
    })).status, "duplicate");
    const view = board(state);
    assert.equal(view.credited[0].dials, 100);
    assert.equal(view.credited[0].bookings, 0);
    assert.equal(view.credited[0].reportedBookings, 4);
  });

  it("does not turn garbage counts into a zero day or wipe a good report", () => {
    const state = emptyFold();
    ingest(state, eod("eod_good", {
      NAME: "Alex Setter",
      "YOUR EMAIL": "alex.setter@example.com",
      "NAME OF THE COMPANY": "Sunny Media",
      "DIALS TODAY": "1,200",
      "CONTACTS TODAY": 30,
      "CALLS BOOKED TODAY": "",
    }));
    ingest(state, eod("eod_bad", {
      NAME: "Alex Setter",
      "YOUR EMAIL": "alex.setter@example.com",
      "NAME OF THE COMPANY": "Sunny Media",
      "DIALS TODAY": "120 dials",
      "CONTACTS TODAY": -4,
      "CALLS BOOKED TODAY": 1.5,
    }));
    const view = board(state);
    assert.equal(view.credited[0].dials, 1200);
    assert.equal(view.unmatched.some((row) => row.reason === "unreadable-counts"), true);
    assert.equal(dialsOf(view.credited) + dialsOf(view.unmatched), 1200);
    assert.equal(parseCount("abc").ok, false);
    assert.equal(parseCount(100_001).ok, false);
  });

  it("keeps odd whitespace and invisible characters from missing a known caller or offer", () => {
    const state = emptyFold();
    ingest(state, eod("eod_space", {
      NAME: "Alex\u200B Setter",
      "YOUR EMAIL": "\u00A0Alex.Setter@Example.com\u200B",
      "NAME OF THE COMPANY": "SUNNY\u00A0IMAGE\u00A0MEDIA",
      "DIALS TODAY": 10,
      "CONTACTS TODAY": 2,
    }));
    const view = board(state);
    assert.equal(view.credited.length, 1);
    assert.equal(view.credited[0].callerId, "caller_alex");
    assert.equal(view.credited[0].offerKey, PILOT_OFFER_KEY);
    assert.equal(view.unmatched.length, 0);
    assert.equal(canonicalizeOfferName("  sUnNy   media  ")?.key, PILOT_OFFER_KEY);
    assert.equal(offerFromClientEmail("community@sunnyimagemedia.example\u00A0")?.key, PILOT_OFFER_KEY);
  });
});

describe("unmatched queue", () => {
  it("holds unknown callers and unknown offers without crediting someone else or dropping the dials", () => {
    const state = emptyFold();
    ingest(state, eod("eod_unknown_person", {
      NAME: "Alex Setter Jr",
      "YOUR EMAIL": "not-on-roster@example.com",
      "NAME OF THE COMPANY": ["Sunny Image Media"],
      "DIALS TODAY": 50,
      "CONTACTS TODAY": 5,
    }));
    ingest(state, eod("eod_unknown_offer", {
      NAME: "Alex Setter",
      "YOUR EMAIL": "alex.setter@example.com",
      "NAME OF THE COMPANY": ["Not A Real Co"],
      "DIALS TODAY": 15,
      "CONTACTS TODAY": 1,
    }));
    ingest(state, eod("eod_blank_a", { NAME: " ", "YOUR EMAIL": "", "NAME OF THE COMPANY": "Kairo", "DIALS TODAY": 7 }));
    ingest(state, eod("eod_blank_b", { NAME: "", "YOUR EMAIL": "   ", "NAME OF THE COMPANY": "Kairo", "DIALS TODAY": 9 }));
    const view = board(state);
    assert.equal(view.credited.length, 0);
    assert.equal(dialsOf(view.unmatched), 50 + 15 + 7 + 9);
    assert.equal(view.unmatched.filter((row) => row.reason === "unknown-caller").length >= 1, true);
    assert.equal(view.unmatched.some((row) => row.reason === "unknown-offer" && row.dials === 15), true);
    assert.equal(matchCaller({ email: null, name: "Alex" }, directory), null);
    assert.equal(matchCaller({ email: "not-on-roster@example.com", name: "Alex Setter" }, directory), null);
    assert.equal(matchCaller({ email: null, name: "Alex Setter" }, directory)?.id, "caller_alex");
  });

  it("still credits a caller who left, and does not give their dials to the offer cell", () => {
    const state = emptyFold();
    ingest(state, eod("eod_left", {
      NAME: "Lucas Harraca",
      "YOUR EMAIL": "lucas@example.com",
      "NAME OF THE COMPANY": ["Kairo"],
      "DIALS TODAY": 22,
      "CONTACTS TODAY": 3,
    }));
    const roster = interpretRosterRow({
      fullName: "Lucas Harraca",
      email: "lucas@example.com",
      onOffer: "Left",
      status: "ACTIVE",
    });
    assert.equal(roster.left, true);
    assert.equal(roster.offer, null);
    const view = board(state, resolveAllowlist("*"));
    assert.equal(view.credited[0].callerId, "caller_left");
    assert.equal(view.credited[0].offerKey, "kairo");
    assert.equal(view.credited[0].dials, 22);
    assert.equal(view.unmatched.length, 0);
  });
});

describe("bookings, reschedules, and outcomes", () => {
  it("counts Any as a booking, keeps a reschedule as one, and does not count a handoff with no prospect email", () => {
    const state = emptyFold();
    ingest(state, handoff("book_1", {
      "Prospect's email": "Jordan@ExampleJeweler.com",
      "Client’s email": "community@sunnyimagemedia.example",
      "Your email": "alex.setter@example.com",
      "Date and Time ": "Any",
    }));
    setOutcome(state, bookingKey(PILOT_OFFER_KEY, "jordan@examplejeweler.com"), "CLOSED");
    ingest(state, handoff("book_2", {
      "Prospect's email": "jordan@examplejeweler.com",
      "Client's email": "community@sunnyimagemedia.example",
      "Your email": "alex.setter@example.com",
      "Date and Time ": "Wednesday 2nd December 2pm PST",
    }));
    ingest(state, handoff("book_other", {
      "Prospect's email": "other.person@example.com",
      "Client's email": "community@sunnyimagemedia.example",
      "Your email": "alex.setter@example.com",
      "Date and Time ": "",
    }));
    ingest(state, handoff("book_no_email", {
      "Prospect's email": " ",
      "Client's email": "community@sunnyimagemedia.example",
      "Your email": "alex.setter@example.com",
      "Date and Time ": "Any",
    }));
    ingest(state, handoff("book_gymfit_offer", {
      "Prospect's email": "jordan@examplejeweler.com",
      "Client's email": "coach@gymfittraining.example",
      "Your email": "alex.setter@example.com",
    }));
    const booking = state.bookings.get(bookingKey(PILOT_OFFER_KEY, "jordan@examplejeweler.com"));
    assert.equal(booking?.appointmentText, "Wednesday 2nd December 2pm PST");
    assert.equal(booking?.outcome, "CLOSED");
    assert.equal(booking?.reportDate, "2026-11-24");
    const pilot = board(state);
    assert.equal(pilot.credited[0].bookings, 2);
    assert.equal(pilot.credited[0].closes, 1);
    assert.equal(pilot.unmatched.some((row) => row.reason === "missing-prospect"), true);
    assert.equal(pilot.parts.held.some((row) => row.offerKey === "gymfit" && row.bookings === 1), true);
    const opened = board(state, resolveAllowlist("*"));
    assert.equal(opened.credited.some((row) => row.offerKey === "gymfit" && row.bookings === 1), true);
  });

  it("replaces an outcome instead of stacking shows and closes", () => {
    const state = emptyFold();
    ingest(state, handoff("book_1", {
      "Prospect's email": "jordan@examplejeweler.com",
      "Client's email": "owner@sunnyimagemedia.example",
      "Your email": "alex.setter@example.com",
    }));
    const key = bookingKey(PILOT_OFFER_KEY, "jordan@examplejeweler.com");
    setOutcome(state, key, "CLOSED");
    setOutcome(state, key, "CLOSED");
    assert.equal(board(state).credited[0].closes, 1);
    assert.equal(board(state).credited[0].shows, 1);
    setOutcome(state, key, "NO_SHOW");
    assert.equal(board(state).credited[0].closes, 0);
    assert.equal(board(state).credited[0].shows, 0);
    setOutcome(state, key, "LOST");
    assert.equal(board(state).credited[0].shows, 1);
    assert.equal(board(state).credited[0].closes, 0);
  });

  it("refuses signed-out users, clients, and callers who are not the closer", () => {
    const booking = { closerEmail: " Alex.Closer@example.com\u00A0" };
    assert.equal(outcomeLogDecision(null, booking), "signed-out");
    assert.equal(outcomeLogDecision({ role: "CLIENT", email: "alex.closer@example.com" }, booking), "forbidden");
    assert.equal(outcomeLogDecision({ role: "CALLER", email: "alex.setter@example.com" }, booking), "forbidden");
    assert.equal(outcomeLogDecision({ role: "CALLER", email: "alex.closer@example.com" }, booking), "allowed");
    assert.equal(outcomeLogDecision({ role: "CALLER", email: "alex.setter@example.com" }, { closerEmail: null }), "forbidden");
    assert.equal(outcomeLogDecision({ role: "CLOSER", email: "quinn@example.com" }, { closerEmail: null }), "allowed");
    assert.equal(outcomeLogDecision({ role: "ADMIN", email: "founder@kairo.example" }, booking), "allowed");
    assert.equal(outcomeLogDecision({ role: "CALLER", email: "alex.closer@example.com" }, null), "forbidden");
  });
});

describe("secrets, legacy rows, and reconciliation", () => {
  it("rejects a missing or wrong secret and accepts the configured one", () => {
    assert.equal(secretsMatch(null, undefined), false);
    assert.equal(secretsMatch("", "secret"), false);
    assert.equal(secretsMatch("secret", ""), false);
    assert.equal(secretsMatch("wrong", "secret"), false);
    assert.equal(secretsMatch(" secret ", "secret"), true);
  });

  it("does not treat a prospect-key collision as an already-counted delivery", () => {
    assert.equal(conflictAction("ProcessedTallySubmission_submissionId_key"), "dedupe");
    assert.equal(conflictAction("tallyResponseId"), "dedupe");
    assert.equal(conflictAction("Booking_offerKey_prospectEmail_key"), "retry");
    assert.equal(conflictAction(null), "throw");
    assert.equal(overlapsRecorded(recordedIds("sub_1", "evt_1"), ["evt_1"]), true);
    assert.equal(overlapsRecorded(["sub_2"], ["sub_1"]), false);
  });

  it("updates one legacy end-of-day row and refuses to guess between two", () => {
    const one = pickLegacyEod(
      [{ id: "old", callerKey: null, offerKey: null, offerId: null }],
      { callerKey: "alex@example.com", offerKey: PILOT_OFFER_KEY, offerId: null },
    );
    assert.equal(one.row?.id, "old");
    assert.equal(one.ambiguous, false);
    const two = pickLegacyEod(
      [
        { id: "a", callerKey: null, offerKey: null, offerId: null },
        { id: "b", callerKey: null, offerKey: null, offerId: null },
      ],
      { callerKey: "alex@example.com", offerKey: PILOT_OFFER_KEY, offerId: null },
    );
    assert.equal(two.row, null);
    assert.equal(two.ambiguous, true);
  });

  it("keeps pre-migration sets out of bookings and does not drop dials that have no offer", () => {
    const legacy = eodToSource({
      callerKey: null,
      callerId: "caller_alex",
      submitterEmail: null,
      submitterName: null,
      offerKey: null,
      reportDate: new Date("2026-11-01T00:00:00.000Z"),
      dials: 40,
      pickups: 8,
      sets: 3,
      reportedBookings: 0,
      caller: { name: "Alex Setter", email: "alex.setter@example.com", rosterEmail: null },
      offer: { name: "Sunny Media" },
      client: { name: "Sunny Image Media" },
    });
    const parts = partitionDaily(aggregateDaily([legacy], []), resolveAllowlist(undefined));
    assert.equal(parts.credited[0].dials, 40);
    assert.equal(parts.credited[0].bookings, 0);
    assert.equal(parts.credited[0].reportedBookings, 3);
    const orphan = eodToSource({
      callerKey: null,
      callerId: "caller_alex",
      submitterEmail: null,
      submitterName: null,
      offerKey: null,
      reportDate: new Date("2026-11-01T00:00:00.000Z"),
      dials: 15,
      pickups: 1,
      sets: 2,
      reportedBookings: 0,
      caller: { name: "Alex Setter", email: "alex.setter@example.com", rosterEmail: null },
      offer: null,
      client: null,
    });
    const orphanParts = partitionDaily(aggregateDaily([orphan], []), resolveAllowlist("*"));
    assert.equal(orphanParts.credited.length, 0);
    assert.equal(orphanParts.unmatched[0].dials, 15);
    assert.equal(orphanParts.unmatched[0].bookings, 0);
  });

  it("replaces yesterday with the rebuilt snapshot instead of adding the two together, and a second pass is the same", () => {
    const row = {
      callerKey: "alex@example.com",
      callerId: "caller_alex",
      callerName: "Alex Setter",
      offerKey: PILOT_OFFER_KEY,
      reportDate: "2026-11-24",
      contacts: 0,
      shows: 0,
      closes: 0,
      reportedBookings: 0,
      excluded: false,
    };
    const live = [{ ...row, dials: 100, bookings: 5 }];
    const snapshot = [{ ...row, dials: 40, bookings: 1 }];
    const once = applyReconciledSnapshot(live, snapshot, "2026-11-24", true);
    const twice = applyReconciledSnapshot(once, snapshot, "2026-11-24", true);
    assert.equal(dialsOf(once), 40);
    assert.deepEqual(twice, once);
    assert.equal(dialsOf(applyReconciledSnapshot(live, snapshot, "2026-11-24", false)), 100);
  });

  it("follows 09:00 Europe/Ljubljana across both daylight-saving switches and the UTC midnight boundary", () => {
    const winterBefore = new Date("2026-01-15T07:59:00.000Z");
    const winterNine = new Date("2026-01-15T08:00:00.000Z");
    const winterLate = new Date("2026-01-15T09:00:00.000Z");
    assert.equal(zonedParts(winterBefore).hour, 8);
    assert.equal(shouldRebuildYesterday(winterBefore, false), false);
    assert.equal(shouldRebuildYesterday(winterNine, false), true);
    assert.equal(ljubljanaYesterday(winterNine), "2026-01-14");
    assert.equal(shouldRebuildYesterday(winterLate, true), false);
    assert.equal(shouldRebuildYesterday(winterLate, false), true);

    const springBefore = new Date("2026-03-29T06:59:00.000Z");
    const springNine = new Date("2026-03-29T07:00:00.000Z");
    assert.equal(zonedParts(springBefore).hour, 8);
    assert.equal(shouldRebuildYesterday(springBefore, false), false);
    assert.equal(zonedParts(springNine).hour, 9);
    assert.equal(shouldRebuildYesterday(springNine, false), true);
    assert.equal(ljubljanaYesterday(springNine), "2026-03-28");

    const fallSummerSlot = new Date("2026-10-25T07:00:00.000Z");
    const fallNine = new Date("2026-10-25T08:00:00.000Z");
    assert.equal(zonedParts(fallSummerSlot).hour, 8);
    assert.equal(shouldRebuildYesterday(fallSummerSlot, false), false);
    assert.equal(zonedParts(fallNine).hour, 9);
    assert.equal(shouldRebuildYesterday(fallNine, true), true);

    const parsed = parseTallyPayload(
      eod("late", {
        NAME: "Alex Setter",
        "YOUR EMAIL": "alex.setter@example.com",
        "NAME OF THE COMPANY": "Kairo",
        "DIALS TODAY": 1,
      }, "2026-11-24T23:30:00.000Z"),
    );
    assert.equal(parsed.ok && parsed.reportDate, "2026-11-25");
    assert.equal(ljubljanaDate(new Date("2026-03-29T00:30:00.000Z")), "2026-03-29");
    assert.equal(ljubljanaDate(new Date("2026-03-29T01:30:00.000Z")), "2026-03-29");
    assert.equal(ljubljanaDate(new Date("2026-10-25T00:30:00.000Z")), "2026-10-25");
    assert.equal(ljubljanaDate(new Date("2026-10-25T01:30:00.000Z")), "2026-10-25");
  });
});

describe("leaderboard volume and migration shape", () => {
  it("aggregates a large day set without dropping or double counting dials", () => {
    const eods: DailySourceEod[] = Array.from({ length: 20_000 }, (_, index) => ({
      callerKey: `caller-${index % 200}`,
      callerId: `id-${index % 200}`,
      callerName: `Caller ${index % 200}`,
      offerKey: PILOT_OFFER_KEY,
      reportDate: `2026-11-${String((index % 28) + 1).padStart(2, "0")}`,
      dials: 1,
      contacts: 0,
      reportedBookings: 0,
    }));
    const bookings: DailySourceBooking[] = Array.from({ length: 5_000 }, (_, index) => ({
      callerKey: `caller-${index % 200}`,
      callerId: `id-${index % 200}`,
      callerName: `Caller ${index % 200}`,
      offerKey: PILOT_OFFER_KEY,
      reportDate: "2026-11-01",
      outcome: index % 5 === 0 ? "CLOSED" : null,
    }));
    const started = performance.now();
    const parts = partitionDaily(aggregateDaily(eods, bookings), resolveAllowlist(undefined));
    const boardRows = toLeaderboard(sumPerformance(parts.credited));
    const elapsed = performance.now() - started;
    assert.equal(boardRows.reduce((sum, row) => sum + row.dials, 0), 20_000);
    assert.equal(boardRows.reduce((sum, row) => sum + row.bookings, 0), 5_000);
    assert.equal(boardRows.reduce((sum, row) => sum + row.closes, 0), 1_000);
    assert.equal(parts.unmatched.length, 0);
    assert.ok(elapsed < 1000, `aggregation took ${elapsed}ms`);
  });

  it("does not delete or rewrite existing production rows in the migration", () => {
    const sql = readFileSync(
      new URL("../../prisma/migrations/20261128180000_single_source_metrics/migration.sql", import.meta.url),
      "utf8",
    );
    assert.equal(/\bDELETE\s+FROM\b/i.test(sql), false);
    assert.equal(/\bDROP\s+TABLE\b/i.test(sql), false);
    assert.equal(/\bTRUNCATE\b/i.test(sql), false);
    assert.equal(sql.includes('ADD COLUMN "countsExcluded" BOOLEAN NOT NULL DEFAULT false'), true);
    assert.equal(sql.includes('"excluded" BOOLEAN NOT NULL DEFAULT false'), true);
    assert.equal(sql.includes('ALTER COLUMN "callerId" DROP NOT NULL'), true);
  });
});
