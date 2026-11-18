import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildClientTrackers } from "./clientTrackers";

describe("client trackers", () => {
  it("drops rows for clients that were not requested and keeps other callers at zero", () => {
    const board = buildClientTrackers({
      clients: [{ id: "abcns", name: "ABCNS" }],
      callers: [
        { id: "ada", name: "Ada" },
        { id: "bea", name: "Bea" },
      ],
      assigned: [
        { clientId: "abcns", callerId: "ada" },
        { clientId: "abcns", callerId: "bea" },
        { clientId: "ricfit", callerId: "ada" },
      ],
      totals: [
        { clientId: "abcns", callerId: "ada", dials: 40, pickups: 8, sets: 2, leads: 1 },
        { clientId: "ricfit", callerId: "ada", dials: 500, pickups: 50, sets: 9, leads: 4 },
      ],
    });

    assert.equal(board.length, 1);
    assert.equal(board[0].totals.dials, 40);
    assert.equal(board[0].totals.sets, 2);
    assert.deepEqual(
      board[0].callers.map((caller) => [caller.name, caller.sums.dials]),
      [
        ["Ada", 40],
        ["Bea", 0],
      ],
    );
  });
});
