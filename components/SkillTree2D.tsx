"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { KnowledgeGraphBundle, GraphNode } from "@/packages/schema/graph";

interface SkillTree2DProps {
  bundle: KnowledgeGraphBundle;
  direction: "upward" | "downward";
  selectedNodeId: string | null;
  expandedTopics: Set<string>;
  onSelectNode: (nodeId: string) => void;
  onResetView: () => void;
}

interface PositionedNode {
  node: GraphNode;
  layer: number;
  x: number;
  y: number;
  color: string;
  hiddenChildrenCount: number;
}

const NODE_W = 210;
const NODE_H = 72;
const GAP_X = 32;
const GAP_Y = 82;
const PAD_X = 64;
const PAD_Y = 48;

export default function SkillTree2D({
  bundle,
  direction,
  selectedNodeId,
  expandedTopics,
  onSelectNode,
  onResetView,
}: SkillTree2DProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [showAll, setShowAll] = useState(false);

  // Mouse click-and-drag panning state
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, scrollLeft: 0, scrollTop: 0 });

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    // Only pan when dragging the background, not when clicking a button
    if ((e.target as HTMLElement).closest("button")) return;
    const el = scrollRef.current;
    if (!el) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging || !scrollRef.current) return;
    e.preventDefault();
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    scrollRef.current.scrollLeft = dragStartRef.current.scrollLeft - dx;
    scrollRef.current.scrollTop = dragStartRef.current.scrollTop - dy;
  };

  const handleMouseUp = () => setIsDragging(false);

  const disciplineMap = useMemo(
    () => new Map(bundle.disciplines.map((d) => [d.id, d])),
    [bundle.disciplines]
  );

  // Determine which nodes are currently visible (Beginner first, then progressively expanded)
  const visibleNodeIds = useMemo(() => {
    if (showAll) {
      return new Set(bundle.nodes.map((n) => n.id));
    }

    const visible = new Set<string>();
    for (const n of bundle.nodes) {
      if (n.difficulty === "beginner") visible.add(n.id);
      if (expandedTopics.has(n.id) || selectedNodeId === n.id) {
        visible.add(n.id);
      }
    }

    for (const edge of bundle.edges) {
      if (expandedTopics.has(edge.source)) {
        visible.add(edge.target);
      }
      if (selectedNodeId && edge.target === selectedNodeId) {
        visible.add(edge.source);
      }
    }

    return visible;
  }, [bundle, expandedTopics, selectedNodeId, showAll]);

  const layout = useMemo(() => {
    const visibleNodes = bundle.nodes.filter((n) => visibleNodeIds.has(n.id));
    const prereqMap = new Map<string, string[]>();
    const childrenMap = new Map<string, string[]>();

    for (const n of bundle.nodes) {
      prereqMap.set(n.id, []);
      childrenMap.set(n.id, []);
    }
    for (const e of bundle.edges) {
      if (e.relation === "prerequisite") {
        prereqMap.get(e.target)?.push(e.source);
        childrenMap.get(e.source)?.push(e.target);
      }
    }

    const depthCache = new Map<string, number>();
    const visiting = new Set<string>();

    const getDepth = (id: string): number => {
      if (depthCache.has(id)) return depthCache.get(id)!;
      if (visiting.has(id)) return 0;
      visiting.add(id);
      const prereqs = (prereqMap.get(id) ?? []).filter((p) =>
        visibleNodeIds.has(p)
      );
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

    for (const node of visibleNodes) {
      const layer = getDepth(node.id);
      maxLayer = Math.max(maxLayer, layer);
      if (!layers.has(layer)) layers.set(layer, []);
      layers.get(layer)!.push(node);
    }

    for (const list of layers.values()) {
      list.sort((a, b) => a.disciplineId.localeCompare(b.disciplineId));
    }

    const maxRowCount = Math.max(
      ...Array.from(layers.values()).map((l) => l.length),
      1
    );
    const totalWidth = Math.max(
      maxRowCount * NODE_W + (maxRowCount - 1) * GAP_X + PAD_X * 2,
      720
    );
    const totalHeight =
      (maxLayer + 1) * NODE_H + maxLayer * GAP_Y + PAD_Y * 2;

    const positioned: PositionedNode[] = [];
    const posMap = new Map<string, PositionedNode>();

    for (let layer = 0; layer <= maxLayer; layer++) {
      const rowNodes = layers.get(layer) ?? [];
      const rowWidth =
        rowNodes.length * NODE_W + Math.max(0, rowNodes.length - 1) * GAP_X;
      const startX = (totalWidth - rowWidth) / 2;

      const visualRow = direction === "upward" ? maxLayer - layer : layer;
      const y = PAD_Y + visualRow * (NODE_H + GAP_Y);

      rowNodes.forEach((node, idx) => {
        const x = startX + idx * (NODE_W + GAP_X);
        const hiddenChildrenCount = (childrenMap.get(node.id) ?? []).filter(
          (cid) => !visibleNodeIds.has(cid)
        ).length;

        const item: PositionedNode = {
          node,
          layer,
          x,
          y,
          color: disciplineMap.get(node.disciplineId)?.color ?? "#5A8FF3",
          hiddenChildrenCount,
        };
        positioned.push(item);
        posMap.set(node.id, item);
      });
    }

    return { positioned, posMap, totalWidth, totalHeight };
  }, [bundle, disciplineMap, direction, visibleNodeIds]);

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

  useEffect(() => {
    if (!selectedNodeId || !scrollRef.current) return;
    const pos = layout.posMap.get(selectedNodeId);
    if (!pos) return;
    const container = scrollRef.current;
    // Offset horizontal centering to account for the left-side drawer
    const drawerOffset = 190;
    container.scrollTo({
      left: Math.max(
        0,
        pos.x + drawerOffset - container.clientWidth / 2 + NODE_W / 2
      ),
      top: Math.max(0, pos.y - container.clientHeight / 2 + NODE_H / 2),
      behavior: "smooth",
    });
  }, [selectedNodeId, layout.posMap]);

  const handleReset = () => {
    setShowAll(false);
    onResetView();
  };

  return (
    <div
      ref={scrollRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      className={`h-screen w-screen overflow-auto pb-16 pt-24 select-none ${
        isDragging ? "cursor-grabbing" : "cursor-grab"
      }`}
      style={{
        backgroundColor: "var(--bg-canvas)",
        paddingLeft: selectedNodeId ? 390 : 0,
        transition: "padding-left 200ms ease",
      }}
    >
      {/* Top Helper Bar */}
      <div className="mb-2 flex flex-wrap items-center justify-center gap-2.5 px-6 text-xs">
        <span style={{ color: "var(--ink-muted)" }}>
          Drag background to pan · Click a node to reveal next topics
        </span>
        <button
          type="button"
          onClick={() => setShowAll((prev) => !prev)}
          className="rounded-md border px-2.5 py-1 text-xs font-medium transition hover:opacity-80"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {showAll ? "Show Foundations Only" : "Expand Full Tree"}
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="rounded-md border px-2.5 py-1 text-xs font-medium transition hover:opacity-80"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          Reset to Start
        </button>
      </div>

      <div
        className="relative mx-auto"
        style={{
          width: layout.totalWidth,
          height: layout.totalHeight,
        }}
      >
        <svg
          width={layout.totalWidth}
          height={layout.totalHeight}
          className="pointer-events-none absolute inset-0"
        >
          {bundle.edges.map((edge, idx) => {
            const s = layout.posMap.get(edge.source);
            const t = layout.posMap.get(edge.target);
            if (!s || !t) return null;

            // Hide cross-discipline edges by default to prevent hairball clutter
            const isCrossDiscipline =
              s.node.disciplineId !== t.node.disciplineId;
            const isActive =
              selectedNodeId !== null &&
              (edge.source === selectedNodeId || edge.target === selectedNodeId);
            if (isCrossDiscipline && !isActive) return null;

            const sx = s.x + NODE_W / 2;
            const sy = direction === "upward" ? s.y : s.y + NODE_H;
            const tx = t.x + NODE_W / 2;
            const ty = direction === "upward" ? t.y + NODE_H : t.y;
            const midY = (sy + ty) / 2;

            // Fade unrelated edges heavily when a node is focused
            const strokeOpacity = selectedNodeId
              ? isActive
                ? 0.92
                : 0.06
              : 0.22;

            return (
              <path
                key={`${edge.source}-${edge.target}-${idx}`}
                d={`M ${sx} ${sy} C ${sx} ${midY}, ${tx} ${midY}, ${tx} ${ty}`}
                fill="none"
                stroke={isActive ? s.color : "var(--ink-muted)"}
                strokeOpacity={strokeOpacity}
                strokeWidth={isActive ? 2.5 : 1.1}
                strokeDasharray={edge.relation === "related" ? "5 4" : undefined}
              />
            );
          })}
        </svg>

        {layout.positioned.map(({ node, x, y, color, hiddenChildrenCount }) => {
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
                opacity: isDimmed ? 0.3 : 1,
              }}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <span className="truncate text-xs font-semibold">
                    {node.title}
                  </span>
                </div>
                {hiddenChildrenCount > 0 && (
                  <span
                    className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      color: "var(--ink-muted)",
                    }}
                  >
                    +{hiddenChildrenCount}
                  </span>
                )}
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
