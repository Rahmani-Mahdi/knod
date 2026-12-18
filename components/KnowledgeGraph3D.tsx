"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { KnowledgeGraphBundle } from "@/packages/schema/graph";

// react-force-graph-3d relies on browser WebGL, so disable SSR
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
}

interface RenderLink {
  source: string;
  target: string;
  relation: string;
}

interface KnowledgeGraph3DProps {
  bundle: KnowledgeGraphBundle;
  theme: ThemeMode;
  onSelectNode: (nodeId: string | null) => void;
}

export default function KnowledgeGraph3D({
  bundle,
  theme,
  onSelectNode,
}: KnowledgeGraph3DProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fgRef = useRef<any>(null);

  // Track which disciplines and topic nodes have been progressively expanded
  const [expandedFields, setExpandedFields] = useState<Set<string>>(new Set());
  const [expandedTopics, setExpandedTopics] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const disciplineMap = useMemo(() => {
    return new Map(bundle.disciplines.map((d) => [d.id, d]));
  }, [bundle.disciplines]);

  // Build the progressively revealed graph data
  const graphData = useMemo(() => {
    const nodes: RenderNode[] = [];
    const links: RenderLink[] = [];
    const visibleNodeIds = new Set<string>();

    // 1. Always render top-level discipline ("field") nodes
    for (const d of bundle.disciplines) {
      const fieldId = `field:${d.id}`;
      nodes.push({
        id: fieldId,
        label: d.name,
        kind: "field",
        color: d.color,
        val: 16,
        summary: d.description,
        disciplineId: d.id,
      });
      visibleNodeIds.add(fieldId);
    }

    // 2. Add cross-discipline links so related fields pull closer together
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

    // 3. Determine which topic nodes are currently revealed
    const revealedTopicIds = new Set<string>();

    // When a discipline is expanded, reveal its beginner/entry topics first
    for (const node of bundle.nodes) {
      if (expandedFields.has(node.disciplineId)) {
        if (node.difficulty === "beginner" || node.difficulty === "intermediate") {
          revealedTopicIds.add(node.id);
        }
      }
    }

    // When a topic is clicked/expanded, reveal all its direct neighbors
    for (const edge of bundle.edges) {
      if (expandedTopics.has(edge.source)) {
        revealedTopicIds.add(edge.target);
      }
      if (expandedTopics.has(edge.target)) {
        revealedTopicIds.add(edge.source);
      }
    }

    // 4. Add revealed topic nodes and connect them to their parent discipline
    for (const node of bundle.nodes) {
      if (!revealedTopicIds.has(node.id)) continue;
      const disc = disciplineMap.get(node.disciplineId);
      nodes.push({
        id: node.id,
        label: node.title,
        kind: "topic",
        color: disc?.color ?? "#5A8FF3",
        val: node.difficulty === "advanced" ? 6 : 8,
        summary: node.summary,
        disciplineId: node.disciplineId,
      });
      visibleNodeIds.add(node.id);

      // Anchor topic to its discipline cluster
      links.push({
        source: `field:${node.disciplineId}`,
        target: node.id,
        relation: "belongs_to",
      });
    }

    // 5. Add edges between visible topic nodes
    for (const edge of bundle.edges) {
      if (visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target)) {
        links.push({
          source: edge.source,
          target: edge.target,
          relation: edge.relation,
        });
      }
    }

    return { nodes, links };
  }, [bundle, disciplineMap, expandedFields, expandedTopics]);

  // Compute direct neighbors of the selected or hovered node for highlighting
  const activeId = hoveredId ?? selectedId;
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

  // Smooth camera zoom to clicked node + progressive reveal
  const handleNodeClick = useCallback(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (nodeObj: any) => {
      const node = nodeObj as RenderNode;
      setSelectedId(node.id);
      onSelectNode(node.id);

      if (node.kind === "field") {
        setExpandedFields((prev) => {
          const next = new Set(prev);
          next.add(node.disciplineId);
          return next;
        });
      } else {
        setExpandedTopics((prev) => {
          const next = new Set(prev);
          next.add(node.id);
          return next;
        });
      }

      // Animate camera toward the clicked node
      if (fgRef.current && node.x !== undefined && node.y !== undefined && node.z !== undefined) {
        const distance = node.kind === "field" ? 180 : 120;
        const distRatio = 1 + distance / Math.hypot(node.x, node.y, node.z || 1);
        fgRef.current.cameraPosition(
          {
            x: node.x * distRatio,
            y: node.y * distRatio,
            z: node.z * distRatio,
          },
          { x: node.x, y: node.y, z: node.z },
          800
        );
      }
    },
    [onSelectNode]
  );

  // Reset to Macro View & zoom out
  const handleReset = useCallback(() => {
    setExpandedFields(new Set());
    setExpandedTopics(new Set());
    setSelectedId(null);
    onSelectNode(null);
    if (fgRef.current) {
      fgRef.current.cameraPosition({ x: 0, y: 0, z: 320 }, { x: 0, y: 0, z: 0 }, 800);
    }
  }, [onSelectNode]);

  const bgColor = theme === "cream" ? "#FAF7F0" : "#17181C";
  const baseLinkColor =
    theme === "cream" ? "rgba(36, 33, 29, 0.22)" : "rgba(236, 232, 224, 0.22)";
  const activeLinkColor =
    theme === "cream" ? "rgba(36, 33, 29, 0.75)" : "rgba(236, 232, 224, 0.85)";

  return (
    <div className="relative h-screen w-screen">
      <ForceGraph3D
        ref={fgRef}
        graphData={graphData}
        backgroundColor={bgColor}
        nodeRelSize={4}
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
            <span style="opacity:0.8;">${node.kind === "field" ? "Click to expand field" : node.summary}</span>
          </div>`;
        }}
        linkColor={(link) => {
          const s = typeof link.source === "string" ? link.source : (link.source as RenderNode).id;
          const t = typeof link.target === "string" ? link.target : (link.target as RenderNode).id;
          if (activeId && (s === activeId || t === activeId)) {
            return activeLinkColor;
          }
          return baseLinkColor;
        }}
        linkWidth={(link) => {
          const s = typeof link.source === "string" ? link.source : (link.source as RenderNode).id;
          const t = typeof link.target === "string" ? link.target : (link.target as RenderNode).id;
          return activeId && (s === activeId || t === activeId) ? 2 : 0.8;
        }}
        linkDirectionalParticles={(link) => {
          const s = typeof link.source === "string" ? link.source : (link.source as RenderNode).id;
          const t = typeof link.target === "string" ? link.target : (link.target as RenderNode).id;
          return activeId && (s === activeId || t === activeId) ? 2 : 0;
        }}
        onNodeClick={handleNodeClick}
        onNodeHover={(n) => setHoveredId(n ? (n as RenderNode).id : null)}
      />

      {/* Floating Reset / Zoom-Out Control */}
      <div className="pointer-events-auto fixed bottom-6 right-6 z-20 flex items-center gap-2">
        <button
          onClick={handleReset}
          className="rounded-lg border px-4 py-2 text-sm font-medium shadow-sm transition hover:opacity-85"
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
