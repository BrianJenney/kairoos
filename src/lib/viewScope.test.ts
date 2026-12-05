import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PerformanceLine } from "./metrics";
import {
  handleMetricsRead,
  offerKeysForClient,
  pageClientRequest,
  type ScopeClient,
} from "./viewScope";
import "./testDirectory";

const sunny: ScopeClient = {
  id: "client_sunny",
  name: "Sunny Image Media",
  offers: [{ name: "Sunny Image Media" }],
};
const gymfit: ScopeClient = {
  id: "client_gymfit",
  name: "GymFit",
  offers: [{ name: "GymFit" }],
};
const clients = [sunny, gymfit];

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
    offerKey: "sunny-image-media",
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
    offerKey: "gymfit",
    dials: 3,
    bookings: 4,
    shows: 2,
    closes: 0,
    reportedBookings: 8,
  }),
  line({
    callerName: "Secret Gymfit Caller",
    callerId: "caller_secret",
    offerKey: "gymfit",
    dials: 99,
    contacts: 20,
    bookings: 7,
    shows: 3,
    closes: 1,
  }),
  line({
    callerName: "Bob Booker",
    callerId: "caller_bob",
    offerKey: "sunny-image-media",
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
    assert.deepEqual(offerKeysForClient(sunny), ["sunny-image-media"]);
    assert.deepEqual(
      offerKeysForClient({
        id: "client_mix",
        name: "Not A Real Offer",
        offers: [{ name: "GymFit" }, { name: "Sunny Media" }],
      }),
      ["gymfit", "sunny-image-media"],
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
        ["Secret Gymfit Caller", 7],
        ["Alex Setter", 5],
      ],
    );
    assert.equal(floor.body.bookedLeaderboard[2].bookings, 5);
    assert.notEqual(floor.body.bookedLeaderboard[2].bookings, 5 + 9 + 8);
    assert.deepEqual(
      floor.body.leaderboard.map((entry) => entry.name),
      ["Alex Setter", "Secret Gymfit Caller", "Bob Booker"],
    );
    const perOffer = floor.body.bookedByOffer.reduce((sum, board) => {
      return sum + board.entries.reduce((inner, entry) => inner + entry.bookings, 0);
    }, 0);
    assert.equal(perOffer, floor.body.totals.bookings);
    assert.equal(floor.body.totals.bookings, 1 + 4 + 7 + 9);
    const sunnyBoard = floor.body.bookedByOffer.find((board) => board.offerKey === "sunny-image-media");
    assert.deepEqual(
      sunnyBoard?.entries.map((entry) => [entry.name, entry.bookings]),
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
      viewer: { role: "CALLER", clientId: "client_sunny" },
      request: { surface: "leaderboard", clientId: "client_gymfit", offerKey: null },
      clients,
      lines,
    });
    assert.equal(read.status, 200);
    if (read.status !== 200) return;
    assert.deepEqual(read.body.offerKeys, ["gymfit", "sunny-image-media"]);
    assert.equal(text(read.body).includes("Secret Gymfit Caller"), true);
    assert.equal(read.body.totals.dials, 10 + 3 + 99 + 50);
  });

  it("refuses a caller or closer asking for a client board, even for an offer they call", () => {
    for (const role of ["CALLER", "CLOSER"] as const) {
      const read = handleMetricsRead({
        viewer: { role, clientId: null },
        request: { surface: "client", clientId: "client_sunny", offerKey: "sunny-image-media" },
        clients,
        lines,
      });
      assert.equal(read.status, 403);
      assert.equal(text(read.body).includes("Secret Gymfit Caller"), false);
      assert.equal(text(read.body).includes("Alex Setter"), false);
      assert.equal("totals" in read.body, false);
    }
  });

  it("gives a client their own offer when they open the leaderboard with no client id", () => {
    const read = handleMetricsRead({
      viewer: { role: "CLIENT", clientId: "client_sunny" },
      request: { surface: "leaderboard", clientId: null, offerKey: null },
      clients,
      lines,
    });
    assert.equal(read.status, 200);
    if (read.status !== 200) return;
    assert.deepEqual(read.body.offerKeys, ["sunny-image-media"]);
    assert.equal(text(read.body).includes("Secret Gymfit Caller"), false);
  });

  it("refuses a client reading another client's offer through the client or leaderboard surface", () => {
    for (const surface of ["client", "leaderboard"] as const) {
      const read = handleMetricsRead({
        viewer: { role: "CLIENT", clientId: "client_sunny" },
        request: { surface, clientId: "client_gymfit", offerKey: null },
        clients,
        lines,
      });
      assert.equal(read.status, 403);
      assert.deepEqual(read.body, { error: "forbidden" });
      assert.equal(text(read.body).includes("Secret Gymfit Caller"), false);
      assert.equal(text(read.body).includes("gymfit"), false);
    }
  });

  it("refuses a client who names another offer on their own client id", () => {
    const read = handleMetricsRead({
      viewer: { role: "CLIENT", clientId: "client_sunny" },
      request: { surface: "client", clientId: "client_sunny", offerKey: "gymfit" },
      clients,
      lines,
    });
    assert.equal(read.status, 403);
    assert.equal(text(read.body).includes("99"), false);
  });

  it("returns only the client's offer when the page drops a forged client id", () => {
    const request = pageClientRequest({ role: "CLIENT", clientId: "client_sunny" }, "client_gymfit");
    assert.equal(request.clientId, "client_sunny");
    const read = handleMetricsRead({
      viewer: { role: "CLIENT", clientId: "client_sunny" },
      request,
      clients,
      lines,
    });
    assert.equal(read.status, 200);
    if (read.status !== 200) return;
    assert.deepEqual(read.body.offerKeys, ["sunny-image-media"]);
    assert.equal(read.body.totals.dials, 60);
    assert.equal(read.body.totals.bookings, 10);
    assert.equal(text(read.body).includes("Secret Gymfit Caller"), false);
    assert.equal(
      read.body.bookedLeaderboard.find((entry) => entry.name === "Alex Setter")?.bookings,
      1,
    );
  });

  it("lets an admin read one client or the whole floor", () => {
    const one = handleMetricsRead({
      viewer: { role: "ADMIN", clientId: null },
      request: { surface: "client", clientId: "client_gymfit", offerKey: null },
      clients,
      lines,
    });
    assert.equal(one.status, 200);
    if (one.status !== 200) return;
    assert.equal(one.body.clientId, "client_gymfit");
    assert.deepEqual(one.body.offerKeys, ["gymfit"]);
    assert.equal(one.body.totals.dials, 102);
    assert.equal(text(one.body).includes("Bob Booker"), false);

    const floor = handleMetricsRead({
      viewer: { role: "ADMIN", clientId: null },
      request: { surface: "leaderboard", clientId: null, offerKey: "sunny-image-media" },
      clients,
      lines,
    });
    assert.equal(floor.status, 200);
    if (floor.status !== 200) return;
    assert.deepEqual(floor.body.offerKeys, ["sunny-image-media"]);
    assert.equal(text(floor.body).includes("Secret Gymfit Caller"), false);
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
    assert.equal(text(unknown.body).includes("Secret Gymfit Caller"), false);
  });
});
