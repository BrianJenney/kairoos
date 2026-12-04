import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PerformanceLine } from "./metrics";
import {
  handleMetricsRead,
  offerKeysForClient,
  pageClientRequest,
  type ScopeClient,
} from "./viewScope";

const yummy: ScopeClient = {
  id: "client_yummy",
  name: "Yummy Image Media",
  offers: [{ name: "Yummy Image Media" }],
};
const ricfit: ScopeClient = {
  id: "client_ricfit",
  name: "RicFit",
  offers: [{ name: "RicFit" }],
};
const clients = [yummy, ricfit];

function line(patch: Partial<PerformanceLine> & Pick<PerformanceLine, "callerName" | "offerKey">): PerformanceLine {
  return {
    callerKey: patch.callerKey ?? patch.callerName.toLowerCase().replace(/\s+/g, "-"),
    callerId: patch.callerId ?? patch.callerKey ?? patch.callerName.toLowerCase(),
    callerName: patch.callerName,
    offerKey: patch.offerKey,
    dials: patch.dials ?? 0,
    contacts: patch.contacts ?? 0,
    bookings: patch.bookings ?? 0,
    shows: patch.shows ?? 0,
    closes: patch.closes ?? 0,
    reportedBookings: patch.reportedBookings ?? 0,
    excluded: false,
    contactRate: null,
    bookingRate: null,
    showRate: null,
    closeRate: null,
  };
}

const lines = [
  line({
    callerName: "Alex Setter",
    callerId: "caller_alex",
    offerKey: "yummy-image-media",
    dials: 10,
    contacts: 4,
    bookings: 1,
    shows: 1,
    closes: 5,
    reportedBookings: 9,
  }),
  line({
    callerName: "Alex Setter",
    callerId: "caller_alex",
    offerKey: "ricfit",
    dials: 3,
    bookings: 4,
    shows: 2,
    closes: 0,
    reportedBookings: 8,
  }),
  line({
    callerName: "Secret Ricfit Caller",
    callerId: "caller_secret",
    offerKey: "ricfit",
    dials: 99,
    contacts: 20,
    bookings: 7,
    shows: 3,
    closes: 1,
  }),
  line({
    callerName: "Bob Booker",
    callerId: "caller_bob",
    offerKey: "yummy-image-media",
    dials: 50,
    bookings: 9,
    shows: 0,
    closes: 0,
    reportedBookings: 40,
  }),
];

function text(body: unknown) {
  return JSON.stringify(body);
}

describe("offer keys for a client", () => {
  it("uses the client name and its offer names, and ignores an unknown label", () => {
    assert.deepEqual(offerKeysForClient(yummy), ["yummy-image-media"]);
    assert.deepEqual(
      offerKeysForClient({
        id: "client_mix",
        name: "Not A Real Offer",
        offers: [{ name: "RicFit" }, { name: "Yummy Media" }],
      }),
      ["ricfit", "yummy-image-media"],
    );
  });
});

describe("booked-call leaderboard", () => {
  it("ranks booked calls from handoff bookings and does not add the end-of-day check figure", () => {
    const floor = handleMetricsRead({
      viewer: { role: "CALLER", clientId: null },
      request: { surface: "leaderboard", clientId: null, offerKey: null },
      clients,
      lines,
    });
    assert.equal(floor.status, 200);
    if (floor.status !== 200) return;
    assert.deepEqual(
      floor.body.bookedLeaderboard.map((entry) => [entry.name, entry.bookings]),
      [
        ["Bob Booker", 9],
        ["Secret Ricfit Caller", 7],
        ["Alex Setter", 5],
      ],
    );
    assert.equal(floor.body.bookedLeaderboard[2].bookings, 5);
    assert.notEqual(floor.body.bookedLeaderboard[2].bookings, 5 + 9 + 8);
    assert.deepEqual(
      floor.body.leaderboard.map((entry) => entry.name),
      ["Alex Setter", "Secret Ricfit Caller", "Bob Booker"],
    );
    const perOffer = floor.body.bookedByOffer.reduce((sum, board) => {
      return sum + board.entries.reduce((inner, entry) => inner + entry.bookings, 0);
    }, 0);
    assert.equal(perOffer, floor.body.totals.bookings);
    assert.equal(floor.body.totals.bookings, 1 + 4 + 7 + 9);
    const yummyBoard = floor.body.bookedByOffer.find((board) => board.offerKey === "yummy-image-media");
    assert.deepEqual(
      yummyBoard?.entries.map((entry) => [entry.name, entry.bookings]),
      [
        ["Bob Booker", 9],
        ["Alex Setter", 1],
      ],
    );
  });
});

describe("direct metrics reads", () => {
  it("lets every caller read the floor leaderboard across offers", () => {
    const read = handleMetricsRead({
      viewer: { role: "CALLER", clientId: "client_yummy" },
      request: { surface: "leaderboard", clientId: "client_ricfit", offerKey: null },
      clients,
      lines,
    });
    assert.equal(read.status, 200);
    if (read.status !== 200) return;
    assert.deepEqual(read.body.offerKeys, ["ricfit", "yummy-image-media"]);
    assert.equal(text(read.body).includes("Secret Ricfit Caller"), true);
    assert.equal(read.body.totals.dials, 10 + 3 + 99 + 50);
  });

  it("refuses a caller or closer asking for a client board, even for an offer they call", () => {
    for (const role of ["CALLER", "CLOSER"] as const) {
      const read = handleMetricsRead({
        viewer: { role, clientId: null },
        request: { surface: "client", clientId: "client_yummy", offerKey: "yummy-image-media" },
        clients,
        lines,
      });
      assert.equal(read.status, 403);
      assert.equal(text(read.body).includes("Secret Ricfit Caller"), false);
      assert.equal(text(read.body).includes("Alex Setter"), false);
      assert.equal("totals" in read.body, false);
    }
  });

  it("gives a client their own offer when they open the leaderboard with no client id", () => {
    const read = handleMetricsRead({
      viewer: { role: "CLIENT", clientId: "client_yummy" },
      request: { surface: "leaderboard", clientId: null, offerKey: null },
      clients,
      lines,
    });
    assert.equal(read.status, 200);
    if (read.status !== 200) return;
    assert.deepEqual(read.body.offerKeys, ["yummy-image-media"]);
    assert.equal(text(read.body).includes("Secret Ricfit Caller"), false);
  });

  it("refuses a client reading another client's offer through the client or leaderboard surface", () => {
    for (const surface of ["client", "leaderboard"] as const) {
      const read = handleMetricsRead({
        viewer: { role: "CLIENT", clientId: "client_yummy" },
        request: { surface, clientId: "client_ricfit", offerKey: null },
        clients,
        lines,
      });
      assert.equal(read.status, 403);
      assert.deepEqual(read.body, { error: "forbidden" });
      assert.equal(text(read.body).includes("Secret Ricfit Caller"), false);
      assert.equal(text(read.body).includes("ricfit"), false);
    }
  });

  it("refuses a client who names another offer on their own client id", () => {
    const read = handleMetricsRead({
      viewer: { role: "CLIENT", clientId: "client_yummy" },
      request: { surface: "client", clientId: "client_yummy", offerKey: "ricfit" },
      clients,
      lines,
    });
    assert.equal(read.status, 403);
    assert.equal(text(read.body).includes("99"), false);
  });

  it("returns only the client's offer when the page drops a forged client id", () => {
    const request = pageClientRequest({ role: "CLIENT", clientId: "client_yummy" }, "client_ricfit");
    assert.equal(request.clientId, "client_yummy");
    const read = handleMetricsRead({
      viewer: { role: "CLIENT", clientId: "client_yummy" },
      request,
      clients,
      lines,
    });
    assert.equal(read.status, 200);
    if (read.status !== 200) return;
    assert.deepEqual(read.body.offerKeys, ["yummy-image-media"]);
    assert.equal(read.body.totals.dials, 60);
    assert.equal(read.body.totals.bookings, 10);
    assert.equal(text(read.body).includes("Secret Ricfit Caller"), false);
    assert.equal(
      read.body.bookedLeaderboard.find((entry) => entry.name === "Alex Setter")?.bookings,
      1,
    );
  });

  it("lets an admin read one client or the whole floor", () => {
    const one = handleMetricsRead({
      viewer: { role: "ADMIN", clientId: null },
      request: { surface: "client", clientId: "client_ricfit", offerKey: null },
      clients,
      lines,
    });
    assert.equal(one.status, 200);
    if (one.status !== 200) return;
    assert.equal(one.body.clientId, "client_ricfit");
    assert.deepEqual(one.body.offerKeys, ["ricfit"]);
    assert.equal(one.body.totals.dials, 102);
    assert.equal(text(one.body).includes("Bob Booker"), false);

    const floor = handleMetricsRead({
      viewer: { role: "ADMIN", clientId: null },
      request: { surface: "leaderboard", clientId: null, offerKey: "yummy-image-media" },
      clients,
      lines,
    });
    assert.equal(floor.status, 200);
    if (floor.status !== 200) return;
    assert.deepEqual(floor.body.offerKeys, ["yummy-image-media"]);
    assert.equal(text(floor.body).includes("Secret Ricfit Caller"), false);
  });

  it("does not return rows to a signed-out reader or an unknown offer key", () => {
    const signedOut = handleMetricsRead({
      viewer: null,
      request: { surface: "leaderboard", clientId: null, offerKey: null },
      clients,
      lines,
    });
    assert.equal(signedOut.status, 401);
    assert.equal(text(signedOut.body).includes("Alex Setter"), false);

    const unknown = handleMetricsRead({
      viewer: { role: "CALLER", clientId: null },
      request: { surface: "leaderboard", clientId: null, offerKey: "not-an-offer" },
      clients,
      lines,
    });
    assert.equal(unknown.status, 400);
    assert.equal(text(unknown.body).includes("Secret Ricfit Caller"), false);
  });
});
