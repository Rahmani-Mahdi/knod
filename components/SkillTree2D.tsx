"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  KnowledgeGraphBundle,
  GraphNode,
  GraphEdge,
} from "@/packages/schema/graph";

interface SkillTree2DProps {
  bundle: KnowledgeGraphBundle;
  direction: "upward" | "downward";
  selectedNodeId: string | null;
  expandedTopics?: Set<string>;
  onExpandTopic?: (topicId: string) => void;
  onSelectNode: (nodeId: string) => void;
  onResetView?: () => void;
  theme?: "cream" | "charcoal";
}

interface PositionedNode {
  node: GraphNode;
  x: number;
  y: number;
  depth: number;
}

const CARD_W = 224;
const CARD_H = 78;
const GAP_X = 28;
const GAP_Y = 76;
const PAD_X = 64;
const PAD_Y = 56;

export default function SkillTree2D({
  bundle,
  direction,
  selectedNodeId,
  onSelectNode,
}: SkillTree2DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [activeDisciplineId, setActiveDisciplineId] = useState<string>(
    () => bundle.disciplines[0]?.id ?? "all"
  );
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const disciplineMap = useMemo(
    () => new Map(bundle.disciplines.map((d) => [d.id, d])),
    [bundle.disciplines]
  );

  const disciplineCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of bundle.nodes) {
      counts.set(n.disciplineId, (counts.get(n.disciplineId) ?? 0) + 1);
    }
    return counts;
  }, [bundle.nodes]);

  // If the user selects a node via Search or the Drawer, auto-switch to its discipline
  useEffect(() => {
    if (!selectedNodeId) return;
    const target = bundle.nodes.find((n) => n.id === selectedNodeId);
    if (
      target &&
      activeDisciplineId !== "all" &&
      target.disciplineId !== activeDisciplineId
    ) {
      setActiveDisciplineId(target.disciplineId);
    }
  }, [selectedNodeId, bundle.nodes, activeDisciplineId]);

  // Compute focused nodes, edges, and parent-aligned row layout (zero unnecessary crossings)
  const layout = useMemo(() => {
    const visibleNodes =
      activeDisciplineId === "all"
        ? bundle.nodes
        : bundle.nodes.filter((n) => n.disciplineId === activeDisciplineId);

    const visibleIds = new Set(visibleNodes.map((n) => n.id));
    const visibleEdges: GraphEdge[] = bundle.edges.filter(
      (e) => visibleIds.has(e.source) && visibleIds.has(e.target)
    );

    // 1. Compute topological depth (foundations = 0, dependents = parent + 1)
    const depthMap = new Map<string, number>();
    const parentsMap = new Map<string, string[]>();
    for (const n of visibleNodes) {
      depthMap.set(n.id, 0);
      parentsMap.set(n.id, []);
    }

    for (const edge of visibleEdges) {
      if (edge.relation === "prerequisite") {
        parentsMap.get(edge.target)?.push(edge.source);
      }
    }

    for (let pass = 0; pass < visibleNodes.length; pass++) {
      let changed = false;
      for (const edge of visibleEdges) {
        if (edge.relation !== "prerequisite") continue;
        const srcDepth = depthMap.get(edge.source) ?? 0;
        const tgtDepth = depthMap.get(edge.target) ?? 0;
        if (tgtDepth < srcDepth + 1) {
          depthMap.set(edge.target, srcDepth + 1);
          changed = true;
        }
      }
      if (!changed) break;
    }

    // 2. Group nodes by depth row
    const rows = new Map<number, GraphNode[]>();
    let maxDepth = 0;
    for (const n of visibleNodes) {
      const d = depthMap.get(n.id) ?? 0;
      if (d > maxDepth) maxDepth = d;
      const list = rows.get(d) ?? [];
      list.push(n);
      rows.set(d, list);
    }

    let maxCols = 1;
    for (const list of rows.values()) {
      if (list.length > maxCols) maxCols = list.length;
    }

    const rowCount = maxDepth + 1;
    const canvasW = Math.max(
      maxCols * CARD_W + Math.max(0, maxCols - 1) * GAP_X + PAD_X * 2,
      640
    );
    const canvasH = Math.max(
      rowCount * CARD_H + Math.max(0, rowCount - 1) * GAP_Y + PAD_Y * 2,
      360
    );

    const posMap = new Map<string, PositionedNode>();

    // 3. Position each row sequentially, aligning children directly under/above their parent(s)
    for (let depth = 0; depth <= maxDepth; depth++) {
      const list = rows.get(depth) ?? [];
      if (list.length === 0) continue;

      if (depth === 0) {
        list.sort((a, b) => {
          const dc = a.disciplineId.localeCompare(b.disciplineId);
          return dc !== 0 ? dc : a.title.localeCompare(b.title);
        });
      } else {
        const getParentCenterX = (nodeId: string): number => {
          const parents = parentsMap.get(nodeId) ?? [];
          const positionedParents = parents
            .map((pid) => posMap.get(pid))
            .filter((p): p is PositionedNode => Boolean(p));

          if (positionedParents.length === 0) return Number.MAX_SAFE_INTEGER;
          const sum = positionedParents.reduce(
            (acc, p) => acc + p.x + CARD_W / 2,
            0
          );
          return sum / positionedParents.length;
        };

        list.sort((a, b) => {
          const pa = getParentCenterX(a.id);
          const pb = getParentCenterX(b.id);
          if (pa !== pb) return pa - pb;
          const dc = a.disciplineId.localeCompare(b.disciplineId);
          return dc !== 0 ? dc : a.title.localeCompare(b.title);
        });
      }

      const rowW = list.length * CARD_W + (list.length - 1) * GAP_X;
      const startX = (canvasW - rowW) / 2;

      // "upward": foundations (depth 0) at bottom, advanced at top
      // "downward": foundations (depth 0) at top, advanced at bottom
      const visualRow = direction === "upward" ? maxDepth - depth : depth;
      const y = PAD_Y + visualRow * (CARD_H + GAP_Y);

      list.forEach((node, idx) => {
        const x = startX + idx * (CARD_W + GAP_X);
        posMap.set(node.id, { node, x, y, depth });
      });
    }

    return { visibleNodes, visibleEdges, posMap, canvasW, canvasH };
  }, [bundle.nodes, bundle.edges, activeDisciplineId, direction]);

  // Fit & center the active tree cleanly inside the viewport
  const fitToView = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const vw = el.clientWidth;
    const vh = el.clientHeight;
    if (vw === 0 || vh === 0) return;

    const scaleX = (vw - 48) / layout.canvasW;
    const scaleY = (vh - 48) / layout.canvasH;
    const nextZoom = Math.min(1, Math.max(0.45, Math.min(scaleX, scaleY)));

    const nextPanX = (vw - layout.canvasW * nextZoom) / 2;
    const nextPanY = (vh - layout.canvasH * nextZoom) / 2;

    setZoom(nextZoom);
    setPan({ x: nextPanX, y: nextPanY });
  }, [layout.canvasW, layout.canvasH]);

  useEffect(() => {
    fitToView();
    window.addEventListener("resize", fitToView);
    return () => window.removeEventListener("resize", fitToView);
  }, [fitToView]);

  // Mouse-drag panning
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
  };

  const handleMouseUp = () => setIsDragging(false);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    setZoom((prev) =>
      Math.min(1.5, Math.max(0.35, Number((prev + delta).toFixed(2))))
    );
  };

  return (
    <div
      className="flex h-screen w-screen flex-col pt-16"
      style={{
        backgroundColor: "var(--bg-canvas)",
        color: "var(--ink-primary)",
      }}
    >
      {/* Discipline Filter Bar */}
      <div
        className="z-10 flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {bundle.disciplines.map((disc) => {
            const active = activeDisciplineId === disc.id;
            const count = disciplineCounts.get(disc.id) ?? 0;
            return (
              <button
                key={disc.id}
                type="button"
                onClick={() => setActiveDisciplineId(disc.id)}
                className="flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition hover:opacity-85"
                style={{
                  backgroundColor: active ? disc.color : "var(--bg-canvas)",
                  color: active ? "#FFFFFF" : "var(--ink-primary)",
                  borderColor: active ? disc.color : "var(--border-subtle)",
                }}
              >
                {!active && (
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: disc.color }}
                  />
                )}
                <span>{disc.name}</span>
                <span
                  className="text-[10px] opacity-75"
                  style={{ color: active ? "#FFFFFF" : "var(--ink-muted)" }}
                >
                  {count}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setActiveDisciplineId("all")}
            className="rounded-full border px-3 py-1 text-xs font-medium transition hover:opacity-85"
            style={{
              backgroundColor:
                activeDisciplineId === "all"
                  ? "var(--ink-primary)"
                  : "var(--bg-canvas)",
              color:
                activeDisciplineId === "all"
                  ? "var(--bg-canvas)"
                  : "var(--ink-primary)",
              borderColor: "var(--border-subtle)",
            }}
          >
            All ({bundle.nodes.length})
          </button>
        </div>

        {/* Zoom & Fit Controls */}
        <div className="flex items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))
            }
            aria-label="Zoom out"
            className="rounded-lg border px-2.5 py-1 font-medium transition hover:opacity-80"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            −
          </button>
          <span
            className="min-w-[44px] text-center text-[11px] font-medium"
            style={{ color: "var(--ink-muted)" }}
          >
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              setZoom((z) => Math.min(1.5, Number((z + 0.15).toFixed(2))))
            }
            aria-label="Zoom in"
            className="rounded-lg border px-2.5 py-1 font-medium transition hover:opacity-80"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            +
          </button>
          <button
            type="button"
            onClick={fitToView}
            className="rounded-lg border px-3 py-1 font-medium transition hover:opacity-80"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            Fit View
          </button>
        </div>
      </div>

      {/* Interactive Pannable / Zoomable Tree Canvas */}
      <div
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
        className={`relative flex-1 overflow-hidden select-none ${
          isDragging ? "cursor-grabbing" : "cursor-grab"
        }`}
      >
        <div
          style={{
            width: layout.canvasW,
            height: layout.canvasH,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "0 0",
            transition: isDragging ? "none" : "transform 160ms ease-out",
          }}
          className="relative"
        >
          {/* Curved Directional Edges */}
          <svg
            width={layout.canvasW}
            height={layout.canvasH}
            className="pointer-events-none absolute inset-0"
          >
            <defs>
              <marker
                id="tree-arrow-default"
                markerWidth="8"
                markerHeight="8"
                refX="6"
                refY="4"
                orient="auto"
              >
                <path
                  d="M 0 0 L 8 4 L 0 8 z"
                  fill="currentColor"
                  opacity="0.45"
                />
              </marker>
              <marker
                id="tree-arrow-active"
                markerWidth="8"
                markerHeight="8"
                refX="6"
                refY="4"
                orient="auto"
              >
                <path d="M 0 0 L 8 4 L 0 8 z" fill="#4A7FE0" />
              </marker>
            </defs>

            {layout.visibleEdges.map((edge, idx) => {
              const s = layout.posMap.get(edge.source);
              const t = layout.posMap.get(edge.target);
              if (!s || !t) return null;

              const isCrossDiscipline =
                s.node.disciplineId !== t.node.disciplineId;
              const isActive =
                selectedNodeId !== null &&
                (edge.source === selectedNodeId ||
                  edge.target === selectedNodeId);

              if (isCrossDiscipline && !isActive) return null;

              const sx = s.x + CARD_W / 2;
              const tx = t.x + CARD_W / 2;

              // Connect top-to-bottom or bottom-to-top depending on direction
              const sy = direction === "upward" ? s.y : s.y + CARD_H;
              const ty = direction === "upward" ? t.y + CARD_H + 5 : t.y - 5;
              const midY = (sy + ty) / 2;

              const disc = disciplineMap.get(s.node.disciplineId);
              const isRelated = edge.relation === "related";

              return (
                <path
                  key={`${edge.source}-${edge.target}-${idx}`}
                  d={`M ${sx} ${sy} C ${sx} ${midY}, ${tx} ${midY}, ${tx} ${ty}`}
                  fill="none"
                  stroke={isActive ? disc?.color ?? "#4A7FE0" : "currentColor"}
                  strokeOpacity={isActive ? 0.95 : 0.28}
                  strokeWidth={isActive ? 2.5 : 1.5}
                  strokeDasharray={isRelated ? "5 4" : undefined}
                  markerEnd={
                    isActive
                      ? "url(#tree-arrow-active)"
                      : "url(#tree-arrow-default)"
                  }
                />
              );
            })}
          </svg>

          {/* Topic Cards */}
          {layout.visibleNodes.map((node) => {
            const pos = layout.posMap.get(node.id);
            if (!pos) return null;
            const disc = disciplineMap.get(node.disciplineId);
            const isSelected = selectedNodeId === node.id;

            return (
              <button
                key={node.id}
                type="button"
                onClick={() => onSelectNode(node.id)}
                className="absolute flex flex-col justify-between rounded-xl border px-3.5 py-2.5 text-left shadow-sm transition hover:scale-[1.02]"
                style={{
                  left: pos.x,
                  top: pos.y,
                  width: CARD_W,
                  height: CARD_H,
                  backgroundColor: "var(--surface)",
                  borderColor: isSelected
                    ? disc?.color ?? "#4A7FE0"
                    : "var(--border-subtle)",
                  borderWidth: isSelected ? 2 : 1,
                  boxShadow: isSelected
                    ? `0 0 0 3px ${(disc?.color ?? "#4A7FE0")}26`
                    : undefined,
                }}
              >
                <div className="flex items-start gap-2">
                  <span
                    className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: disc?.color ?? "#4A7FE0" }}
                  />
                  <span className="line-clamp-2 text-xs font-semibold leading-snug">
                    {node.title}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[10px]">
                  <span
                    className="capitalize"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {node.difficulty}
                  </span>
                  <span style={{ color: "var(--ink-muted)" }}>
                    {node.resources.length > 0
                      ? `${node.resources.length} resource${
                          node.resources.length > 1 ? "s" : ""
                        }`
                      : disc?.name}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Bottom-right Direction Hint */}
        <div
          className="pointer-events-none fixed bottom-4 right-4 rounded-lg border px-3 py-1.5 text-[11px]"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border-subtle)",
            color: "var(--ink-muted)",
          }}
        >
          {direction === "upward"
            ? "↑ Foundations at bottom → Advanced at top · Drag to pan · Scroll to zoom"
            : "↓ Foundations at top → Advanced at bottom · Drag to pan · Scroll to zoom"}
        </div>
      </div>
    </div>
  );
}
