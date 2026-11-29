import type { FinalArchitectureReport } from "@/src/types";

export function downloadReportJson(
  report: FinalArchitectureReport,
  sessionId: string,
): void {
  const blob = new Blob([JSON.stringify(report, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `cloudcut-report-${sessionId.slice(0, 8)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function downloadReportMarkdown(
  report: FinalArchitectureReport,
  sessionId: string,
): void {
  const lines: string[] = [
    `# CloudCut Architecture Report`,
    ``,
    `**Session:** ${sessionId}`,
    `**Generated:** ${report.generatedAt}`,
    ``,
    `## Summary`,
    report.projectSummary,
    ``,
    `## Recommendation`,
    `**Variant:** ${report.recommendedVariantId}`,
    ``,
    report.recommendationRationale,
    ``,
    `## Variants`,
  ];

  for (const variant of report.variants) {
    lines.push(
      `### ${variant.architecture.name} (${variant.architecture.provider})`,
      `- Strategy: ${variant.architecture.strategy}`,
      `- Summary: ${variant.architecture.summary}`,
      `- Indicative cost: $${variant.cost.totalMonthlyExpectedUsd ?? "N/A"}/mo`,
      `- Overall score: ${variant.scorecard.overall}/100`,
      `- Score rationale: ${variant.scorecard.explanation}`,
      ``,
      `#### Service mapping`,
    );
    for (const c of variant.architecture.components) {
      lines.push(
        `- **${c.logicalComponentId}** → ${c.serviceName} (${c.serviceId}): ${c.purpose}${c.alternativeConsidered ? ` _${c.alternativeConsidered}_` : ""}`,
      );
    }
    lines.push(``);
  }

  const quantities = report.requirements.workloadInterpretation?.quantities ?? [];
  if (quantities.length > 0) {
    lines.push(`## Workload quantities`, ...quantities.map((q) => `- ${q}`), ``);
  }
  const analysis = report.dataWorkloadAnalysis;
  if (analysis) {
    for (const [title, items] of [
      ["Storage model", analysis.storageModel],
      ["Processing capacity", analysis.processingCapacity],
      ["Analytics model", analysis.analyticsModel],
    ] as const) {
      if (items.length > 0) lines.push(`## ${title}`, ...items.map((i) => `- ${i}`), ``);
    }
  }
  for (const f of report.budgetFeasibility ?? []) {
    lines.push(
      `## Budget feasibility — ${f.variantId} (${f.status.replace("_", " ")})`,
      f.statement,
      ...f.drivers.map((d) => `- Driver: ${d.serviceName} $${d.usd} (${d.sharePct}%) — ${d.assumption}`),
      ...f.reductions.map((r) => `- Option: ${r.option}${r.estimatedSavingsUsd !== undefined ? ` (~$${r.estimatedSavingsUsd}/mo)` : ""} — ${r.tradeoff}`),
      ``,
    );
  }
  if (report.providerComparison) {
    lines.push(
      `## AWS vs Azure`,
      report.providerComparison.summary,
      ``,
      `| Dimension | AWS | Azure | Edge |`,
      `|---|---|---|---|`,
      ...report.providerComparison.rows.map((r) => `| ${r.dimension} | ${r.aws} | ${r.azure} | ${r.edge} |`),
      ``,
    );
  }

  lines.push(
    `## Disclaimer`,
    report.disclaimer,
  );

  const blob = new Blob([lines.join("\n")], { type: "text/markdown" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `cloudcut-report-${sessionId.slice(0, 8)}.md`;
  anchor.click();
  URL.revokeObjectURL(url);
}