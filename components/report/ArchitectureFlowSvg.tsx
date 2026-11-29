"use client";

import { useId, useMemo } from "react";

import type { FlowDiagramModel } from "@/lib/build-variant-flow-diagram";

const NODE_W = 136;
const NODE_H = 54;
const GAP_X = 28;
const GAP_Y = 36;
const PAD = 20;

type Props = {
  model: FlowDiagramModel;
  className?: string;
};

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function ArchitectureFlowSvg({ model, className }: Props) {
  const arrowId = `flow-arrow-${useId().replace(/:/g, "")}`;
  const layout = useMemo(() => {
    const sorted = [...model.nodes].sort(
      (a, b) => a.tier - b.tier || a.label.localeCompare(b.label),
    );
    const cols = Math.min(5, Math.max(2, Math.ceil(Math.sqrt(sorted.length))));
    const positions = new Map<string, { x: number; y: number; col: number; row: number }>();

    sorted.forEach((node, index) => {
      const col = index % cols;
      const row = Math.floor(index / cols);
      positions.set(node.id, {
        x: PAD + col * (NODE_W + GAP_X),
        y: PAD + row * (NODE_H + GAP_Y),
        col,
        row,
      });
    });

    const maxCol = Math.max(0, ...[...positions.values()].map((p) => p.col));
    const maxRow = Math.max(0, ...[...positions.values()].map((p) => p.row));
    const width = PAD * 2 + (maxCol + 1) * NODE_W + maxCol * GAP_X;
    const height = PAD * 2 + (maxRow + 1) * NODE_H + maxRow * GAP_Y;

    return { positions, width, height, sorted };
  }, [model.nodes]);

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/80">
      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className={className ?? "min-h-[140px] w-full"}
        style={{ minWidth: Math.min(layout.width, 720) }}
        role="img"
        aria-label="Architecture data flow diagram"
      >
        <defs>
          <marker
            id={arrowId}
            markerWidth="8"
            markerHeight="8"
            refX="6"
            refY="3"
            orient="auto"
          >
            <path d="M0,0 L0,6 L8,3 z" fill="#38bdf8" />
          </marker>
        </defs>
        {model.edges.map((edge, index) => {
          const from = layout.positions.get(edge.from);
          const to = layout.positions.get(edge.to);
          if (!from || !to) {
            return null;
          }
          const x1 = from.x + NODE_W;
          const y1 = from.y + NODE_H / 2;
          const x2 = to.x;
          const y2 = to.y + NODE_H / 2;
          const labelY = Math.min(y1, y2) - 6 - (index % 4) * 10;
          return (
            <g key={`${edge.from}-${edge.to}-${index}`}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke="#0ea5e9"
                strokeWidth={1.5}
                markerEnd={`url(#${arrowId})`}
                opacity={0.85}
              />
              {edge.label ? (
                <text
                  x={(x1 + x2) / 2}
                  y={labelY}
                  fill="#94a3b8"
                  fontSize={9}
                  textAnchor="middle"
                >
                  {truncate(edge.label, 36)}
                </text>
              ) : null}
            </g>
          );
        })}
        {layout.sorted.map((node) => {
          const pos = layout.positions.get(node.id);
          if (!pos) {
            return null;
          }
          return (
            <g key={node.id} transform={`translate(${pos.x}, ${pos.y})`}>
              <rect
                width={NODE_W}
                height={NODE_H}
                rx={8}
                fill="#0f172a"
                stroke="#334155"
                strokeWidth={1}
              />
              <text
                x={10}
                y={22}
                fill="#e2e8f0"
                fontSize={11}
                fontWeight={600}
              >
                {truncate(node.label, 18)}
              </text>
              {node.subtitle ? (
                <text x={10} y={40} fill="#64748b" fontSize={9}>
                  {truncate(node.subtitle, 22)}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function MermaidSourceBlock({ source }: { source: string }) {
  return (
    <details className="mt-2 rounded border border-slate-800">
      <summary className="cursor-pointer px-3 py-2 text-xs text-slate-500">
        Mermaid source (export / docs)
      </summary>
      <pre className="overflow-x-auto border-t border-slate-800 p-3 text-[11px] text-slate-400">
        {source}
      </pre>
    </details>
  );
}

export function diagramAriaSummary(model: FlowDiagramModel): string {
  return `${model.nodes.length} services, ${model.edges.length} flows`;
}