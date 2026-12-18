"use client";

import React, { useEffect, useMemo } from "react";
import type {
  KnowledgeGraphBundle,
  GraphEdge,
  GraphNode,
} from "@/packages/schema/graph";

interface ImpactGraphModalProps {
  bundle: KnowledgeGraphBundle;
  rootNodeId: string;
  onSelectTarget: (nodeId: string) => void;
  onClose: () => void;
}

interface DownstreamItem {
  node: GraphNode;
  edge: GraphEdge;
  weight: number;
  disciplineName: string;
  disciplineColor: string;
}

const CARD_W = 200;
const CARD_H = 72;
const GAP_X = 24;

export default function ImpactGraphModal({
  bundle,
  rootNodeId,
  onSelectTarget,
  onClose,
}: ImpactGraphModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const nodeMap = useMemo(
    () => new Map(bundle.nodes.map((n) => [n.id, n])),
    [bundle.nodes]
  );

  const discMap = useMemo(
    () => new Map(bundle.disciplines.map((d) => [d.id, d])),
    [bundle.disciplines]
  );

  const rootNode = nodeMap.get(rootNodeId);

  // Collect all outgoing downstream connections (prerequisite + related)
  const downstreamItems: DownstreamItem[] = useMemo(() => {
    const items: DownstreamItem[] = [];
    for (const edge of bundle.edges) {
      if (edge.source !== rootNodeId) continue;
      const target = nodeMap.get(edge.target);
      if (!target) continue;
      const disc = discMap.get(target.disciplineId);
      const defaultWeight = edge.relation === "prerequisite" ? 0.85 : 0.45;
      items.push({
        node: target,
        edge,
        weight: edge.weight ?? defaultWeight,
        disciplineName: disc?.name ?? target.disciplineId,
        disciplineColor: disc?.color ?? "#5A8FF3",
      });
    }
    // Group visually by discipline, then sort by weight descending
    items.sort((a, b) => {
      const d = a.node.disciplineId.localeCompare(b.node.disciplineId);
      return d !== 0 ? d : b.weight - a.weight;
    });
    return items;
  }, [bundle.edges, rootNodeId, nodeMap, discMap]);

  if (!rootNode) return null;

  const rootDisc = discMap.get(rootNode.disciplineId);
  const count = Math.max(downstreamItems.length, 1);
  const canvasW = Math.max(count * CARD_W + (count - 1) * GAP_X + 80, 640);
  const canvasH = 400;

  const rootX = canvasW / 2 - CARD_W / 2;
  const rootY = canvasH - CARD_H - 28;
  const topY = 44;

  const rowW =
    downstreamItems.length * CARD_W +
    Math.max(0, downstreamItems.length - 1) * GAP_X;
  const startX = (canvasW - rowW) / 2;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Downstream impact of ${rootNode.title}`}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border shadow-2xl"
        style={{
          backgroundColor: "var(--bg-canvas)",
          borderColor: "var(--border-subtle)",
          color: "var(--ink-primary)",
        }}
      >
        {/* Modal Header */}
        <div
          className="flex items-center justify-between gap-4 border-b px-6 py-4"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div>
            <h2 className="font-textbook text-lg font-semibold">
              Downstream Impact: {rootNode.title}
            </h2>
            <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
              Click any upper topic to focus it in the main graph · Solid = Prerequisite · Dashed = Related
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border px-3 py-1.5 text-xs font-medium transition hover:opacity-80"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            ✕ Close
          </button>
        </div>

        {/* Scrollable 2D Upward Impact Canvas */}
        <div className="flex-1 overflow-auto p-6">
          {downstreamItems.length === 0 ? (
            <div
              className="py-16 text-center text-sm"
              style={{ color: "var(--ink-muted)" }}
            >
              No outgoing downstream topics depend on this node yet.
            </div>
          ) : (
            <div
              className="relative mx-auto"
              style={{ width: canvasW, height: canvasH }}
            >
              {/* Upward Directional Arrows */}
              <svg
                width={canvasW}
                height={canvasH}
                className="pointer-events-none absolute inset-0"
              >
                <defs>
                  {downstreamItems.map((item, idx) => (
                    <marker
                      key={`arrow-${idx}`}
                      id={`impact-arrow-${idx}`}
                      markerWidth="8"
                      markerHeight="8"
                      refX="6"
                      refY="4"
                      orient="auto"
                    >
                      <path
                        d="M 0 0 L 8 4 L 0 8 z"
                        fill={item.disciplineColor}
                      />
                    </marker>
                  ))}
                </defs>

                {downstreamItems.map((item, idx) => {
                  const tx = startX + idx * (CARD_W + GAP_X) + CARD_W / 2;
                  const ty = topY + CARD_H + 6;
                  const sx = canvasW / 2;
                  const sy = rootY;
                  const midY = (sy + ty) / 2;

                  // Thickness reflects edge weight (0.1 - 1.0)
                  const strokeWidth = 1.2 + item.weight * 2.6;
                  const isRelated = item.edge.relation === "related";

                  return (
                    <path
                      key={`${item.node.id}-${idx}`}
                      d={`M ${sx} ${sy} C ${sx} ${midY}, ${tx} ${midY}, ${tx} ${ty}`}
                      fill="none"
                      stroke={item.disciplineColor}
                      strokeWidth={strokeWidth}
                      strokeOpacity={isRelated ? 0.65 : 0.9}
                      strokeDasharray={isRelated ? "6 4" : undefined}
                      markerEnd={`url(#impact-arrow-${idx})`}
                    />
                  );
                })}
              </svg>

              {/* Upper Destination Nodes */}
              {downstreamItems.map((item, idx) => {
                const x = startX + idx * (CARD_W + GAP_X);
                return (
                  <button
                    key={item.node.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onSelectTarget(item.node.id);
                    }}
                    className="absolute flex flex-col justify-between rounded-xl border px-3 py-2 text-left shadow-sm transition hover:scale-[1.02]"
                    style={{
                      left: x,
                      top: topY,
                      width: CARD_W,
                      height: CARD_H,
                      backgroundColor: "var(--surface)",
                      borderColor: item.disciplineColor,
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.disciplineColor }}
                      />
                      <span className="truncate text-xs font-semibold">
                        {item.node.title}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[10px]">
                      <span
                        className="rounded px-1.5 py-0.5 font-medium text-white"
                        style={{ backgroundColor: item.disciplineColor }}
                      >
                        {item.disciplineName}
                      </span>
                      <span style={{ color: "var(--ink-muted)" }}>
                        {item.edge.relation === "prerequisite"
                          ? "Prerequisite"
                          : "Related"}
                      </span>
                    </div>
                  </button>
                );
              })}

              {/* Bottom Center Foundational Anchor Node */}
              <div
                className="absolute flex flex-col justify-between rounded-xl border-2 px-3.5 py-2.5 shadow-md"
                style={{
                  left: rootX,
                  top: rootY,
                  width: CARD_W,
                  height: CARD_H,
                  backgroundColor: "var(--surface)",
                  borderColor: rootDisc?.color ?? "#5A8FF3",
                }}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: rootDisc?.color ?? "#5A8FF3" }}
                  />
                  <span className="truncate text-xs font-bold">
                    {rootNode.title}
                  </span>
                </div>
                <div
                  className="text-[11px]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Foundational Anchor · {rootDisc?.name}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
