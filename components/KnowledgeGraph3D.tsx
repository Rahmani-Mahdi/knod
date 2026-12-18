"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { KnowledgeGraphBundle } from "@/packages/schema/graph";

const ForceGraph3D = dynamic(() => import("react-force-graph-3d"), {
  ssr: false,
});

export type ThemeMode = "cream" | "charcoal";

interface RenderNode {
  id: string;
  label: string;
  kind: "field" | "topic";
  color: string;
  val: number;
  summary: string;
  disciplineId: string;
  x?: number;
  y?: number;
  z?: number;
  vx?: number;
  vy?: number;
  vz?: number;
  fx?: number;
  fy?: number;
  fz?: number;
}

interface RenderLink {
  source: string;
  target: string;
  relation: string;
}

interface KnowledgeGraph3DProps {
  bundle: KnowledgeGraphBundle;
  theme: ThemeMode;
  selectedNodeId: string | null;
  expandedFields: Set<string>;
  expandedTopics: Set<string>;
  onSelectNode: (nodeId: string | null) => void;
  onExpandField: (disciplineId: string) => void;
  onExpandTopic: (topicId: string) => void;
  onResetView: () => void;
}

export default function KnowledgeGraph3D({
  bundle,
  theme,
  selectedNodeId,
  expandedFields,
  expandedTopics,
  onSelectNode,
  onExpandField,
  onExpandTopic,
  onResetView,
}: KnowledgeGraph3DProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fgRef = useRef<any>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isLocked, setIsLocked] = useState(false);

  // Cache live node objects so clicking/expanding never resets existing positions
  const [nodeCache] = useState(() => new Map<string, RenderNode>());




  const disciplineMap = useMemo(() => {
    return new Map(bundle.disciplines.map((d) => [d.id, d]));
  }, [bundle.disciplines]);

    const graphData = useMemo(() => {
    const cache = nodeCache;
    const nodes: RenderNode[] = [];
    const links: RenderLink[] = [];
    const visibleNodeIds = new Set<string>();

    const upsertNode = (
      base: Omit<RenderNode, "x" | "y" | "z" | "fx" | "fy" | "fz">,
      parentId?: string
    ): RenderNode => {
      const existing = cache.get(base.id);
      if (existing) {
        existing.color = base.color;
        existing.val = base.val;
        return existing;
      }
      const created: RenderNode = { ...base };
      // Spawn new nodes gently near their parent instead of at (0,0,0)
      if (parentId) {
        const parent = cache.get(parentId);
        if (parent && parent.x !== undefined && parent.y !== undefined && parent.z !== undefined) {
          const jitter = () => (Math.random() - 0.5) * 28;
          created.x = parent.x + jitter();
          created.y = parent.y + jitter();
          created.z = parent.z + jitter();
        }
      }
      cache.set(base.id, created);
      return created;
    };

    // 1. Top-level discipline ("field") nodes — noticeably larger
    for (const d of bundle.disciplines) {
      const fieldId = `field:${d.id}`;
      nodes.push(
        upsertNode({
          id: fieldId,
          label: d.name,
          kind: "field",
          color: d.color,
          val: 24,
          summary: d.description,
          disciplineId: d.id,
        })
      );
      visibleNodeIds.add(fieldId);
    }

    // 2. Cross-discipline links
    const fieldPairs = new Set<string>();
    const nodeToDiscipline = new Map(
      bundle.nodes.map((n) => [n.id, n.disciplineId])
    );
    for (const edge of bundle.edges) {
      const d1 = nodeToDiscipline.get(edge.source);
      const d2 = nodeToDiscipline.get(edge.target);
      if (d1 && d2 && d1 !== d2) {
        const key = [d1, d2].sort().join("--");
        if (!fieldPairs.has(key)) {
          fieldPairs.add(key);
          links.push({
            source: `field:${d1}`,
            target: `field:${d2}`,
            relation: "related_to",
          });
        }
      }
    }

    // 3. Progressive reveal: clicking a field reveals ONLY beginner topics first
    const revealedTopicIds = new Set<string>();
    for (const node of bundle.nodes) {
      if (expandedFields.has(node.disciplineId) && node.difficulty === "beginner") {
        revealedTopicIds.add(node.id);
      }
      if (expandedTopics.has(node.id) || selectedNodeId === node.id) {
        revealedTopicIds.add(node.id);
      }
    }

    for (const edge of bundle.edges) {
      if (expandedTopics.has(edge.source)) revealedTopicIds.add(edge.target);
      if (expandedTopics.has(edge.target)) revealedTopicIds.add(edge.source);
    }

    // 4. Add revealed topic nodes with clear size hierarchy
    for (const node of bundle.nodes) {
      if (!revealedTopicIds.has(node.id)) continue;
      const disc = disciplineMap.get(node.disciplineId);
      const size =
        node.difficulty === "beginner"
          ? 5.5
          : node.difficulty === "intermediate"
            ? 3.5
            : 2.2;

      nodes.push(
        upsertNode(
          {
            id: node.id,
            label: node.title,
            kind: "topic",
            color: disc?.color ?? "#5A8FF3",
            val: size,
            summary: node.summary,
            disciplineId: node.disciplineId,
          },
          `field:${node.disciplineId}`
        )
      );
      visibleNodeIds.add(node.id);

      links.push({
        source: `field:${node.disciplineId}`,
        target: node.id,
        relation: "belongs_to",
      });
    }

     // 5. Edges between visible topic nodes (keep main 3D view free of cross-discipline clutter)
      for (const edge of bundle.edges) {
        if (visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target)) {
          const d1 = nodeToDiscipline.get(edge.source);
          const d2 = nodeToDiscipline.get(edge.target);
          if (d1 === d2) {
            links.push({
              source: edge.source,
              target: edge.target,
              relation: edge.relation,
       });
     }
   }
 }

    return { nodes, links };
  }, [bundle, disciplineMap, expandedFields, expandedTopics, selectedNodeId]);

  // Toggle pinning all nodes in place vs letting them move freely
  const handleToggleLock = useCallback(() => {
    setIsLocked((prev) => {
      const next = !prev;
      for (const node of nodeCache.values()) {
        if (next) {
          node.fx = node.x;
          node.fy = node.y;
          node.fz = node.z;
        } else {
          node.fx = undefined;
          node.fy = undefined;
          node.fz = undefined;
        }
      }
      if (!next && fgRef.current) {
        fgRef.current.d3ReheatSimulation();
      }
      return next;
    });
  }, []);

  // Gentle camera focus when selectedNodeId changes (without resetting layout)
  useEffect(() => {
    if (!selectedNodeId || !fgRef.current) return;
    const target = nodeCache.get(selectedNodeId);
    if (target && target.x !== undefined && target.y !== undefined && target.z !== undefined) {
      const distance = target.kind === "field" ? 190 : 130;
      const distRatio = 1 + distance / Math.hypot(target.x, target.y, target.z || 1);
      fgRef.current.cameraPosition(
        {
          x: target.x * distRatio,
          y: target.y * distRatio,
          z: target.z * distRatio,
        },
        { x: target.x, y: target.y, z: target.z },
        700
      );
    }
  }, [selectedNodeId]);

  const activeId = hoveredId ?? selectedNodeId;
  const highlightNeighbors = useMemo(() => {
    const set = new Set<string>();
    if (!activeId) return set;
    set.add(activeId);
    for (const link of graphData.links) {
      const s = typeof link.source === "string" ? link.source : (link.source as RenderNode).id;
      const t = typeof link.target === "string" ? link.target : (link.target as RenderNode).id;
      if (s === activeId) set.add(t);
      if (t === activeId) set.add(s);
    }
    return set;
  }, [activeId, graphData.links]);

  const handleNodeClick = useCallback(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (nodeObj: any) => {
      const node = nodeObj as RenderNode;
      // Pin the clicked node temporarily as a stable reference point
      if (isLocked) {
        node.fx = node.x;
        node.fy = node.y;
        node.fz = node.z;
      }

      onSelectNode(node.id);
      if (node.kind === "field") {
        onExpandField(node.disciplineId);
      } else {
        onExpandTopic(node.id);
      }
    },
    [isLocked, onSelectNode, onExpandField, onExpandTopic]
  );

  const handleReset = useCallback(() => {
    setIsLocked(false);
    for (const node of nodeCache.values()) {
      node.fx = undefined;
      node.fy = undefined;
      node.fz = undefined;
    }
    onResetView();
    if (fgRef.current) {
      fgRef.current.cameraPosition({ x: 0, y: 0, z: 320 }, { x: 0, y: 0, z: 0 }, 800);
    }
  }, [onResetView]);

  const bgColor = theme === "cream" ? "#FAF7F0" : "#17181C";
  const baseLinkColor =
    theme === "cream" ? "rgba(36, 33, 29, 0.2)" : "rgba(236, 232, 224, 0.2)";
  const activeLinkColor =
    theme === "cream" ? "rgba(36, 33, 29, 0.72)" : "rgba(236, 232, 224, 0.85)";

  return (
    <div className="relative h-screen w-screen">
      <ForceGraph3D
        ref={fgRef}
        graphData={graphData}
        backgroundColor={bgColor}
        nodeResolution={28}
        nodeRelSize={3.6}
        nodeOpacity={0.95}
        cooldownTicks={80}
        d3AlphaDecay={0.04}
        d3VelocityDecay={0.35}
        nodeVal={(n) => (n as RenderNode).val}
        nodeColor={(n) => {
          const node = n as RenderNode;
          if (!activeId || highlightNeighbors.has(node.id)) {
            return node.color;
          }
          return theme === "cream" ? "#D6D1C7" : "#343741";
        }}
        nodeLabel={(n) => {
          const node = n as RenderNode;
          const bg = theme === "cream" ? "#FAF7F0" : "#212329";
          const fg = theme === "cream" ? "#24211D" : "#ECE8E0";
          const border = theme === "cream" ? "rgba(36,33,29,0.2)" : "rgba(236,232,224,0.2)";
          return `<div style="background:${bg};color:${fg};border:1px solid ${border};padding:6px 10px;border-radius:6px;font-family:ui-sans-serif,system-ui,sans-serif;font-size:12px;max-width:220px;box-shadow:0 4px 12px rgba(0,0,0,0.12);">
            <strong style="display:block;margin-bottom:2px;">${node.label}</strong>
            <span style="opacity:0.8;">${node.kind === "field" ? "Main Discipline · Click to reveal foundations" : node.summary}</span>
          </div>`;
        }}
        linkColor={(link) => {
          const s = typeof link.source === "string" ? link.source : (link.source as RenderNode).id;
          const t = typeof link.target === "string" ? link.target : (link.target as RenderNode).id;
          return activeId && (s === activeId || t === activeId)
            ? activeLinkColor
            : baseLinkColor;
        }}
        linkWidth={(link) => {
          const s = typeof link.source === "string" ? link.source : (link.source as RenderNode).id;
          const t = typeof link.target === "string" ? link.target : (link.target as RenderNode).id;
          return activeId && (s === activeId || t === activeId) ? 1.8 : 0.7;
        }}
        linkDirectionalParticles={(link) => {
          const s = typeof link.source === "string" ? link.source : (link.source as RenderNode).id;
          const t = typeof link.target === "string" ? link.target : (link.target as RenderNode).id;
          return activeId && (s === activeId || t === activeId) ? 2 : 0;
        }}
        linkDirectionalParticleSpeed={0.0025}
        linkDirectionalParticleWidth={1.6}
        onNodeClick={handleNodeClick}
        onNodeHover={(n) => setHoveredId(n ? (n as RenderNode).id : null)}
      />

      {/* Bottom-Right Controls: Lock Layout & Reset View */}
      <div className="pointer-events-auto fixed bottom-6 right-6 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={handleToggleLock}
          className="rounded-lg border px-3.5 py-2 text-xs font-medium shadow-sm transition hover:opacity-85"
          style={{
            backgroundColor: isLocked ? "var(--ink-primary)" : "var(--surface)",
            color: isLocked ? "var(--bg-canvas)" : "var(--ink-primary)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {isLocked ? "🔒 Locked (Click to Free)" : "🔓 Lock Nodes"}
        </button>

        <button
          type="button"
          onClick={handleReset}
          className="rounded-lg border px-3.5 py-2 text-xs font-medium shadow-sm transition hover:opacity-85"
          style={{
            backgroundColor: "var(--surface)",
            color: "var(--ink-primary)",
            borderColor: "var(--border-subtle)",
          }}
        >
          Reset View
        </button>
      </div>
    </div>
  );
}
