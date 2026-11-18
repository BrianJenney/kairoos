export const EOD_METRIC_FIELDS = ["dials", "pickups", "sets", "leads"] as const;

export type EodMetricField = (typeof EOD_METRIC_FIELDS)[number];

export type EodMetricSums = Record<EodMetricField, number>;

// Stored columns stay dials/pickups/sets/leads. Client-facing words match the EOD form.
export const EOD_METRIC_LABELS: Record<EodMetricField, string> = {
  dials: "Calls",
  pickups: "Contacts",
  sets: "Meetings",
  leads: "Conversions",
};

export const EMPTY_METRICS: EodMetricSums = {
  dials: 0,
  pickups: 0,
  sets: 0,
  leads: 0,
};

export function addMetrics(left: EodMetricSums, right: EodMetricSums): EodMetricSums {
  return {
    dials: left.dials + right.dials,
    pickups: left.pickups + right.pickups,
    sets: left.sets + right.sets,
    leads: left.leads + right.leads,
  };
}
