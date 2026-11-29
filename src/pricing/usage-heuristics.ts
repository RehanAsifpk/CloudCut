import type { ArchitectureVariant, PricingService, RequirementsModel } from "@/src/types";

import {
  allocateDatasets,
  archiveUsage,
  describeDatasets,
  engineUsage,
  hasAnalyticsAudience,
  hasArchiveComponent,
  LIFECYCLE,
  objectStoreUsage,
  provisionedWarehouseUsage,
  RETRIEVAL,
  scanUsage,
  serverlessWarehouseUsage,
  steadyStateMonth,
} from "./data-workload";
import { calculateMonthlyCost, type EstimateConfidence, type MeterUsage } from "./engine";
import { findPricing, HOURS_PER_MONTH } from "./load-pricing";
import { buildWorkloadUsageContext, type WorkloadUsageContext } from "./workload-usage-context";

type VariantComponent = ArchitectureVariant["components"][number];

export type ComponentUsageConfidence = EstimateConfidence;

export type ComponentRole = "api" | "worker" | "scheduled" | "frontend" | "data" | "support";

export type ComponentUsageDerivation = {
  usage: MeterUsage;
  usageLow?: MeterUsage;
  usageHigh?: MeterUsage;
  usageAssumptions: Record<string, number | string | null>;
  warnings: string[];
  confidence: ComponentUsageConfidence;
  workloadBasis: string;
  usageKind: string;
  role: ComponentRole;
};

type RuleResult = {
  dims: Record<string, number>;
  /** Explicit optimistic/pessimistic usage scenarios; when present they replace the confidence multipliers. */
  lowDims?: Record<string, number>;
  highDims?: Record<string, number>;
  sku?: string;
  assumptions?: Record<string, number | string | null>;
  warnings?: string[];
  confidence: ComponentUsageConfidence;
  basis: string;
};

type RuleInput = {
  ctx: WorkloadUsageContext;
  variant: ArchitectureVariant;
  component: VariantComponent;
  pricing: PricingService;
  role: ComponentRole;
  strategy: ArchitectureVariant["strategy"];
  config: Record<string, string | number | boolean>;
  requirements: RequirementsModel;
};

const SECONDS_PER_HOUR = 3600;

// ---------- helpers ----------

function cfgNumber(config: RuleInput["config"], keys: string[]): number | undefined {
  for (const key of keys) {
    const raw = config[key];
    const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw.replace(/[^0-9.]/g, "")) : NaN;
    if (Number.isFinite(n) && n > 0) {
      return n;
    }
  }
  return undefined;
}

function cfgFlag(config: RuleInput["config"], keys: string[]): boolean {
  return keys.some((k) => config[k] === true || config[k] === "true");
}

function cfgString(config: RuleInput["config"], keys: string[]): string | undefined {
  for (const key of keys) {
    const raw = config[key];
    if (typeof raw === "string" && raw.trim()) {
      return raw.trim();
    }
  }
  return undefined;
}

export function componentRole(component: VariantComponent, ctx?: WorkloadUsageContext): ComponentRole {
  const text = `${component.logicalComponentId} ${component.purpose} ${component.serviceName}`.toLowerCase();
  if (/schedul|cron|timer|nightly|hourly|daily (job|batch|run)/.test(text)) return "scheduled";
  if (/worker|job|background|consumer|processor|processing|pipeline|batch|etl|enrich|async|ingest|collect|transform/.test(text)) return "worker";
  if (/frontend|static|spa\b|website|web ui|\bui\b|portal|dashboard/.test(text)) return "frontend";
  if (/\bapi\b|backend|endpoint|http|gateway|web app|server/.test(text)) return "api";
  if (/database|store|storage|cache|queue|bucket/.test(text)) return "data";
  return ctx?.async && !ctx.httpRequestsPerMonth ? "worker" : "support";
}

/** Work items per month that flow through async components. */
function workItems(ctx: WorkloadUsageContext): number | undefined {
  return ctx.throughput?.value ?? ctx.monthlyJobRuns;
}

function processingSecondsPerUnit(ctx: WorkloadUsageContext, fallback: number): { value: number; stated: boolean } {
  const stated = ctx.metric("avgProcessingSecondsPerUnit");
  return stated !== undefined ? { value: stated, stated: true } : { value: fallback, stated: false };
}

function jobRunsAndMinutes(ctx: WorkloadUsageContext): { runs: number; minutes: number; runsStated: boolean; minutesStated: boolean } {
  const statedRuns = ctx.monthlyJobRuns;
  const statedMinutes = ctx.metric("avgJobMinutes");
  const dataDriven =
    ctx.monthlyDataVolumeGb !== undefined && statedMinutes === undefined
      ? Math.max(10, Math.min(240, ((ctx.monthlyDataVolumeGb / Math.max(1, statedRuns ?? 30)) / 5) * 60))
      : undefined;
  return {
    runs: statedRuns ?? 30,
    minutes: statedMinutes ?? dataDriven ?? 15,
    runsStated: statedRuns !== undefined,
    minutesStated: statedMinutes !== undefined,
  };
}

function containerShape(strategy: RuleInput["strategy"], config: RuleInput["config"]): { vcpu: number; memoryGb: number; stated: boolean } {
  const vcpu = cfgNumber(config, ["vcpu", "cpu", "vCPU", "cpuCores"]);
  const memMb = cfgNumber(config, ["memoryMb", "memoryMB"]);
  const memGb = cfgNumber(config, ["memoryGb", "memoryGB", "memory"]);
  const memory = memMb !== undefined ? memMb / 1024 : memGb !== undefined ? (memGb > 64 ? memGb / 1024 : memGb) : undefined;
  if (vcpu !== undefined || memory !== undefined) {
    const v = vcpu !== undefined ? (vcpu > 16 ? vcpu / 1024 : vcpu) : 0.5;
    return { vcpu: v, memoryGb: memory ?? v * 2, stated: true };
  }
  if (strategy === "scalability-focused") return { vcpu: 1, memoryGb: 2, stated: false };
  if (strategy === "balanced") return { vcpu: 0.5, memoryGb: 1, stated: false };
  return { vcpu: 0.25, memoryGb: 0.5, stated: false };
}

function minInstances(input: RuleInput, fallback: number): number {
  return Math.max(
    1,
    Math.round(cfgNumber(input.config, ["minInstances", "minTasks", "minTaskCount", "minReplicas", "instanceCount", "instances", "nodes", "nodeCount"]) ?? fallback),
  );
}

function peakScaledInstances(ctx: WorkloadUsageContext, perInstance: number): number {
  return Math.max(1, Math.ceil(ctx.peakConcurrent / perInstance));
}

function sourceConfidence(...sources: Array<string | boolean>): ComponentUsageConfidence {
  const values = sources.map((s) => (s === true || s === "stated" ? 2 : s === "derived" ? 1 : 0));
  const min = Math.min(...values);
  return min === 2 ? "high" : min === 1 ? "medium" : "low";
}

// ---------- rules per usage kind ----------

function functionsRule(input: RuleInput): RuleResult {
  const { ctx, role, config } = input;
  const isAzure = input.variant.provider === "azure";
  const asWorker = role === "worker" || role === "scheduled";
  const items = workItems(ctx);
  let requests: number;
  let basis: string;
  let volumeSource: string;
  if (asWorker && items !== undefined) {
    requests = items;
    basis = `1 execution per ${ctx.throughput?.metricKey ?? "monthlyJobRuns"}`;
    volumeSource = "stated";
  } else if (asWorker && role === "scheduled") {
    requests = 30 * 24;
    basis = "hourly schedule assumed (720 runs/month)";
    volumeSource = "assumed";
  } else if (!asWorker && ctx.httpRequestsPerMonth > 0) {
    requests = ctx.httpRequestsPerMonth;
    basis = `inbound HTTP requests (${ctx.httpRequestsSource})`;
    volumeSource = ctx.httpRequestsSource;
  } else {
    requests = 100_000;
    basis = "placeholder 100K executions/month (no volume stated)";
    volumeSource = "assumed";
  }
  const duration = processingSecondsPerUnit(ctx, asWorker ? 10 : 0.3);
  const memoryMb =
    cfgNumber(config, ["memoryMb", "memoryMB", "memorySize", "instanceMemoryMb"]) ??
    (isAzure ? 2048 : asWorker ? 1024 : 512);
  const gbSeconds = requests * duration.value * (memoryMb / 1024);
  const warnings: string[] = [];
  if (!duration.stated) warnings.push(`Execution time per invocation assumed at ${duration.value}s`);
  if (isAzure && cfgNumber(config, ["memoryMb", "instanceMemoryMb"]) === undefined) {
    warnings.push("Flex Consumption bills the instance memory size (default 2,048 MB)");
  }
  return {
    dims: { requests, gbSeconds },
    assumptions: {
      monthlyInvocations: Math.round(requests),
      secondsPerInvocation: duration.value,
      memoryMb,
      gbSeconds: Math.round(gbSeconds),
      workerExecutionHours: asWorker ? Number(((requests * duration.value) / SECONDS_PER_HOUR).toFixed(2)) : null,
    },
    warnings,
    confidence: sourceConfidence(volumeSource, duration.stated ? "stated" : "derived"),
    basis,
  };
}

function containersRule(input: RuleInput): RuleResult {
  const { ctx, role, strategy, config } = input;
  const shape = containerShape(strategy, config);
  const scaleToZeroCapable = input.pricing.id === "azure-container-apps" || input.pricing.id === "aws-batch";
  const asWorker = role === "worker" || role === "scheduled";
  const items = workItems(ctx);
  let taskHours: number;
  let basis: string;
  let volumeSource: string;
  const extra: Record<string, number | string | null> = {};
  const warnings: string[] = [];

  if (asWorker && items !== undefined && strategy !== "scalability-focused") {
    const minutesPerUnit = processingSecondsPerUnit(ctx, 120);
    const busy = (items * minutesPerUnit.value) / SECONDS_PER_HOUR;
    const alwaysOn = cfgNumber(config, ["minTasks", "minTaskCount", "minReplicas", "minInstances"]) !== undefined && !scaleToZeroCapable;
    taskHours = alwaysOn ? HOURS_PER_MONTH : Math.min(HOURS_PER_MONTH, Math.max(busy, 1));
    basis = alwaysOn
      ? "worker kept warm (min task configured) 730 h"
      : `${items} work items × ${minutesPerUnit.value}s ÷ 3600 (scale to zero between items)`;
    volumeSource = minutesPerUnit.stated ? "stated" : "derived";
    extra.workerExecutionHours = Number(taskHours.toFixed(2));
    extra.averageProcessingDurationPerUnit = minutesPerUnit.stated ? minutesPerUnit.value : null;
    if (!minutesPerUnit.stated) warnings.push(`Worker execution time per work item not specified (assumed ${minutesPerUnit.value}s)`);
  } else if (asWorker && strategy === "scalability-focused") {
    const tasks = minInstances(input, 1);
    taskHours = HOURS_PER_MONTH * tasks;
    basis = `${tasks} always-on worker task(s) for headroom (scalability-focused)`;
    volumeSource = items !== undefined ? "derived" : "assumed";
    extra.workerExecutionHours = taskHours;
  } else if (asWorker) {
    taskHours = 80;
    basis = "throughput unknown — 80 worker-hours placeholder";
    volumeSource = "assumed";
    warnings.push("Throughput volume unknown — worker hours are a placeholder");
    extra.workerExecutionHours = taskHours;
  } else if (scaleToZeroCapable && (strategy === "cost-conscious" || strategy === "serverless")) {
    const active = Math.min(HOURS_PER_MONTH, Math.max(30, (ctx.httpRequestsPerMonth * 0.3 * 3) / SECONDS_PER_HOUR));
    taskHours = active;
    basis = "scale-to-zero: active hours ≈ requests × 0.3 s × 3 overlap factor (min 30 h)";
    volumeSource = ctx.httpRequestsSource === "none" ? "assumed" : ctx.httpRequestsSource;
  } else {
    const tasks = Math.max(minInstances(input, strategy === "scalability-focused" ? 2 : 1), peakScaledInstances(ctx, shape.vcpu * 200));
    taskHours = HOURS_PER_MONTH * tasks;
    basis = `${tasks} always-on task(s): max(min tasks, peak ${ctx.peakConcurrent} concurrent ÷ ${shape.vcpu * 200} per task)`;
    volumeSource = ctx.peakSource === "stated" ? "stated" : "derived";
  }

  const provisionedMemoryOnly = input.pricing.id === "aws-app-runner";
  if (provisionedMemoryOnly && taskHours < HOURS_PER_MONTH) {
    warnings.push("App Runner keeps ≥1 provisioned instance: memory billed 730 h, vCPU only while active");
  }
  return {
    dims: {
      vcpuHours: taskHours * shape.vcpu,
      memoryGbHours: (provisionedMemoryOnly ? Math.max(taskHours, HOURS_PER_MONTH) : taskHours) * shape.memoryGb,
      requests: asWorker ? 0 : ctx.httpRequestsPerMonth,
    },
    assumptions: {
      ...extra,
      taskHours: Number(taskHours.toFixed(2)),
      vcpuPerTask: shape.vcpu,
      memoryGbPerTask: shape.memoryGb,
    },
    warnings: [
      ...warnings,
      ...(shape.stated ? [] : [`Task size assumed ${shape.vcpu} vCPU / ${shape.memoryGb} GB for ${strategy} strategy`]),
    ],
    confidence: sourceConfidence(volumeSource, shape.stated ? "stated" : "derived"),
    basis,
  };
}

function instanceRule(input: RuleInput): RuleResult {
  const { ctx, strategy, role } = input;
  const items = workItems(ctx);
  const base = minInstances(input, strategy === "scalability-focused" ? 2 : 1);
  const scaled = role === "worker" ? base : Math.max(base, peakScaledInstances(ctx, 500));
  return {
    dims: { instanceHours: HOURS_PER_MONTH * scaled },
    assumptions: {
      instances: scaled,
      hoursPerMonth: HOURS_PER_MONTH,
      instanceSize: cfgString(input.config, ["sku", "instanceType", "tier", "size", "plan"]) ?? "strategy default",
    },
    warnings: scaled > base ? [] : ["Always-on instance bills 730 h/month regardless of traffic"],
    confidence: ctx.peakSource === "stated" || items !== undefined ? "medium" : "low",
    basis: `${scaled} instance(s) × 730 h (always-on)`,
  };
}

function kubernetesRule(input: RuleInput): RuleResult {
  const nodes = minInstances(input, input.strategy === "cost-conscious" ? 2 : 3);
  return {
    dims: { resourceHours: HOURS_PER_MONTH, instanceHours: HOURS_PER_MONTH * nodes },
    assumptions: { clusters: 1, nodes },
    warnings: ["Node count is a sizing assumption; Kubernetes system pods consume part of each node"],
    confidence: "low",
    basis: `1 cluster + ${nodes} nodes × 730 h`,
  };
}

function batchRule(input: RuleInput, vmBased: boolean): RuleResult {
  const { ctx } = input;
  const { runs, minutes, runsStated, minutesStated } = jobRunsAndMinutes(ctx);
  const jobHours = (runs * minutes) / 60;
  const shape = vmBased ? { vcpu: 2, memoryGb: 8 } : { vcpu: 2, memoryGb: 4 };
  const nodes = vmBased ? Math.max(1, Math.round(cfgNumber(input.config, ["nodes", "poolSize"]) ?? 1)) : 1;
  return {
    dims: vmBased
      ? { instanceHours: jobHours * nodes }
      : { vcpuHours: jobHours * shape.vcpu, memoryGbHours: jobHours * shape.memoryGb },
    assumptions: { monthlyJobRuns: runs, minutesPerRun: Number(minutes.toFixed(1)), jobHours: Number(jobHours.toFixed(2)), ...(vmBased ? { poolNodes: nodes } : shape) },
    warnings: [
      ...(runsStated ? [] : ["Job runs per month not stated (assumed 30 daily runs)"]),
      ...(minutesStated ? [] : [`Job duration assumed ${minutes.toFixed(0)} min per run`]),
    ],
    confidence: sourceConfidence(runsStated, minutesStated ? "stated" : "derived"),
    basis: `${runs} runs × ${minutes.toFixed(0)} min`,
  };
}

function capacityJobRule(input: RuleInput, unitsPerJob: number, label: string): RuleResult {
  const { runs, minutes, runsStated, minutesStated } = jobRunsAndMinutes(input.ctx);
  const units = cfgNumber(input.config, ["dpu", "workers", "dbu", "units", "maxCapacity"]) ?? unitsPerJob;
  const hours = (runs * minutes) / 60;
  return {
    dims: { capacityUnitHours: hours * units, activityRuns: runs * 3 },
    assumptions: { monthlyJobRuns: runs, minutesPerRun: Number(minutes.toFixed(1)), [`${label}PerJob`]: units },
    warnings: [
      ...(runsStated ? [] : ["Job runs per month not stated (assumed 30 daily runs)"]),
      ...(minutesStated ? [] : [`Job duration assumed ${minutes.toFixed(0)} min per run`]),
    ],
    confidence: sourceConfidence(runsStated, minutesStated ? "stated" : "derived"),
    basis: `${runs} runs × ${minutes.toFixed(0)} min × ${units} ${label}`,
  };
}

function sparkRule(input: RuleInput): RuleResult {
  const { runs, minutes, runsStated, minutesStated } = jobRunsAndMinutes(input.ctx);
  const hours = (runs * minutes) / 60;
  const vcpu = cfgNumber(input.config, ["vcpu", "cores"]) ?? 8;
  const dbu = cfgNumber(input.config, ["dbu"]) ?? 4;
  return {
    dims: { vcpuHours: hours * vcpu, memoryGbHours: hours * vcpu * 4, capacityUnitHours: hours * dbu },
    assumptions: { monthlyJobRuns: runs, minutesPerRun: Number(minutes.toFixed(1)), vcpuPerJob: vcpu, dbuPerHour: dbu },
    warnings: [
      ...(runsStated ? [] : ["Job runs per month not stated (assumed 30 daily runs)"]),
      ...(minutesStated ? [] : [`Spark job duration assumed ${minutes.toFixed(0)} min`]),
    ],
    confidence: sourceConfidence(runsStated, minutesStated ? "stated" : "derived"),
    basis: `${runs} runs × ${minutes.toFixed(0)} min`,
  };
}

function apiGatewayRule(input: RuleInput): RuleResult {
  const { ctx } = input;
  return {
    dims: { requests: ctx.httpRequestsPerMonth },
    assumptions: { monthlyRequests: ctx.httpRequestsPerMonth, requestsSource: ctx.httpRequestsSource },
    confidence: sourceConfidence(ctx.httpRequestsSource),
    basis: `inbound requests (${ctx.httpRequestsSource})`,
  };
}

function realtimeRule(input: RuleInput): RuleResult {
  const { ctx } = input;
  const connections = ctx.peakConcurrent;
  const messages = ctx.metric("monthlyRealtimeMessages") ?? connections * 60 * HOURS_PER_MONTH * 0.25;
  return {
    dims: {
      messages,
      connectionMinutes: connections * 60 * HOURS_PER_MONTH * 0.5,
      monthlyUnits: Math.max(1, Math.ceil(connections / 1000)),
      requests: ctx.httpRequestsPerMonth * 0.2,
    },
    assumptions: { peakConnections: connections, monthlyMessages: Math.round(messages) },
    warnings: ["Connections assumed open 50% of the month at 1 message per minute"],
    confidence: ctx.peakSource === "stated" ? "medium" : "low",
    basis: `${connections} concurrent connections`,
  };
}

function cdnRule(input: RuleInput): RuleResult {
  const { ctx } = input;
  const stated = ctx.metric("monthlyEgressGb");
  const transferGb = stated ?? Math.max(10, (ctx.httpRequestsPerMonth * 2 * 50) / 1_000_000);
  return {
    dims: { transferGb, requests: ctx.httpRequestsPerMonth * 2, monthlyUnits: 1 },
    assumptions: { egressGb: Number(transferGb.toFixed(1)), edgeRequests: ctx.httpRequestsPerMonth * 2 },
    warnings: stated ? [] : ["Egress assumed at 2 edge requests × 50 KB per API request (min 10 GB)"],
    confidence: stated ? "high" : sourceConfidence(ctx.httpRequestsSource === "none" ? "assumed" : "derived"),
    basis: stated ? "stated monthlyEgressGb" : "derived from request volume",
  };
}

function webHostingRule(input: RuleInput): RuleResult {
  const cdn = cdnRule(input);
  const ssr = cfgFlag(input.config, ["ssr", "serverSideRendering"]);
  return {
    dims: {
      ...cdn.dims,
      monthlyUnits: 1,
      buildMinutes: 30 * 4,
      storageGb: 1,
      requests: ssr ? input.ctx.httpRequestsPerMonth : 0,
      gbHours: ssr ? (input.ctx.httpRequestsPerMonth * 0.2 * 0.5) / SECONDS_PER_HOUR : 0,
    },
    assumptions: { ...cdn.assumptions, buildsPerMonth: 30, serverSideRendering: ssr ? "yes" : "no" },
    warnings: cdn.warnings,
    confidence: cdn.confidence,
    basis: `static hosting${ssr ? " + SSR" : ""}; ${cdn.basis}`,
  };
}

function loadBalancerRule(input: RuleInput): RuleResult {
  const { ctx } = input;
  const rps = ctx.httpRequestsPerMonth / (HOURS_PER_MONTH * SECONDS_PER_HOUR);
  const capacityUnits = Math.max(1, Math.ceil(Math.max(rps / 25, ctx.peakConcurrent / 3000)));
  return {
    dims: { resourceHours: HOURS_PER_MONTH, capacityUnitHours: capacityUnits * HOURS_PER_MONTH },
    assumptions: { averageRequestsPerSecond: Number(rps.toFixed(2)), capacityUnits },
    confidence: "medium",
    basis: "730 h + capacity units from average request rate",
  };
}

function dnsRule(input: RuleInput): RuleResult {
  return {
    dims: { monthlyUnits: 1, dnsQueries: Math.max(1_000_000, input.ctx.httpRequestsPerMonth * 0.2) },
    assumptions: { hostedZones: 1 },
    confidence: "medium",
    basis: "1 hosted zone; queries ≈ 20% of requests (resolver caching)",
  };
}

function wafRule(input: RuleInput): RuleResult {
  return {
    dims: { monthlyUnits: 1, wafRules: 5, requests: input.ctx.httpRequestsPerMonth },
    assumptions: { webAcls: 1, rules: 5 },
    confidence: sourceConfidence(input.ctx.httpRequestsSource),
    basis: "1 web ACL with 5 rules; all inbound requests inspected",
  };
}

function natRule(input: RuleInput): RuleResult {
  const gateways = input.strategy === "scalability-focused" ? 2 : 1;
  const calls = input.ctx.apiCallsPerMonth ?? (workItems(input.ctx) ?? 0) * 10;
  const processedGb = 5 + (calls * 50) / 1_000_000;
  return {
    dims: { resourceHours: HOURS_PER_MONTH * gateways, processedGb },
    assumptions: { gateways, outboundCalls: calls, processedGb: Number(processedGb.toFixed(1)) },
    warnings: ["Outbound traffic assumed 50 KB per external API call plus 5 GB baseline"],
    confidence: input.ctx.apiCallsPerMonth !== undefined ? "medium" : "low",
    basis: `${gateways} gateway(s) × 730 h`,
  };
}

function queueRule(input: RuleInput): RuleResult {
  const { ctx } = input;
  const items = workItems(ctx);
  const opsPerMessage = 3;
  if (items !== undefined) {
    const messages = items;
    return {
      dims: { requests: messages * opsPerMessage, monthlyUnits: 1, storageGb: 1 },
      assumptions: {
        queueMessagesPerMonth: messages,
        operationsPerMessage: opsPerMessage,
        averageProcessingOperationsPerUnit: null,
        derivation: "1 message per stated work unit × (send + receive + delete)",
        messagesThousand: messages / 1000,
      },
      warnings: ["Queue volume excludes retries and dead-letter traffic"],
      confidence: "medium",
      basis: `queue volume from ${ctx.throughput?.metricKey ?? "monthlyJobRuns"}=${items}`,
    };
  }
  const fallback = Math.max(10_000, ctx.httpRequestsPerMonth * 0.2);
  return {
    dims: { requests: fallback * opsPerMessage, monthlyUnits: 1, storageGb: 1 },
    assumptions: { queueMessagesPerMonth: Math.round(fallback), derivation: "placeholder: 20% of requests enqueue work", averageProcessingOperationsPerUnit: null },
    warnings: ["Work item volume unknown — queue sizing is a placeholder"],
    confidence: "low",
    basis: "default async queue placeholder",
  };
}

function pubsubRule(input: RuleInput): RuleResult {
  const { ctx } = input;
  const events = workItems(ctx) ?? Math.max(10_000, ctx.httpRequestsPerMonth * 0.05);
  return {
    dims: { requests: events, messages: events, events, emails: 0 },
    assumptions: { publishedEventsPerMonth: Math.round(events) },
    warnings: workItems(ctx) === undefined ? ["Event volume assumed at 5% of requests"] : [],
    confidence: workItems(ctx) !== undefined ? "medium" : "low",
    basis: "1 published event per work item",
  };
}

function eventsRule(input: RuleInput): RuleResult {
  const pub = pubsubRule(input);
  return { ...pub, dims: { events: (pub.dims.events ?? 0) * 2 }, basis: "2 events per work item (created + completed)" };
}

function schedulerRule(input: RuleInput): RuleResult {
  const runs = input.ctx.monthlyJobRuns ?? 30 * 24;
  return {
    dims: { invocations: runs },
    assumptions: { scheduledInvocations: runs },
    warnings: input.ctx.monthlyJobRuns === undefined ? ["Schedule frequency not stated (assumed hourly)"] : [],
    confidence: input.ctx.monthlyJobRuns !== undefined ? "high" : "low",
    basis: input.ctx.monthlyJobRuns !== undefined ? "stated monthlyJobRuns" : "hourly schedule assumed",
  };
}

function workflowRule(input: RuleInput): RuleResult {
  const runs = workItems(input.ctx) ?? 1000;
  const steps = cfgNumber(input.config, ["steps", "stateTransitionsPerRun", "actionsPerRun"]) ?? 8;
  return {
    dims: { stateTransitions: runs * steps, connectorCalls: runs * 2 },
    assumptions: { workflowRunsPerMonth: runs, stepsPerRun: steps },
    warnings: [
      `Workflow steps per run assumed at ${steps}`,
      ...(workItems(input.ctx) === undefined ? ["Workflow run volume not stated (assumed 1,000/month)"] : []),
    ],
    confidence: workItems(input.ctx) !== undefined ? "medium" : "low",
    basis: `${runs} runs × ${steps} steps`,
  };
}

function streamRule(input: RuleInput): RuleResult {
  const { ctx } = input;
  const ingestGb = ctx.monthlyDataVolumeGb ?? 30;
  const events = ctx.metric("monthlyEvents") ?? (ingestGb * 1_000_000) / 2;
  const units = Math.max(1, Math.round(cfgNumber(input.config, ["shards", "throughputUnits", "streamingUnits"]) ?? 1));
  return {
    dims: { resourceHours: HOURS_PER_MONTH * units, processedGb: ingestGb, readGb: ingestGb * 2, events },
    assumptions: { ingestGbPerMonth: ingestGb, consumers: 2, units },
    warnings: ctx.monthlyDataVolumeGb === undefined ? ["Stream ingest volume not stated (assumed 30 GB/month)"] : [],
    confidence: ctx.monthlyDataVolumeGb !== undefined ? "medium" : "low",
    basis: `${ingestGb} GB/month ingested, read by 2 consumers`,
  };
}

function kafkaRule(input: RuleInput): RuleResult {
  const brokers = Math.max(3, Math.round(cfgNumber(input.config, ["brokers", "brokerCount"]) ?? 3));
  const ingestGb = input.ctx.monthlyDataVolumeGb ?? 30;
  return {
    dims: { instanceHours: HOURS_PER_MONTH * brokers, storageGb: Math.max(100, (ingestGb / 30) * 7 * 3) },
    assumptions: { brokers, retentionDays: 7, replicationFactor: 3 },
    warnings: ["Broker storage = 7 days retention × replication factor 3"],
    confidence: "low",
    basis: `${brokers} brokers × 730 h`,
  };
}

function databaseInstanceRule(input: RuleInput): RuleResult {
  const { ctx, strategy, config } = input;
  const ha = cfgFlag(config, ["multiAz", "multiAZ", "highAvailability", "zoneRedundant", "ha"]) || strategy === "scalability-focused";
  const instances = ha ? 2 : 1;
  const storageGb = cfgNumber(config, ["storageGb", "allocatedStorageGb"]) ?? Math.max(input.variant.provider === "azure" ? 32 : 20, ctx.databaseSizeGb);
  return {
    dims: { instanceHours: HOURS_PER_MONTH * instances, storageGb: storageGb * instances, ioRequests: ctx.httpRequestsPerMonth * 2 },
    assumptions: {
      instanceHoursNote: "Managed database priced as always-on instance hours",
      highAvailability: ha ? "yes (standby doubles compute + storage)" : "no (single zone)",
      storageGb,
      databaseSizeSource: ctx.databaseSizeSource,
    },
    warnings: ctx.databaseSizeSource === "stated" ? [] : [`Database size not stated (assumed ${storageGb} GB)`],
    confidence: "medium",
    basis: `${instances} instance(s) × 730 h + ${storageGb} GB`,
  };
}

function serverlessSqlRule(input: RuleInput): RuleResult {
  const { ctx, strategy } = input;
  const interactive = ctx.httpRequestsPerMonth > 0 && (input.requirements.requirements.frontend || ctx.mau !== undefined);
  const items = workItems(ctx);
  const activeHours = interactive
    ? HOURS_PER_MONTH
    : Math.min(HOURS_PER_MONTH, Math.max(30, ((items ?? 1000) * 120) / SECONDS_PER_HOUR + (ctx.monthlyJobRuns ?? 30)));
  const avgUnits = strategy === "scalability-focused" ? 2 : strategy === "balanced" ? 1 : 0.5;
  return {
    dims: {
      capacityUnitHours: activeHours * avgUnits,
      storageGb: ctx.databaseSizeGb,
      ioRequests: ctx.httpRequestsPerMonth * 2 + (items ?? 0) * 20,
    },
    assumptions: { activeHours: Number(activeHours.toFixed(1)), averageCapacityUnits: avgUnits, autoPause: interactive ? "rarely (steady interactive traffic)" : "between processing windows" },
    warnings: ["Serverless DB capacity units averaged over active hours (auto-pause when idle)"],
    confidence: "low",
    basis: `${activeHours.toFixed(0)} active h × ${avgUnits} units`,
  };
}

function nosqlRule(input: RuleInput): RuleResult {
  const { ctx } = input;
  const items = workItems(ctx) ?? 0;
  const reads = ctx.httpRequestsPerMonth * 2 + items * 5;
  const writes = ctx.httpRequestsPerMonth * 0.3 + items * 3;
  return {
    dims: { readUnits: reads, writeUnits: writes, requestUnits: reads + writes * 5, storageGb: ctx.databaseSizeGb },
    assumptions: { readsPerMonth: Math.round(reads), writesPerMonth: Math.round(writes), itemSizeKb: 1 },
    warnings: ["Item size assumed ≤1 KB (1 write unit / 1 RU read); larger items cost proportionally more"],
    confidence: sourceConfidence(ctx.httpRequestsSource === "none" ? (items ? "derived" : "assumed") : ctx.httpRequestsSource),
    basis: "reads/writes derived from requests and work items",
  };
}

function cacheRule(input: RuleInput): RuleResult {
  const nodes = input.variant.provider === "aws" && input.strategy === "scalability-focused" ? 2 : 1;
  return {
    dims: { instanceHours: HOURS_PER_MONTH * nodes },
    assumptions: { nodes, note: nodes > 1 ? "primary + replica" : "single node" },
    warnings: nodes === 1 && input.variant.provider === "aws" ? ["Single cache node has no automatic failover"] : [],
    confidence: "medium",
    basis: `${nodes} node(s) × 730 h`,
  };
}

function searchRule(input: RuleInput): RuleResult {
  const nodes = input.strategy === "scalability-focused" ? 2 : 1;
  return {
    dims: { instanceHours: HOURS_PER_MONTH * nodes, storageGb: Math.max(10, input.ctx.storedDataGb * 0.2) },
    assumptions: { nodes },
    warnings: nodes === 1 ? ["Single search node/replica has no SLA"] : [],
    confidence: "medium",
    basis: `${nodes} node(s) × 730 h`,
  };
}

function warehouseRule(input: RuleInput): RuleResult {
  const queryHours = input.ctx.metric("monthlyQueryHours") ?? 60;
  const rpu = input.strategy === "cost-conscious" ? 4 : 8;
  return {
    dims: { capacityUnitHours: queryHours * rpu, storageGb: input.ctx.storedDataGb },
    assumptions: { activeQueryHours: queryHours, baseCapacityUnits: rpu },
    warnings: ["Active query time assumed 2 h/day"],
    confidence: "low",
    basis: `${queryHours} query-hours × ${rpu} RPU`,
  };
}

function objectStorageRule(input: RuleInput): RuleResult {
  const { ctx } = input;
  const items = workItems(ctx) ?? 0;
  const writes = Math.max(1000, items * 2 + (ctx.mau ?? 0) * 2);
  const reads = Math.max(10_000, ctx.httpRequestsPerMonth * 0.3 + items * 2);
  return {
    dims: { storageGb: ctx.storedDataGb, writeRequests: writes, readRequests: reads },
    assumptions: { storedGb: ctx.storedDataGb, storedDataSource: ctx.storedDataSource, writesPerMonth: Math.round(writes), readsPerMonth: Math.round(reads) },
    warnings: ctx.storedDataSource === "stated" ? [] : [`Stored data not stated (assumed ${ctx.storedDataGb} GB)`],
    confidence: sourceConfidence(ctx.storedDataSource),
    basis: `${ctx.storedDataGb} GB stored (${ctx.storedDataSource})`,
  };
}

function simpleStorageRule(input: RuleInput, gb: number, label: string): RuleResult {
  const stated = cfgNumber(input.config, ["storageGb", "sizeGb"]);
  return {
    dims: { storageGb: stated ?? gb, monthlyUnits: 1 },
    assumptions: { storedGb: stated ?? gb },
    warnings: stated ? [] : [`${label} size assumed ${gb} GB`],
    confidence: stated ? "high" : "low",
    basis: `${stated ?? gb} GB`,
  };
}

function queryScanRule(input: RuleInput): RuleResult {
  const queries = input.ctx.metric("monthlyQueries") ?? 300;
  const scannedGb = Math.min(input.ctx.monthlyDataVolumeGb ?? input.ctx.storedDataGb, 50) * 0.2;
  const tb = (queries * scannedGb) / 1024;
  return {
    dims: { dataScannedTb: tb },
    assumptions: { queriesPerMonth: queries, gbScannedPerQuery: Number(scannedGb.toFixed(2)) },
    warnings: ["Assumes partitioned/columnar data (20% of a ≤50 GB dataset scanned per query)"],
    confidence: "low",
    basis: `${queries} queries × ${scannedGb.toFixed(1)} GB`,
  };
}

function llmRule(input: RuleInput): RuleResult {
  const { ctx } = input;
  const requests = ctx.metric("monthlyLlmRequests") ?? workItems(ctx) ?? Math.max(1000, ctx.httpRequestsPerMonth * 0.05);
  const inTok = ctx.metric("avgInputTokens") ?? 1500;
  const outTok = ctx.metric("avgOutputTokens") ?? 400;
  return {
    dims: { inputTokensK: (requests * inTok) / 1000, outputTokensK: (requests * outTok) / 1000 },
    assumptions: { llmRequestsPerMonth: Math.round(requests), avgInputTokens: inTok, avgOutputTokens: outTok },
    warnings: ["Token counts per request assumed unless stated; model choice changes cost 10-50x"],
    confidence: ctx.metric("monthlyLlmRequests") !== undefined ? "medium" : "low",
    basis: `${Math.round(requests)} requests × ${inTok}/${outTok} tokens`,
  };
}

function mlEndpointRule(input: RuleInput): RuleResult {
  const instances = input.strategy === "scalability-focused" ? 2 : 1;
  return {
    dims: { instanceHours: HOURS_PER_MONTH * instances },
    assumptions: { endpointInstances: instances },
    confidence: "low",
    basis: `${instances} endpoint instance(s) × 730 h`,
  };
}

function aiUnitsRule(input: RuleInput, kind: string): RuleResult {
  const { ctx } = input;
  const docs = ctx.metric("monthlyDocuments") ?? ctx.metric("monthlyImages") ?? workItems(ctx) ?? 1000;
  const stated = ctx.metric("monthlyDocuments") ?? ctx.metric("monthlyImages") ?? workItems(ctx);
  const dims: Record<string, number> = {};
  if (kind === "document-ai") dims.pages = docs * 2;
  if (kind === "image-ai") dims.images = docs;
  if (kind === "text-ai") {
    dims.textUnits = docs * 10;
    dims.textRecords = docs;
  }
  if (kind === "speech-ai") dims.audioMinutes = ctx.metric("monthlyAudioMinutes") ?? docs * 5;
  return {
    dims,
    assumptions: { itemsPerMonth: docs },
    warnings: [
      ...(stated === undefined ? ["AI processing volume not stated (assumed 1,000 items/month)"] : []),
      ...(kind === "document-ai" ? ["2 pages per document assumed"] : []),
      ...(kind === "text-ai" ? ["1,000 characters per item assumed"] : []),
    ],
    confidence: stated !== undefined ? "medium" : "low",
    basis: `${docs} items/month`,
  };
}

function authRule(input: RuleInput): RuleResult {
  const { ctx } = input;
  if (ctx.mau === undefined) {
    const users = Math.max(10, input.requirements.expectedUsers.peakConcurrentUsers ?? 10);
    return {
      dims: { mau: users },
      assumptions: { monthlyActiveUsers: null, assumedUsers: users },
      warnings: ["Active user volume not stated — auth usage assumes internal users only"],
      confidence: "low",
      basis: "auth volume unknown",
    };
  }
  return {
    dims: { mau: ctx.mau },
    assumptions: { monthlyActiveUsers: ctx.mau },
    confidence: ctx.mauSource === "stated" ? "high" : "medium",
    basis: "monthly active users",
  };
}

function secretsRule(input: RuleInput): RuleResult {
  const secrets = Math.max(3, (input.requirements.integrations?.length ?? 0) + 2);
  return {
    dims: { monthlyUnits: secrets, requests: Math.max(10_000, (workItems(input.ctx) ?? 0) * 0.1 + input.ctx.httpRequestsPerMonth * 0.01) },
    assumptions: { secretsStored: secrets, note: "secrets cached in memory; ~1% of requests fetch" },
    confidence: "medium",
    basis: `${secrets} secrets (integrations + DB + app)`,
  };
}

function kmsRule(input: RuleInput): RuleResult {
  return {
    dims: { monthlyUnits: 1, requests: Math.max(20_000, input.ctx.httpRequestsPerMonth * 0.05) },
    assumptions: { customerManagedKeys: 1 },
    confidence: "medium",
    basis: "1 customer-managed key",
  };
}

function emailRule(input: RuleInput): RuleResult {
  const { ctx } = input;
  const emails = ctx.monthlyEmails ?? 500;
  return {
    dims: { emails, emailDataMb: emails * 0.05 },
    assumptions: { notificationEmailsPerMonth: Math.round(emails), emailsSource: ctx.monthlyEmailsSource, avgEmailSizeKb: 50 },
    warnings: ctx.monthlyEmailsSource === "stated" ? [] : ["Email volume not stated (≈2 per active user or 1 per work item)"],
    confidence: ctx.monthlyEmailsSource === "stated" ? "high" : "low",
    basis: `${Math.round(emails)} emails (${ctx.monthlyEmailsSource})`,
  };
}

function pushRule(): RuleResult {
  return { dims: { monthlyUnits: 1 }, assumptions: { namespaces: 1 }, confidence: "medium", basis: "1 namespace" };
}

function observabilityRule(input: RuleInput): RuleResult {
  const { ctx } = input;
  const items = workItems(ctx) ?? 0;
  const logsGb = Math.max(1, (ctx.httpRequestsPerMonth * 2 + items * 20) / 1_000_000);
  return {
    dims: { logsGb, logStorageGb: logsGb, metrics: 10, alarms: 10, traces: ctx.httpRequestsPerMonth * 0.05 },
    assumptions: { logIngestGb: Number(logsGb.toFixed(2)), customMetrics: 10, alarms: 10 },
    warnings: ["Log volume assumed ~2 KB per request and ~20 KB per work item"],
    confidence: "low",
    basis: "log volume derived from request and work-item counts",
  };
}

function tracingRule(input: RuleInput): RuleResult {
  const traces = Math.max(100_000, input.ctx.httpRequestsPerMonth * 0.05 + (workItems(input.ctx) ?? 0));
  return { dims: { traces }, assumptions: { sampledTraces: Math.round(traces), samplingRate: "5%" }, confidence: "low", basis: "5% request sampling" };
}

function iotRule(input: RuleInput): RuleResult {
  const devices = input.ctx.metric("connectedDevices") ?? 100;
  const perDay = input.ctx.metric("messagesPerDevicePerDay") ?? 1440;
  const messages = devices * perDay * 30;
  return {
    dims: {
      messages,
      connectionMinutes: devices * 60 * HOURS_PER_MONTH,
      events: messages,
      monthlyUnits: Math.max(1, Math.ceil((devices * perDay) / 400_000)),
    },
    assumptions: { devices, messagesPerDevicePerDay: perDay },
    warnings: input.ctx.metric("connectedDevices") === undefined ? ["Device count not stated (assumed 100 devices × 1 msg/min)"] : [],
    confidence: input.ctx.metric("connectedDevices") !== undefined ? "medium" : "low",
    basis: `${devices} devices × ${perDay} msgs/day`,
  };
}

function registryRule(input: RuleInput): RuleResult {
  return simpleStorageRule(input, 5, "Image storage");
}

// ---------- data-pipeline rules (brief states a recurring data volume) ----------

const TIER_DIMS = ["coolStorageGb", "coldStorageGb", "coolTransitionRequests", "coldTransitionRequests", "coolRetrievalGb", "coldRetrievalGb"];

function foldUnpricedTiers(pricing: PricingService, dims: Record<string, number>): Record<string, number> {
  const priced = new Set(pricing.meters.map((m) => m.dimension));
  if (priced.has("coolStorageGb")) return dims;
  const out = { ...dims };
  out.storageGb = (out.storageGb ?? 0) + (out.coolStorageGb ?? 0) + (out.coldStorageGb ?? 0);
  for (const k of TIER_DIMS) delete out[k];
  return out;
}

function gb(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)} TB` : `${Math.round(n)} GB`;
}

function dataObjectStorageRule(input: RuleInput): RuleResult | undefined {
  const data = input.ctx.data!;
  const kinds = allocateDatasets(input.variant, data.datasets).get(input.component.id);
  if (!kinds) return undefined;
  if (kinds.length === 0) {
    return {
      dims: { storageGb: 5, writeRequests: 1000, readRequests: 10_000 },
      assumptions: { role: "no pipeline dataset assigned (scripts, artifacts, query results)", storedGb: 5 },
      warnings: ["No pipeline dataset is assigned to this bucket — priced as 5 GB of artifacts; merge it if it duplicates another store."],
      confidence: "low",
      basis: "5 GB artifacts",
    };
  }
  const archive = hasArchiveComponent(input.variant);
  const scenario = (pick: "low" | "mid" | "high", age?: number) =>
    objectStoreUsage(data, kinds, archive, pick, RETRIEVAL[pick], age);
  const mid = scenario("mid");
  const cost = (dims: Record<string, number>) =>
    calculateMonthlyCost(input.pricing, { dimensions: foldUnpricedTiers(input.pricing, dims) }).monthlyExpectedUsd ?? 0;
  const allHot: Record<string, number> = {
    storageGb: mid.dims.storageGb! + mid.dims.coolStorageGb! + mid.dims.coldStorageGb!,
    writeRequests: mid.dims.writeRequests!,
    readRequests: mid.dims.readRequests!,
  };
  const m1 = scenario("mid", 30);
  const m12 = scenario("mid", 365);
  const steady = steadyStateMonth(data);
  const ds = data.datasets.filter((d) => kinds.includes(d.kind));
  const assumed = ds.some((d) => d.sizeBasis === "assumed" || d.retentionBasis === "assumed");
  return {
    dims: foldUnpricedTiers(input.pricing, mid.dims),
    lowDims: foldUnpricedTiers(input.pricing, scenario("low").dims),
    highDims: foldUnpricedTiers(input.pricing, scenario("high").dims),
    assumptions: {
      datasets: describeDatasets({ ...data, datasets: ds }).join("; "),
      lifecycle: `hot 0–${LIFECYCLE.hotDays} d → cool ${LIFECYCLE.hotDays}–${LIFECYCLE.coolUntilDays} d → cold ${LIFECYCLE.coolUntilDays} d+${archive ? " (raw/failed cold data billed on the archive store)" : ""}`,
      hotGb: Math.round(mid.dims.storageGb!),
      coolGb: Math.round(mid.dims.coolStorageGb!),
      coldGb: Math.round(mid.dims.coldStorageGb!),
      steadyStateMonth: steady,
      month1StoredGb: Math.round(m1.storedGb),
      month12StoredGb: Math.round(m12.storedGb),
      steadyStateStoredGb: Math.round(mid.storedGb),
      month1Usd: Math.round(cost(m1.dims)),
      month12Usd: Math.round(cost(m12.dims)),
      steadyStateUsd: Math.round(cost(mid.dims)),
      withoutLifecycleUsd: Math.round(cost(allHot)),
      avgObjectMb: data.avgObjectAssumed ? `${data.avgObjectMb} (assumed)` : data.avgObjectMb,
      retrieval: "2% of cool and 0.5% of cold data read back per month for reprocessing/investigation (range 0–10% / 0–5%), assumed",
      compression: data.compressionRatio ? `${data.compressionRatio}× (stated)` : "none applied (not stated)",
    },
    warnings: [
      ...(data.avgObjectAssumed ? [`Object size not stated — ${data.avgObjectMb} MB objects assumed for request and transition charges`] : []),
      "Cool/cold tiers have 30/90-day minimum storage durations; early deletes or frequent reprocessing of old data raise retrieval charges.",
      ...data.notes,
    ],
    confidence: assumed ? "medium" : "high",
    basis: `${kinds.join(" + ")} data at steady state (month ${steady}): ${gb(mid.storedGb)} across lifecycle tiers (month 1: ${gb(m1.storedGb)}, month 12: ${gb(m12.storedGb)})`,
  };
}

function dataArchiveRule(input: RuleInput): RuleResult | undefined {
  const data = input.ctx.data!;
  const first = input.variant.components.find((c) => findPricing(input.variant.provider, c.serviceId)?.usageKind === "archive-storage");
  if (!first || first.id !== input.component.id) return undefined;
  const mid = archiveUsage(data, "mid");
  return {
    dims: { storageGb: mid, monthlyUnits: 1 },
    lowDims: { storageGb: archiveUsage(data, "low"), monthlyUnits: 1 },
    highDims: { storageGb: archiveUsage(data, "high"), monthlyUnits: 1 },
    assumptions: { archivedGb: Math.round(mid), role: `raw/failed data older than ${LIFECYCLE.coolUntilDays} days` },
    warnings: ["Archive retrieval takes hours and is billed per GB; reprocessing old raw data from archive is slow and costly."],
    confidence: "medium",
    basis: `${gb(mid)} of raw/failed data older than ${LIFECYCLE.coolUntilDays} days`,
  };
}

function skuVcpu(input: RuleInput): number | undefined {
  const name = cfgString(input.config, ["sku", "vmSize", "instanceType", "size"]) ?? input.pricing.skuByStrategy?.[input.strategy];
  const m = name ? /D(\d+)/i.exec(name) : null;
  return m ? Number(m[1]) : undefined;
}

function dataEngineRule(input: RuleInput): RuleResult | undefined {
  const data = input.ctx.data!;
  const kind = input.pricing.usageKind;
  if ((kind === "containers" || kind === "functions") && input.role !== "worker" && input.role !== "scheduled") return undefined;
  const usage = engineUsage(input.variant, input.component, kind, data, skuVcpu(input));
  if (!usage) return undefined;
  const cap = data.capacity!;
  return {
    dims: usage.dims,
    lowDims: usage.lowDims,
    highDims: usage.highDims,
    assumptions: { ...usage.assumptions, dataPerRunGb: Math.round(cap.dataPerRunGb), processingWindowHours: cap.windowHours ?? null, transformComplexity: `${cap.complexity} (${cap.complexitySource})` },
    warnings: [...usage.warnings, ...cap.assumptions.filter((a) => /assumed/.test(a))],
    confidence: cap.complexitySource === "stated" ? "medium" : "low",
    basis: usage.basis,
  };
}

function dataAnalyticsRule(input: RuleInput): RuleResult | undefined {
  const data = input.ctx.data!;
  if (!hasAnalyticsAudience(data)) return undefined;
  const kind = input.pricing.usageKind;
  const usage =
    kind === "query-scan" ? scanUsage(data) : kind === "warehouse" ? serverlessWarehouseUsage(data) : kind === "warehouse-provisioned" ? provisionedWarehouseUsage(data) : undefined;
  if (!usage) return undefined;
  return { ...usage, confidence: "low" };
}

function dataObservabilityRule(input: RuleInput): RuleResult | undefined {
  const data = input.ctx.data!;
  const base = observabilityRule(input);
  const perRun = Math.max(0.2, (data.capacity?.dataPerRunGb ?? data.dailyIngestGb) * 0.002);
  const pipelineLogs = perRun * data.runsPerMonth;
  const logs = (f: number) => (base.dims.logsGb ?? 0) + pipelineLogs * f;
  return {
    ...base,
    dims: { ...base.dims, logsGb: logs(1), logStorageGb: logs(1) },
    lowDims: { ...base.dims, logsGb: logs(0.5), logStorageGb: logs(0.5) },
    highDims: { ...base.dims, logsGb: logs(3), logStorageGb: logs(3) },
    assumptions: { ...base.assumptions, pipelineLogGbPerRun: Number(perRun.toFixed(2)), pipelineRunsPerMonth: data.runsPerMonth },
    warnings: ["Pipeline logs assumed ≈0.2% of data processed per run (minimum 0.2 GB); verbose Spark/driver logs can be 3× higher."],
    basis: `${pipelineLogs.toFixed(1)} GB pipeline logs + request logs`,
  };
}

function dataNatRule(input: RuleInput): RuleResult | undefined {
  const data = input.ctx.data!;
  if (!data.externalApis) return undefined;
  const base = natRule(input);
  const monthly = data.dailyIngestGb * 30;
  return {
    ...base,
    dims: { ...base.dims, processedGb: monthly },
    lowDims: { ...base.dims, processedGb: monthly * 0.25 },
    highDims: { ...base.dims, processedGb: monthly },
    assumptions: { ...base.assumptions, processedGb: Math.round(monthly), note: "all partner-API/file-drop downloads traverse the NAT gateway (low: 75% arrives via direct upload)" },
    warnings: ["NAT data processing on the full ingest volume is a major cost driver; prefer partner push to object storage or VPC endpoints where possible."],
    confidence: "low",
    basis: `${gb(monthly)} ingest through NAT`,
  };
}

function dataQueueRule(input: RuleInput): RuleResult | undefined {
  const data = input.ctx.data!;
  const objects = ((data.dailyIngestGb * 1000) / data.avgObjectMb) * 30;
  return {
    dims: { requests: objects * 3, monthlyUnits: 1, storageGb: 1 },
    assumptions: { messagesPerMonth: Math.round(objects), derivation: `1 message per ${data.avgObjectMb} MB object${data.avgObjectAssumed ? " (assumed size)" : ""} × send/receive/delete` },
    warnings: data.avgObjectAssumed ? ["File count not stated — queue volume derived from assumed object size"] : [],
    confidence: data.avgObjectAssumed ? "low" : "medium",
    basis: `${Math.round(objects).toLocaleString("en-US")} file events/month`,
  };
}

function dataRule(input: RuleInput): RuleResult | undefined {
  if (!input.ctx.data) return undefined;
  switch (input.pricing.usageKind) {
    case "object-storage":
      return dataObjectStorageRule(input);
    case "archive-storage":
      return dataArchiveRule(input);
    case "etl":
    case "spark":
    case "batch-containers":
    case "batch-vm":
    case "containers":
    case "functions":
      return dataEngineRule(input);
    case "query-scan":
    case "warehouse":
    case "warehouse-provisioned":
      return dataAnalyticsRule(input);
    case "observability":
      return dataObservabilityRule(input);
    case "nat":
      return dataNatRule(input);
    case "queue":
      return dataQueueRule(input);
    default:
      return undefined;
  }
}

function provisionedWarehouseFallbackRule(input: RuleInput): RuleResult {
  const hours = 10 * 22;
  return {
    dims: { instanceHours: hours, storageGb: Math.max(100, input.ctx.storedDataGb * 0.2) },
    assumptions: { resumedHoursPerMonth: hours, pauseSchedule: "business hours only (assumed)" },
    warnings: ["Query workload not stated — pool assumed resumed 10 h × 22 working days"],
    confidence: "low",
    basis: `${hours} resumed hours`,
  };
}

const RULES: Record<string, (input: RuleInput) => RuleResult> = {
  functions: functionsRule,
  containers: containersRule,
  instance: instanceRule,
  kubernetes: kubernetesRule,
  "batch-containers": (i) => batchRule(i, false),
  "batch-vm": (i) => batchRule(i, true),
  "web-hosting": webHostingRule,
  "api-gateway": apiGatewayRule,
  realtime: realtimeRule,
  graphql: (i) => {
    const r = realtimeRule(i);
    return { ...r, dims: { ...r.dims, requests: i.ctx.httpRequestsPerMonth }, basis: "operations = inbound requests" };
  },
  cdn: cdnRule,
  "load-balancer": loadBalancerRule,
  dns: dnsRule,
  waf: wafRule,
  nat: natRule,
  queue: queueRule,
  pubsub: pubsubRule,
  events: eventsRule,
  scheduler: schedulerRule,
  workflow: workflowRule,
  stream: streamRule,
  "stream-delivery": streamRule,
  "stream-processing": streamRule,
  kafka: kafkaRule,
  "database-instance": databaseInstanceRule,
  "serverless-sql": serverlessSqlRule,
  "nosql-requests": nosqlRule,
  "cache-instance": cacheRule,
  "search-instance": searchRule,
  warehouse: warehouseRule,
  "warehouse-provisioned": provisionedWarehouseFallbackRule,
  "object-storage": objectStorageRule,
  "archive-storage": (i) => simpleStorageRule(i, Math.max(100, i.ctx.storedDataGb * 2), "Archive"),
  "file-storage": (i) => simpleStorageRule(i, 50, "File share"),
  registry: registryRule,
  etl: (i) => capacityJobRule(i, i.variant.provider === "aws" ? 2 : 4, i.variant.provider === "aws" ? "DPU" : "DIU"),
  spark: sparkRule,
  "query-scan": queryScanRule,
  llm: llmRule,
  "ml-endpoint": mlEndpointRule,
  "document-ai": (i) => aiUnitsRule(i, "document-ai"),
  "image-ai": (i) => aiUnitsRule(i, "image-ai"),
  "text-ai": (i) => aiUnitsRule(i, "text-ai"),
  "speech-ai": (i) => aiUnitsRule(i, "speech-ai"),
  auth: authRule,
  secrets: secretsRule,
  kms: kmsRule,
  email: emailRule,
  push: pushRule,
  observability: observabilityRule,
  tracing: tracingRule,
  iot: iotRule,
};

function resolveComponent(
  variant: ArchitectureVariant,
  componentOrServiceId: VariantComponent | string,
): VariantComponent {
  if (typeof componentOrServiceId !== "string") {
    return componentOrServiceId;
  }
  return (
    variant.components.find((c) => c.serviceId === componentOrServiceId) ?? {
      id: componentOrServiceId,
      logicalComponentId: componentOrServiceId,
      serviceId: componentOrServiceId,
      serviceName: componentOrServiceId,
      purpose: "",
      configuration: {},
      rationale: "",
      limitations: [],
    }
  );
}

export function deriveComponentUsage(
  variant: ArchitectureVariant,
  componentOrServiceId: VariantComponent | string,
  requirements: RequirementsModel,
): ComponentUsageDerivation {
  const ctx = buildWorkloadUsageContext(requirements);
  const component = resolveComponent(variant, componentOrServiceId);
  const pricing = findPricing(variant.provider, component.serviceId);
  const role = componentRole(component, ctx);
  const baseAssumptions: Record<string, number | string | null> = {
    workloadBasis: "catalogue heuristic",
  };
  if (ctx.throughput) {
    baseAssumptions[ctx.throughput.metricKey] = ctx.throughput.value;
    baseAssumptions.workloadBasis = `stated ${ctx.throughput.metricKey}`;
  }
  baseAssumptions.monthlyProcessingOperations = ctx.apiCallsPerMonth ?? null;

  if (!pricing) {
    return {
      usage: { dimensions: {} },
      usageAssumptions: baseAssumptions,
      warnings: [...ctx.unknowns, `No pricing entry for ${component.serviceId}`],
      confidence: "low",
      workloadBasis: "unpriced",
      usageKind: "unknown",
      role,
    };
  }

  const rule = RULES[pricing.usageKind];
  const input: RuleInput = {
    ctx,
    variant,
    component,
    pricing,
    role,
    strategy: variant.strategy,
    config: component.configuration ?? {},
    requirements,
  };
  const result: RuleResult =
    dataRule(input) ??
    (rule
      ? rule(input)
      : { dims: {}, confidence: "low", basis: `no usage rule for ${pricing.usageKind}`, warnings: [`No usage rule for ${pricing.usageKind}`] });

  const sku = result.sku ?? cfgString(input.config, ["sku", "instanceType", "instanceClass", "tier", "size", "nodeType", "plan"]);
  return {
    usage: { dimensions: result.dims, sku },
    usageLow: result.lowDims ? { dimensions: result.lowDims, sku } : undefined,
    usageHigh: result.highDims ? { dimensions: result.highDims, sku } : undefined,
    usageAssumptions: {
      ...baseAssumptions,
      ...(result.assumptions ?? {}),
      componentRole: role,
    },
    warnings: [...new Set([...ctx.unknowns, ...(result.warnings ?? [])])],
    confidence: result.confidence,
    workloadBasis: result.basis,
    usageKind: pricing.usageKind,
    role,
  };
}

export function usageForComponent(
  variant: ArchitectureVariant,
  componentOrServiceId: VariantComponent | string,
  requirements: RequirementsModel,
): MeterUsage {
  return deriveComponentUsage(variant, componentOrServiceId, requirements).usage;
}
