import { getFloorMetrics } from "@/lib/floorMetrics";
import { resolveAllowlist } from "@/lib/offers";
import { prisma } from "@/lib/prisma";
import {
  authorizeMetricsRead,
  handleMetricsRead,
  type MetricsReadResult,
  type MetricsRequest,
  type ScopeClient,
  type ScopeViewer,
} from "@/lib/viewScope";

async function loadClientsFor(viewer: ScopeViewer): Promise<ScopeClient[]> {
  if (viewer.role === "CLIENT") {
    if (!viewer.clientId) return [];
    const client = await prisma.client.findUnique({
      where: { id: viewer.clientId },
      include: { offers: { select: { name: true } } },
    });
    return client ? [{ id: client.id, name: client.name, offers: client.offers }] : [];
  }
  if (viewer.role === "ADMIN") {
    const clients = await prisma.client.findMany({
      include: { offers: { select: { name: true } } },
      orderBy: { name: "asc" },
    });
    return clients.map((client) => ({ id: client.id, name: client.name, offers: client.offers }));
  }
  return [];
}

/**
 * Loads the single-source floor, then returns only what this viewer is allowed to read.
 * A caller or client asking for another client's board is rejected before that response is built.
 */
export async function readMetricsForViewer(
  viewer: ScopeViewer | null,
  request: MetricsRequest,
): Promise<MetricsReadResult> {
  const clients = viewer ? await loadClientsFor(viewer) : [];
  const decision = authorizeMetricsRead(viewer, request, clients);
  if (!decision.ok) return { status: decision.status, body: { error: decision.error } };
  const floor = await getFloorMetrics(new Date(), resolveAllowlist("*"));
  return handleMetricsRead({ viewer, request, clients, lines: floor.performance });
}
