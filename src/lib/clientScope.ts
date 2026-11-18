export type AppRole = "ADMIN" | "CALLER" | "CLIENT";

export type DashboardViewer = {
  role: AppRole;
  clientId: string | null;
};

export type DashboardScope =
  | { ok: true; mode: "all" }
  | { ok: true; mode: "one"; clientId: string }
  | { ok: false };

// Access boundary for /client.
// Admins may open every client, or one client by id.
// A client user is pinned to their own clientId. A requested id is ignored.
// Callers have their own dashboard and cannot open client data.
export function resolveDashboardScope(
  viewer: DashboardViewer | null,
  requestedClientId?: string | null,
): DashboardScope {
  if (!viewer) return { ok: false };
  if (viewer.role === "ADMIN") {
    const requested = requestedClientId?.trim();
    if (requested) return { ok: true, mode: "one", clientId: requested };
    return { ok: true, mode: "all" };
  }
  if (viewer.role === "CLIENT" && viewer.clientId) {
    return { ok: true, mode: "one", clientId: viewer.clientId };
  }
  return { ok: false };
}

export function canLoadAllClients(viewer: DashboardViewer, scope: DashboardScope): boolean {
  return viewer.role === "ADMIN" && scope.ok && scope.mode === "all";
}

// The id that may go into a Prisma `where`. Throws rather than returning
// another client's id when the viewer is a client user.
export function clientIdForQuery(viewer: DashboardViewer, scope: DashboardScope): string {
  if (!scope.ok || scope.mode !== "one") {
    throw new Error("This view is not scoped to one client.");
  }
  if (viewer.role === "CLIENT") {
    if (!viewer.clientId || scope.clientId !== viewer.clientId) {
      throw new Error("Refusing to load another client's data.");
    }
  } else if (viewer.role !== "ADMIN") {
    throw new Error("Refusing to load client data.");
  }
  return scope.clientId;
}

export function keepRowsInScope<T extends { clientId: string | null }>(
  rows: T[],
  scope: DashboardScope,
): T[] {
  if (!scope.ok) return [];
  if (scope.mode === "all") return rows.filter((row) => row.clientId !== null);
  const clientId = scope.clientId;
  return rows.filter((row) => row.clientId === clientId);
}
