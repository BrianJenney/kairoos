import { canonicalizeOfferName, offerByKey } from "@/lib/offers";
import {
  boardsFromLines,
  totalActivity,
  type FloorBoards,
  type PerformanceLine,
} from "@/lib/metrics";

export type MetricsRole = "ADMIN" | "CALLER" | "CLIENT" | "CLOSER";
export type MetricsSurface = "leaderboard" | "client";

export interface ScopeViewer {
  role: MetricsRole;
  clientId: string | null;
}

export interface ScopeClient {
  id: string;
  name: string;
  offers: readonly { name: string }[];
}

export interface MetricsRequest {
  surface: MetricsSurface;
  clientId: string | null;
  offerKey: string | null;
}

export type MetricsScope =
  | { kind: "floor"; offerKey: string | null }
  | { kind: "client"; clientId: string; offerKeys: readonly string[] };

export type ScopeDecision =
  | { ok: true; scope: MetricsScope }
  | { ok: false; status: 401 | 403 | 400 | 404; error: "signed-out" | "forbidden" | "unknown-offer" | "no-client" };

export interface MetricsReadBody extends FloorBoards {
  surface: MetricsSurface;
  clientId: string | null;
  offerKeys: string[];
  totals: ReturnType<typeof totalActivity>;
}

export type MetricsReadResult =
  | { status: 200; body: MetricsReadBody }
  | { status: 401 | 403 | 400 | 404; body: { error: "signed-out" | "forbidden" | "unknown-offer" | "no-client" } };

const ROLES: readonly MetricsRole[] = ["ADMIN", "CALLER", "CLIENT", "CLOSER"];

export function asMetricsViewer(role: string, clientId: string | null): ScopeViewer | null {
  if (!ROLES.includes(role as MetricsRole)) return null;
  return { role: role as MetricsRole, clientId };
}

/** Canonical offer keys for one client record. Names that are not a known offer contribute nothing. */
export function offerKeysForClient(client: ScopeClient): string[] {
  const names = [client.name, ...client.offers.map((offer) => offer.name)];
  const keys = new Set<string>();
  for (const name of names) {
    const offer = canonicalizeOfferName(name);
    if (offer) keys.add(offer.key);
  }
  return [...keys];
}

/**
 * The client page never follows another client's id.
 * A CLIENT query string is replaced with that user's own client before the read.
 */
export function pageClientRequest(viewer: ScopeViewer, requestedClientId: string | null): MetricsRequest {
  if (viewer.role === "CLIENT") {
    return { surface: "client", clientId: viewer.clientId, offerKey: null };
  }
  return { surface: "client", clientId: requestedClientId, offerKey: null };
}

export function authorizeMetricsRead(
  viewer: ScopeViewer | null,
  request: MetricsRequest,
  clients: readonly ScopeClient[],
): ScopeDecision {
  if (!viewer) return { ok: false, status: 401, error: "signed-out" };
  if (request.offerKey && !offerByKey(request.offerKey)) {
    return { ok: false, status: 400, error: "unknown-offer" };
  }

  if (viewer.role === "CLIENT" || request.surface === "client") {
    return authorizeClientSurface(viewer, request, clients);
  }

  return { ok: true, scope: { kind: "floor", offerKey: request.offerKey } };
}

function authorizeClientSurface(
  viewer: ScopeViewer,
  request: MetricsRequest,
  clients: readonly ScopeClient[],
): ScopeDecision {
  if (viewer.role === "CALLER" || viewer.role === "CLOSER") {
    return { ok: false, status: 403, error: "forbidden" };
  }

  if (viewer.role === "CLIENT") {
    if (!viewer.clientId) return { ok: false, status: 403, error: "forbidden" };
    if (request.clientId && request.clientId !== viewer.clientId) {
      return { ok: false, status: 403, error: "forbidden" };
    }
    const client = clients.find((item) => item.id === viewer.clientId);
    if (!client) return { ok: false, status: 403, error: "forbidden" };
    const offerKeys = offerKeysForClient(client);
    if (request.offerKey && !offerKeys.includes(request.offerKey)) {
      return { ok: false, status: 403, error: "forbidden" };
    }
    return {
      ok: true,
      scope: {
        kind: "client",
        clientId: viewer.clientId,
        offerKeys: request.offerKey ? [request.offerKey] : offerKeys,
      },
    };
  }

  const ordered = [...clients].sort((a, b) => a.name.localeCompare(b.name));
  const client = request.clientId ? clients.find((item) => item.id === request.clientId) : ordered[0];
  if (!client) return { ok: false, status: 404, error: "no-client" };
  const offerKeys = offerKeysForClient(client);
  if (request.offerKey && !offerKeys.includes(request.offerKey)) {
    return { ok: false, status: 403, error: "forbidden" };
  }
  return {
    ok: true,
    scope: {
      kind: "client",
      clientId: client.id,
      offerKeys: request.offerKey ? [request.offerKey] : offerKeys,
    },
  };
}

export function linesInScope(lines: readonly PerformanceLine[], scope: MetricsScope): PerformanceLine[] {
  if (scope.kind === "floor") {
    return scope.offerKey ? lines.filter((line) => line.offerKey === scope.offerKey) : [...lines];
  }
  const allowed = new Set(scope.offerKeys);
  return lines.filter((line) => allowed.has(line.offerKey));
}

/** Same decision the metrics route and the readMetrics server action return. */
export function handleMetricsRead(input: {
  viewer: ScopeViewer | null;
  request: MetricsRequest;
  clients: readonly ScopeClient[];
  lines: readonly PerformanceLine[];
}): MetricsReadResult {
  const decision = authorizeMetricsRead(input.viewer, input.request, input.clients);
  if (!decision.ok) return { status: decision.status, body: { error: decision.error } };
  const lines = linesInScope(input.lines, decision.scope);
  const boards = boardsFromLines(lines);
  return {
    status: 200,
    body: {
      surface: input.request.surface,
      clientId: decision.scope.kind === "client" ? decision.scope.clientId : null,
      offerKeys: [...new Set(lines.map((line) => line.offerKey))].sort((a, b) => a.localeCompare(b)),
      totals: totalActivity(lines),
      ...boards,
    },
  };
}
