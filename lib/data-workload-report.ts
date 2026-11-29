import { buildDataWorkloadContext, describeDatasets, LIFECYCLE } from "@/src/pricing/data-workload";
import type { RequirementsModel } from "@/src/types";

import { buildProcessingCapacity, describeCapacity } from "./processing-capacity";
import { describeQuantity } from "./workload-quantities";

export type DataWorkloadAnalysis = {
  workloadModel: string[];
  storageModel: string[];
  processingCapacity: string[];
  analyticsModel: string[];
};

/** Report section for batch data workloads: quantities with provenance, storage, capacity and analytics models. */
export function buildDataWorkloadAnalysis(requirements: RequirementsModel): DataWorkloadAnalysis | undefined {
  const profile = requirements.workloadProfile;
  const data = buildDataWorkloadContext(profile);
  if (!profile || !data) return undefined;

  const workloadModel = [
    ...profile.quantities.filter((q) => q.unit !== "flag" && q.unit !== "signals").map(describeQuantity),
    ...(requirements.workloadInterpretation?.corrections ?? []).map((c) => `Correction: ${c}`),
  ];

  const storageModel = [
    ...describeDatasets(data),
    `Lifecycle: hot for ${LIFECYCLE.hotDays} days, cool until day ${LIFECYCLE.coolUntilDays}, cold until the retention period ends, then deleted. Each dataset keeps its own retention; raw and processed sizes are modelled separately.`,
    `Steady state is reached when the longest retention fills (month ${Math.ceil(Math.max(...data.datasets.map((d) => d.retentionDays)) / 30)}); totals bill the steady-state month, and month-1 and month-12 figures are shown on the storage line.`,
    ...data.notes,
  ];

  const cap = buildProcessingCapacity(profile);
  const processingCapacity = cap
    ? [describeCapacity(cap), ...cap.assumptions, ...cap.unknowns.map((u) => `Unknown: ${u}`)]
    : ["No processing volume stated — capacity cannot be modelled."];

  const analyticsModel: string[] = [];
  if (data.analysts + data.dashboardUsers > 0) {
    analyticsModel.push(
      `${data.analysts} analysts and ${data.dashboardUsers} dashboard users are named users, not monthly active app users; they size the query engine, not the processing workers.`,
    );
  }
  if (data.peakQueryUsers) {
    analyticsModel.push(`Peak concurrent query users: ${data.peakQueryUsers.min}–${data.peakQueryUsers.max} (stated). Warehouse capacity and concurrency slots are sized to the upper bound.`);
  }
  analyticsModel.push(
    "Query frequency, data scanned per query and dashboard refresh rates are not stated; scan-based engines (per TB) and warehouses (per active hour) are priced from explicit assumed ranges shown on each analytics line.",
  );

  return { workloadModel, storageModel, processingCapacity, analyticsModel };
}
