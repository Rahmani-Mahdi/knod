"use client";

import React, { useEffect, useMemo, useRef } from "react";
import type { KnowledgeGraphBundle, GraphNode } from "@/packages/schema/graph";

interface SkillTree2DProps {
  bundle: KnowledgeGraphBundle;
  direction: "upward" | "downward";
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
}

interface PositionedNode {
  node: GraphNode;
  layer: number;
  x: number;
  y: number;
  color: string;
}

const NODE_W = 200;
const NODE_H = 68;
const GAP_X = 28;
const GAP_Y = 76;
const PAD_X = 48;
const PAD_Y = 48;

export default function SkillTree2D({
  bundle,
  direction,
  selectedNodeId,
  onSelectNode,
}: SkillTree2DProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  const disciplineMap = useMemo(
    () => new Map(bundle.disciplines.map((d) => [d.id, d])),
    [bundle.disciplines]
  );

  // Compute prerequisite depth (layer 0 = foundational, higher = more advanced)
  const layout = useMemo(() => {
    const prereqMap = new Map<string, string[]>();
    for (const n of bundle.nodes) prereqMap.set(n.id, []);
    for (const e of bundle.edges) {
      if (e.relation === "prerequisite") {
        prereqMap.get(e.target)?.push(e.source);
      }
    }

    const depthCache = new Map<string, number>();
    const visiting = new Set<string>();

    const getDepth = (id: string): number => {
      if (depthCache.has(id)) return depthCache.get(id)!;
      if (visiting.has(id)) return 0; // cycle guard
      visiting.add(id);
      const prereqs = prereqMap.get(id) ?? [];
      const depth =
        prereqs.length === 0
          ? 0
          : Math.max(...prereqs.map((p) => getDepth(p))) + 1;
      visiting.delete(id);
      depthCache.set(id, depth);
      return depth;
    };

    const layers = new Map<number, GraphNode[]>();
    let maxLayer = 0;

    for (const node of bundle.nodes) {
      const layer = getDepth(node.id);
      maxLayer = Math.max(maxLayer, layer);
      if (!layers.has(layer)) layers.set(layer, []);
      layers.get(layer)!.push(node);
    }

    // Sort nodes inside each layer by discipline for clean visual grouping
    for (const list of layers.values()) {
      list.sort((a, b) => a.disciplineId.localeCompare(b.disciplineId));
    }

    const maxRowCount = Math.max(
      ...Array.from(layers.values()).map((l) => l.length),
      1
    );
    const totalWidth =
      maxRowCount * NODE_W + (maxRowCount - 1) * GAP_X + PAD_X * 2;
    const totalHeight =
      (maxLayer + 1) * NODE_H + maxLayer * GAP_Y + PAD_Y * 2;

    const positioned: PositionedNode[] = [];
    const posMap = new Map<string, PositionedNode>();

    for (let layer = 0; layer <= maxLayer; layer++) {
      const rowNodes = layers.get(layer) ?? [];
      const rowWidth =
        rowNodes.length * NODE_W + Math.max(0, rowNodes.length - 1) * GAP_X;
      const startX = (totalWidth - rowWidth) / 2;

      // Upward: layer 0 (foundations) at the bottom, advancing upward
      // Downward: layer 0 at the top, branching downward
      const visualRow = direction === "upward" ? maxLayer - layer : layer;
      const y = PAD_Y + visualRow * (NODE_H + GAP_Y);

      rowNodes.forEach((node, idx) => {
        const x = startX + idx * (NODE_W + GAP_X);
        const item: PositionedNode = {
          node,
          layer,
          x,
          y,
          color: disciplineMap.get(node.disciplineId)?.color ?? "#5A8FF3",
        };
        positioned.push(item);
        posMap.set(node.id, item);
      });
    }

    return { positioned, posMap, totalWidth, totalHeight };
  }, [bundle, disciplineMap, direction]);

  // Highlight direct neighbors of the selected node
  const neighborIds = useMemo(() => {
    const set = new Set<string>();
    if (!selectedNodeId) return set;
    set.add(selectedNodeId);
    for (const e of bundle.edges) {
      if (e.source === selectedNodeId) set.add(e.target);
      if (e.target === selectedNodeId) set.add(e.source);
    }
    return set;
  }, [bundle.edges, selectedNodeId]);

  // Smoothly scroll the selected node into view
  useEffect(() => {
    if (!selectedNodeId || !scrollRef.current) return;
    const pos = layout.posMap.get(selectedNodeId);
    if (!pos) return;
    const container = scrollRef.current;
    container.scrollTo({
      left: Math.max(0, pos.x - container.clientWidth / 2 + NODE_W / 2),
      top: Math.max(0, pos.y - container.clientHeight / 2 + NODE_H / 2),
      behavior: "smooth",
    });
  }, [selectedNodeId, layout.posMap]);

  return (
    <div
      ref={scrollRef}
      className="h-screen w-screen overflow-auto pt-24 pb-16"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <div className="px-6 pb-2 text-center text-xs" style={{ color: "var(--ink-muted)" }}>
        {direction === "upward"
          ? "Upward Skill Tree: Foundations at the bottom → Advanced topics at the top"
          : "Downward Hierarchy: Foundations at the top → Advanced topics branching downward"}
      </div>

      <div
        className="relative mx-auto"
        style={{
          width: layout.totalWidth,
          height: layout.totalHeight,
        }}
      >
        {/* SVG Edges Layer */}
        <svg
          width={layout.totalWidth}
          height={layout.totalHeight}
          className="pointer-events-none absolute inset-0"
        >
          {bundle.edges.map((edge, idx) => {
            const s = layout.posMap.get(edge.source);
            const t = layout.posMap.get(edge.target);
            if (!s || !t) return null;

            const isActive =
              selectedNodeId &&
              (edge.source === selectedNodeId || edge.target === selectedNodeId);

            const sx = s.x + NODE_W / 2;
            const sy = direction === "upward" ? s.y : s.y + NODE_H;
            const tx = t.x + NODE_W / 2;
            const ty = direction === "upward" ? t.y + NODE_H : t.y;
            const midY = (sy + ty) / 2;

            return (
              <path
                key={`${edge.source}-${edge.target}-${idx}`}
                d={`M ${sx} ${sy} C ${sx} ${midY}, ${tx} ${midY}, ${tx} ${ty}`}
                fill="none"
                stroke={isActive ? s.color : "var(--ink-muted)"}
                strokeOpacity={isActive ? 0.9 : 0.22}
                strokeWidth={isActive ? 2.4 : 1.2}
                strokeDasharray={edge.relation === "related" ? "5 4" : undefined}
              />
            );
          })}
        </svg>

        {/* Positioned Topic Nodes */}
        {layout.positioned.map(({ node, x, y, color }) => {
          const isSelected = selectedNodeId === node.id;
          const isDimmed =
            selectedNodeId !== null && !neighborIds.has(node.id);

          return (
            <button
              key={node.id}
              type="button"
              onClick={() => onSelectNode(node.id)}
              className="absolute flex flex-col justify-between rounded-xl border px-3 py-2 text-left shadow-sm transition"
              style={{
                left: x,
                top: y,
                width: NODE_W,
                height: NODE_H,
                backgroundColor: "var(--surface)",
                borderColor: isSelected ? color : "var(--border-subtle)",
                borderWidth: isSelected ? 2 : 1,
                opacity: isDimmed ? 0.38 : 1,
              }}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <span className="truncate text-xs font-semibold">
                  {node.title}
                </span>
              </div>
              <div
                className="flex items-center justify-between text-[11px]"
                style={{ color: "var(--ink-muted)" }}
              >
                <span className="capitalize">{node.difficulty}</span>
                <span>{disciplineMap.get(node.disciplineId)?.name}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
