import { addMetrics, EMPTY_METRICS, type EodMetricSums } from "@/lib/eodMetrics";

export interface CallerTracker {
  callerId: string;
  name: string;
  sums: EodMetricSums;
}

export interface ClientTracker {
  clientId: string;
  name: string;
  totals: EodMetricSums;
  callers: CallerTracker[];
}

export interface TrackerTotalsRow {
  clientId: string | null;
  callerId: string;
  dials: number;
  pickups: number;
  sets: number;
  leads: number;
}

// Rows whose client is not in `clients` are dropped. Pass only the clients
// this viewer is allowed to see.
export function buildClientTrackers(input: {
  clients: { id: string; name: string }[];
  callers: { id: string; name: string }[];
  assigned: { clientId: string; callerId: string; callerName?: string }[];
  totals: TrackerTotalsRow[];
}): ClientTracker[] {
  const callerName = new Map(input.callers.map((caller) => [caller.id, caller.name]));
  const allowed = new Set(input.clients.map((client) => client.id));
  const byClient = new Map<string, Map<string, EodMetricSums>>();

  const bucketFor = (clientId: string) => {
    const existing = byClient.get(clientId);
    if (existing) return existing;
    const created = new Map<string, EodMetricSums>();
    byClient.set(clientId, created);
    return created;
  };

  for (const row of input.totals) {
    if (!row.clientId || !allowed.has(row.clientId)) continue;
    const bucket = bucketFor(row.clientId);
    const current = bucket.get(row.callerId) ?? { ...EMPTY_METRICS };
    bucket.set(row.callerId, addMetrics(current, row));
  }

  for (const link of input.assigned) {
    if (!allowed.has(link.clientId)) continue;
    const bucket = bucketFor(link.clientId);
    if (!bucket.has(link.callerId)) bucket.set(link.callerId, { ...EMPTY_METRICS });
    if (link.callerName && !callerName.has(link.callerId)) {
      callerName.set(link.callerId, link.callerName);
    }
  }

  return input.clients.map((client) => {
    const callerMap = byClient.get(client.id) ?? new Map<string, EodMetricSums>();
    const callers = [...callerMap.entries()]
      .map(([callerId, sums]) => ({
        callerId,
        name: callerName.get(callerId) ?? "Unknown",
        sums,
      }))
      .sort(
        (first, second) =>
          second.sums.sets - first.sums.sets ||
          second.sums.dials - first.sums.dials ||
          first.name.localeCompare(second.name),
      );
    const totals = callers.reduce((sum, caller) => addMetrics(sum, caller.sums), { ...EMPTY_METRICS });
    return { clientId: client.id, name: client.name, totals, callers };
  });
}
