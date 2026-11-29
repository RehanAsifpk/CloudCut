"use client";

import type { ReactNode } from "react";

import {
  AGENT_PIPELINE_MAIN_STAGES,
  DESIGNER_REWORK_STAGE,
  FEEDBACK_LOOP_COPY,
} from "@/lib/marketing/agent-pipeline-stages";

type Props = {
  /** When true, shows moving tokens along forward and feedback paths. */
  animated?: boolean;
  className?: string;
  /** Optional caption under the diagram. */
  caption?: string;
};

const W = 920;
const H = 178;
const NODE_W = 88;
const NODE_H = 52;
const ROW_Y = 28;
/** Shared drop lane for Review / Critic before the rework box. */
const RAIL_Y = ROW_Y + NODE_H + 14;
const LOOP_Y = RAIL_Y + 10;
const GAP = 14;

function nodeX(index: number): number {
  return 8 + index * (NODE_W + GAP);
}

export function ReviewOrchestrationFlow({
  animated = true,
  className = "",
  caption,
}: Props) {
  const mainNodes = AGENT_PIPELINE_MAIN_STAGES;
  const criticIndex = mainNodes.findIndex((s) => s.id === "critic");
  const reviewIndex = mainNodes.findIndex((s) => s.id === "reviews");
  const designIndex = mainNodes.findIndex((s) => s.id === "design");

  const loopX = nodeX(designIndex) - 4;
  const loopW = NODE_W + 16;

  const mainCenters = mainNodes.map((_, i) => ({
    x: nodeX(i) + NODE_W / 2,
    y: ROW_Y + NODE_H / 2,
  }));

  const mainPathD = mainCenters
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`)
    .join(" ");

  const design = mainCenters[designIndex]!;
  const critic = mainCenters[criticIndex]!;
  const cost = mainCenters[designIndex + 1]!;
  const review = mainCenters[reviewIndex]!;
  const loopCenter = { x: loopX + loopW / 2, y: LOOP_Y + NODE_H / 2 };
  const rowBottom = ROW_Y + NODE_H;

  /** Review / Critic → designer rework (under Cloud variants) → back to Cloud variants → re-cost → re-review. */
  const feedbackPathD = [
    `M ${critic.x} ${rowBottom}`,
    `L ${critic.x} ${RAIL_Y}`,
    `L ${design.x} ${RAIL_Y}`,
    `L ${design.x} ${LOOP_Y}`,
    `L ${design.x} ${LOOP_Y + NODE_H}`,
    `L ${design.x} ${rowBottom}`,
    `L ${cost.x} ${cost.y}`,
    `L ${review.x} ${review.y}`,
    `L ${critic.x} ${critic.y}`,
  ].join(" ");

  const reviewTapD = [
    `M ${review.x} ${rowBottom}`,
    `L ${review.x} ${RAIL_Y}`,
    `L ${design.x} ${RAIL_Y}`,
  ].join(" ");

  return (
    <div className={className}>
      <div className="mb-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-600 sm:text-xs">
        <LegendSwatch color="#0b3d6d" dashed={false} label="Forward pass" animated={animated} />
        <LegendSwatch color="#d97706" dashed label="Designer feedback loop" animated={animated} />
      </div>

      <div className={`overflow-x-auto pb-1 ${animated ? "review-flow-animated" : ""}`}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto min-w-[720px] w-full max-w-[920px]"
          role="img"
          aria-label="CloudCut orchestration flow with designer feedback loop"
        >
          <path d={mainPathD} fill="none" stroke="#e2e8f0" strokeWidth="3" strokeLinecap="round" />
          <path
            d={mainPathD}
            fill="none"
            stroke="#0b3d6d"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="8 6"
            style={animated ? { animation: "pipelineDash 1.1s linear infinite" } : undefined}
            opacity={0.9}
          >
            {animated ? (
              <animate
                attributeName="stroke-dashoffset"
                from="0"
                to="-28"
                dur="1.1s"
                repeatCount="indefinite"
              />
            ) : null}
          </path>

          <path
            d={reviewTapD}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="1.5"
            strokeDasharray="5 4"
            strokeLinecap="round"
            opacity={0.45}
          />

          <path
            d={feedbackPathD}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="2"
            strokeDasharray="7 5"
            strokeLinecap="round"
            opacity={0.35}
          />
          <path
            d={feedbackPathD}
            fill="none"
            stroke="#d97706"
            strokeWidth="2.5"
            strokeDasharray="7 5"
            strokeLinecap="round"
            style={
              animated
                ? { animation: "pipelineDash 1.4s linear infinite reverse" }
                : undefined
            }
            opacity={0.95}
          >
            {animated ? (
              <animate
                attributeName="stroke-dashoffset"
                from="0"
                to="-24"
                dur="1.4s"
                repeatCount="indefinite"
              />
            ) : null}
          </path>

          {animated ? (
            <>
              <circle r="7" fill="#0b3d6d" opacity={0.92}>
                <animateMotion
                  dur="4.5s"
                  repeatCount="indefinite"
                  path={mainPathD}
                  rotate="auto"
                />
              </circle>
              <circle r="6" fill="#ea580c" opacity={0.95}>
                <animateMotion
                  dur="6s"
                  repeatCount="indefinite"
                  path={feedbackPathD}
                  rotate="auto"
                />
              </circle>
            </>
          ) : null}

          {mainNodes.map((stage, i) => (
            <g key={stage.id}>
              <rect
                x={nodeX(i)}
                y={ROW_Y}
                width={NODE_W}
                height={NODE_H}
                rx="8"
                fill="#ffffff"
                stroke="#e2e8f0"
                strokeWidth={1}
              >
                {animated &&
                (stage.id === "critic" || stage.id === "reviews" || stage.id === "design") ? (
                  <animate
                    attributeName="stroke"
                    values={
                      stage.id === "design"
                        ? "#e2e8f0;#d97706;#e2e8f0"
                        : "#e2e8f0;#0b3d6d;#e2e8f0"
                    }
                    dur="2.6s"
                    begin={`${i * 0.2}s`}
                    repeatCount="indefinite"
                  />
                ) : null}
              </rect>
              <text
                x={nodeX(i) + NODE_W / 2}
                y={ROW_Y + 20}
                textAnchor="middle"
                fontSize="9"
                fontWeight="600"
                fill="#0b3d6d"
              >
                {stage.label}
              </text>
              <text
                x={nodeX(i) + NODE_W / 2}
                y={ROW_Y + 36}
                textAnchor="middle"
                fontSize="7.5"
                fill="#64748b"
              >
                {stage.agent.length > 22 ? `${stage.agent.slice(0, 20)}…` : stage.agent}
              </text>
            </g>
          ))}

          <g>
            <rect
              x={loopX}
              y={LOOP_Y}
              width={loopW}
              height={NODE_H}
              rx="8"
              fill="#fffbeb"
              stroke="#f59e0b"
              strokeWidth="1.5"
              strokeDasharray="5 4"
            >
              {animated ? (
                <animate
                  attributeName="stroke"
                  values="#f59e0b;#d97706;#f59e0b"
                  dur="2.2s"
                  repeatCount="indefinite"
                />
              ) : null}
            </rect>
            <text
              x={loopCenter.x}
              y={LOOP_Y + 18}
              textAnchor="middle"
              fontSize="9"
              fontWeight="600"
              fill="#92400e"
            >
              {DESIGNER_REWORK_STAGE.label}
            </text>
            <text
              x={loopCenter.x}
              y={LOOP_Y + 32}
              textAnchor="middle"
              fontSize="7"
              fill="#b45309"
            >
              `design_revision`
            </text>
            <text
              x={loopCenter.x}
              y={LOOP_Y + 44}
              textAnchor="middle"
              fontSize="7"
              fill="#b45309"
            >
              → Cloud variants
            </text>
          </g>
        </svg>
      </div>

      <p className="mt-2 text-center text-[11px] text-slate-500 sm:text-xs">
        {caption ?? FEEDBACK_LOOP_COPY}
      </p>
    </div>
  );
}

function LegendSwatch({
  color,
  dashed,
  label,
  animated,
}: {
  color: string;
  dashed?: boolean;
  label: string;
  animated: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <svg width="28" height="8" aria-hidden>
        <line
          x1="0"
          y1="4"
          x2="28"
          y2="4"
          stroke={color}
          strokeWidth="2"
          strokeDasharray={dashed ? "5 4" : undefined}
          style={
            animated
              ? {
                  animation: dashed
                    ? "pipelineDash 1.4s linear infinite reverse"
                    : "pipelineDash 1.1s linear infinite",
                }
              : undefined
          }
        />
      </svg>
      {label}
    </span>
  );
}

export function FlowCaption({ children }: { children: ReactNode }) {
  return <p className="mt-2 text-center text-xs text-slate-600">{children}</p>;
}