import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canLoadAllClients,
  clientIdForQuery,
  keepRowsInScope,
  resolveDashboardScope,
  type DashboardViewer,
} from "./clientScope";

const clientA: DashboardViewer = { role: "CLIENT", clientId: "client-a" };
const clientB: DashboardViewer = { role: "CLIENT", clientId: "client-b" };
const admin: DashboardViewer = { role: "ADMIN", clientId: null };
const caller: DashboardViewer = { role: "CALLER", clientId: "client-a" };

const rows = [
  { clientId: "client-a", dials: 10 },
  { clientId: "client-b", dials: 99 },
  { clientId: null, dials: 5 },
];

describe("client dashboard scope", () => {
  it("pins a client user to their own account and ignores a requested id", () => {
    const scope = resolveDashboardScope(clientA, "client-b");
    assert.deepEqual(scope, { ok: true, mode: "one", clientId: "client-a" });
    assert.equal(clientIdForQuery(clientA, scope), "client-a");

    const visible = keepRowsInScope(rows, scope);
    assert.deepEqual(
      visible.map((row) => row.clientId),
      ["client-a"],
    );
    assert.equal(
      visible.reduce((sum, row) => sum + row.dials, 0),
      10,
    );
  });

  it("does not let one client load another client's id, even if the scope was forged", () => {
    const forged = { ok: true as const, mode: "one" as const, clientId: "client-b" };
    assert.throws(() => clientIdForQuery(clientA, forged), /another client/);
    assert.deepEqual(
      keepRowsInScope(rows, resolveDashboardScope(clientB, "client-a")).map((row) => row.dials),
      [99],
    );
  });

  it("lets an admin see every client, or exactly the client they asked for", () => {
    const all = resolveDashboardScope(admin, "  ");
    assert.equal(canLoadAllClients(admin, all), true);
    assert.deepEqual(
      keepRowsInScope(rows, all).map((row) => row.clientId),
      ["client-a", "client-b"],
    );

    const one = resolveDashboardScope(admin, "client-b");
    assert.equal(canLoadAllClients(admin, one), false);
    assert.equal(clientIdForQuery(admin, one), "client-b");
    assert.deepEqual(
      keepRowsInScope(rows, one).map((row) => row.clientId),
      ["client-b"],
    );
  });

  it("refuses callers, signed-out users, and client users with no account", () => {
    assert.deepEqual(resolveDashboardScope(caller, "client-a"), { ok: false });
    assert.deepEqual(resolveDashboardScope(null, "client-a"), { ok: false });
    assert.deepEqual(resolveDashboardScope({ role: "CLIENT", clientId: null }, null), { ok: false });
    assert.equal(canLoadAllClients(clientA, { ok: true, mode: "all" }), false);
    assert.equal(canLoadAllClients(caller, { ok: true, mode: "all" }), false);
    assert.throws(() => clientIdForQuery(caller, { ok: true, mode: "one", clientId: "client-a" }));
    assert.deepEqual(keepRowsInScope(rows, { ok: false }), []);
  });
});
