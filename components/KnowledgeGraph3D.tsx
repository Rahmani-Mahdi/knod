"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import * as THREE from "three";
import type { KnowledgeGraphBundle } from "@/packages/schema/graph";

const ForceGraph3D = dynamic(() => import("react-force-graph-3d"), {
  ssr: false,
});

export type ThemeMode = "cream" | "charcoal";

interface KnowledgeGraph3DProps {
  bundle: KnowledgeGraphBundle;
  theme?: ThemeMode;
  selectedNodeId: string | null;
  expandedFields?: Set<string>;
  expandedTopics?: Set<string>;
  onExpandField?: (disciplineId: string) => void;
  onExpandTopic?: (topicId: string) => void;
  onSelectNode: (nodeId: string) => void;
  onResetView?: () => void;
}

interface RenderNode {
  id: string;
  name: string;
  color: string;
  val: number;
  isField: boolean;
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
  source: string | RenderNode;
  target: string | RenderNode;
  relation: "field" | "prerequisite" | "related";
  color?: string;
}

function getEndpointId(endpoint: string | RenderNode): string {
  return typeof endpoint === "string" ? endpoint : endpoint.id;
}

/** Gentle centering force so disconnected hubs (e.g. Economics) never drift away */
function createGravityForce(strength = 0.08) {
  let simNodes: RenderNode[] = [];
  const force = (alpha: number) => {
    const k = strength * alpha;
    for (const n of simNodes) {
      if (n.x !== undefined) n.vx = (n.vx ?? 0) - n.x * k;
      if (n.y !== undefined) n.vy = (n.vy ?? 0) - n.y * k;
      if (n.z !== undefined) n.vz = (n.vz ?? 0) - n.z * k;
    }
  };
  force.initialize = (nodes: RenderNode[]) => {
    simNodes = nodes;
  };
  return force;
}

/** Evenly distribute discipline hubs on a clean sphere on initial load */
function fibonacciPosition(index: number, total: number, radius = 85) {
  const phi = Math.acos(1 - (2 * (index + 0.5)) / Math.max(total, 1));
  const theta = Math.PI * (1 + Math.sqrt(5)) * index;
  return {
    x: radius * Math.sin(phi) * Math.cos(theta),
    y: radius * Math.sin(phi) * Math.sin(theta),
    z: radius * Math.cos(phi),
  };
}

function createLabelSprite(
  text: string,
  isDark: boolean,
  isField: boolean,
  accentColor: string,
  isHighlighted: boolean
): THREE.Sprite {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;

  const scale = 1.5;
  const fontSize = isField ? 26 : 20;
  const fontWeight = isField || isHighlighted ? "600" : "500";
  const font = `${fontWeight} ${fontSize}px "IBM Plex Sans", Inter, system-ui, sans-serif`;

  const displayText = text.length > 30 ? `${text.slice(0, 28)}…` : text;
  ctx.font = font;
  const textWidth = ctx.measureText(displayText).width;

  const padX = isField ? 20 : 14;
  const padY = isField ? 10 : 8;
  const dotSpace = isField ? 16 : 0;
  const pillW = Math.ceil(textWidth + padX * 2 + dotSpace);
  const pillH = Math.ceil(fontSize + padY * 2);

  canvas.width = pillW * scale;
  canvas.height = pillH * scale;
  ctx.scale(scale, scale);

  const r = pillH / 2;
  ctx.beginPath();
  ctx.roundRect(1, 1, pillW - 2, pillH - 2, r);

  ctx.fillStyle = isDark
    ? isHighlighted
      ? "rgba(32, 34, 40, 0.96)"
      : "rgba(32, 34, 40, 0.86)"
    : isHighlighted
      ? "rgba(250, 247, 240, 0.98)"
      : "rgba(243, 239, 228, 0.90)";
  ctx.fill();

  ctx.lineWidth = isHighlighted ? 2.5 : 1.5;
  ctx.strokeStyle = isHighlighted
    ? accentColor
    : isDark
      ? "rgba(236, 232, 224, 0.16)"
      : "rgba(36, 33, 29, 0.14)";
  ctx.stroke();

  if (isField) {
    ctx.beginPath();
    ctx.arc(padX + 4, pillH / 2, 5, 0, Math.PI * 2);
    ctx.fillStyle = accentColor;
    ctx.fill();
  }

  ctx.font = font;
  ctx.fillStyle = isDark ? "#ECE8E0" : "#24211D";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(displayText, padX + dotSpace, pillH / 2 + 1);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  texture.minFilter = THREE.LinearFilter;

  const material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });

  const sprite = new THREE.Sprite(material);
  const worldScale = isField ? 0.19 : 0.14;
  sprite.scale.set(pillW * worldScale, pillH * worldScale, 1);
  return sprite;
}

export default function KnowledgeGraph3D({
  bundle,
  theme = "cream",
  selectedNodeId,
  expandedFields: externalExpandedFields,
  expandedTopics,
  onExpandField,
  onExpandTopic,
  onSelectNode,
  onResetView,
}: KnowledgeGraph3DProps) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fgRef = useRef<any>(null);
  const [dimensions, setDimensions] = useState({ width: 1200, height: 800 });
  const [localExpandedFields, setLocalExpandedFields] = useState<Set<string>>(
    () => new Set()
  );
  const [localExpandedTopics, setLocalExpandedTopics] = useState<Set<string>>(
    () => new Set()
  );
  const [isLocked, setIsLocked] = useState(false);

  // Cache live node objects so clicking/expanding never resets existing 3D positions
  const [nodeCache] = useState(() => new Map<string, RenderNode>());

  const isDark = theme === "charcoal";
  const bgColor = isDark ? "#17181C" : "#FAF7F0";

  useEffect(() => {
    const updateSize = () => {
      setDimensions({ width: window.innerWidth, height: window.innerHeight });
    };
    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, []);

  // Configure lightweight studio lighting, safe linear fog, capped DPR, and centering gravity
  useEffect(() => {
    const fg = fgRef.current;
    if (!fg) return;

    // Cap pixel ratio to keep laptop GPUs cool and quiet
    const renderer = fg.renderer?.() as THREE.WebGLRenderer | undefined;
    if (renderer) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    }

    const scene = fg.scene?.() as THREE.Scene | undefined;
    if (scene) {
      // Linear fog starts far away (550) so Reset View never washes out nodes
      scene.fog = new THREE.Fog(bgColor, 550, 1600);

      if (!scene.getObjectByName("knod-studio-lights")) {
        const lightRig = new THREE.Group();
        lightRig.name = "knod-studio-lights";

        const ambient = new THREE.AmbientLight(0xffffff, 0.85);
        const keyLight = new THREE.DirectionalLight(0xfff6e9, 1.0);
        keyLight.position.set(150, 200, 160);

        const fillLight = new THREE.DirectionalLight(0xdbe8ff, 0.45);
        fillLight.position.set(-160, -80, 120);

        lightRig.add(ambient, keyLight, fillLight);
        scene.add(lightRig);
      }
    }

    const charge = fg.d3Force?.("charge");
    if (charge && typeof charge.strength === "function") {
      charge.strength(-120);
    }

    const linkForce = fg.d3Force?.("link");
    if (linkForce && typeof linkForce.distance === "function") {
      linkForce.distance((link: RenderLink) =>
        link.relation === "field" ? 64 : 52
      );
    }

    // Add gentle gravity toward center so disconnected disciplines stay neatly framed
    fg.d3Force?.("gravity", createGravityForce(0.08));
  }, [bgColor, dimensions.width]);

  const disciplineMap = useMemo(
    () => new Map(bundle.disciplines.map((d) => [d.id, d])),
    [bundle.disciplines]
  );

  const expandedFields = useMemo(() => {
    if (externalExpandedFields && onExpandField) {
      return externalExpandedFields;
    }
    const merged = new Set<string>(localExpandedFields);
    if (externalExpandedFields) {
      for (const id of externalExpandedFields) merged.add(id);
    }
    return merged;
  }, [externalExpandedFields, localExpandedFields, onExpandField]);

  const activeExpandedTopics = useMemo(() => {
    const merged = new Set<string>(localExpandedTopics);
    if (expandedTopics) {
      for (const id of expandedTopics) merged.add(id);
    }
    return merged;
  }, [expandedTopics, localExpandedTopics]);

  // If a topic is selected (e.g. via Search), ensure its discipline hub is expanded
  useEffect(() => {
    if (!selectedNodeId) return;
    const node = bundle.nodes.find((n) => n.id === selectedNodeId);
    if (!node) return;
    if (externalExpandedFields && onExpandField) {
      if (!externalExpandedFields.has(node.disciplineId)) {
        onExpandField(node.disciplineId);
      }
      return;
    }
    setLocalExpandedFields((prev) => {
      if (prev.has(node.disciplineId)) return prev;
      const next = new Set(prev);
      next.add(node.disciplineId);
      return next;
    });
  }, [selectedNodeId, bundle.nodes, externalExpandedFields, onExpandField]);

  const graphData = useMemo(() => {
    const cache = nodeCache;
    const nodes: RenderNode[] = [];
    const links: RenderLink[] = [];
    const visibleNodeIds = new Set<string>();
    const nodeToDiscipline = new Map<string, string>();

    for (const n of bundle.nodes) {
      nodeToDiscipline.set(n.id, n.disciplineId);
    }

    const upsertNode = (
      base: Omit<RenderNode, "x" | "y" | "z" | "fx" | "fy" | "fz">,
      parentId?: string,
      initialPos?: { x: number; y: number; z: number }
    ): RenderNode => {
      const existing = cache.get(base.id);
      if (existing) {
        existing.name = base.name;
        existing.color = base.color;
        existing.val = base.val;
        return existing;
      }

      const fresh: RenderNode = { ...base };
      if (initialPos) {
        fresh.x = initialPos.x;
        fresh.y = initialPos.y;
        fresh.z = initialPos.z;
      } else if (parentId) {
        const parent = cache.get(parentId);
        if (parent && parent.x !== undefined && parent.y !== undefined) {
          fresh.x = parent.x + (Math.random() - 0.5) * 35;
          fresh.y = parent.y + (Math.random() - 0.5) * 35;
          fresh.z = (parent.z ?? 0) + (Math.random() - 0.5) * 35;
        }
      }
      cache.set(base.id, fresh);
      return fresh;
    };

    // 1. Always show all top-level discipline hubs in a balanced sphere
    bundle.disciplines.forEach((disc, idx) => {
      const fieldId = `field:${disc.id}`;
      nodes.push(
        upsertNode(
          {
            id: fieldId,
            name: disc.name,
            color: disc.color,
            val: 22,
            isField: true,
            disciplineId: disc.id,
          },
          undefined,
          fibonacciPosition(idx, bundle.disciplines.length, 85)
        )
      );
      visibleNodeIds.add(fieldId);
    });

    // 2. Connect discipline hubs that share cross-discipline edges
    const hubPairSet = new Set<string>();
    for (const edge of bundle.edges) {
      const d1 = nodeToDiscipline.get(edge.source);
      const d2 = nodeToDiscipline.get(edge.target);
      if (d1 && d2 && d1 !== d2) {
        const pairKey = [d1, d2].sort().join("::");
        if (!hubPairSet.has(pairKey)) {
          hubPairSet.add(pairKey);
          links.push({
            source: `field:${d1}`,
            target: `field:${d2}`,
            relation: "related",
          });
        }
      }
    }

    // 3. Determine which topic nodes are revealed
    for (const node of bundle.nodes) {
      const isFieldOpen = expandedFields.has(node.disciplineId);
      const isSelected = selectedNodeId === node.id;
      const isBeginnerInOpenField = isFieldOpen && node.difficulty === "beginner";
      const isTopicExpanded = activeExpandedTopics.has(node.id);

      if (isBeginnerInOpenField || isSelected || isTopicExpanded) {
        visibleNodeIds.add(node.id);
      }
    }

    for (const edge of bundle.edges) {
      if (activeExpandedTopics.has(edge.source)) {
        visibleNodeIds.add(edge.target);
      }
      if (selectedNodeId && edge.target === selectedNodeId) {
        visibleNodeIds.add(edge.source);
      }
    }

    // 4. Add visible topic nodes and connect beginner nodes to their discipline hub
    for (const node of bundle.nodes) {
      if (!visibleNodeIds.has(node.id)) continue;
      const disc = disciplineMap.get(node.disciplineId);
      const fieldId = `field:${node.disciplineId}`;

      nodes.push(
        upsertNode(
          {
            id: node.id,
            name: node.title,
            color: disc?.color ?? "#5A8FF3",
            val:
              node.difficulty === "beginner"
                ? 9
                : node.difficulty === "intermediate"
                  ? 7
                  : 5.5,
            isField: false,
            disciplineId: node.disciplineId,
          },
          fieldId
        )
      );

      if (node.difficulty === "beginner") {
        links.push({
          source: fieldId,
          target: node.id,
          relation: "field",
          color: disc?.color,
        });
      }
    }

    // 5. Same-discipline edges between visible topic nodes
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
  }, [
    bundle,
    disciplineMap,
    expandedFields,
    activeExpandedTopics,
    selectedNodeId,
    nodeCache,
  ]);

  // Smoothly focus camera on selected node
  useEffect(() => {
    if (!selectedNodeId || !fgRef.current) return;
    const target = nodeCache.get(selectedNodeId);
    if (!target || target.x === undefined || target.y === undefined) return;

    const distance = 155;
    const hypot = Math.hypot(target.x, target.y, target.z ?? 0) || 1;
    const distRatio = 1 + distance / hypot;

    fgRef.current.cameraPosition(
      {
        x: target.x * distRatio,
        y: target.y * distRatio,
        z: (target.z ?? 0) * distRatio,
      },
      { x: target.x, y: target.y, z: target.z ?? 0 },
      700
    );
  }, [selectedNodeId, nodeCache]);

  const handleNodeClick = useCallback(
    (rawNode: object) => {
      const node = rawNode as RenderNode;

      if (node.isField) {
        if (onExpandField) {
          onExpandField(node.disciplineId);
        } else {
          setLocalExpandedFields((prev) => {
            const next = new Set(prev);
            if (next.has(node.disciplineId)) {
              next.delete(node.disciplineId);
            } else {
              next.add(node.disciplineId);
            }
            return next;
          });
        }

        if (fgRef.current && node.x !== undefined && node.y !== undefined) {
          fgRef.current.cameraPosition(
            { x: node.x * 1.6, y: node.y * 1.6, z: (node.z ?? 0) + 170 },
            { x: node.x, y: node.y, z: node.z ?? 0 },
            650
          );
        }
        return;
      }

      if (onExpandTopic) {
        onExpandTopic(node.id);
      } else {
        setLocalExpandedTopics((prev) => {
          const next = new Set(prev);
          next.add(node.id);
          return next;
        });
      }
      onSelectNode(node.id);
    },
    [onSelectNode, onExpandField, onExpandTopic]
  );

  const handleToggleLock = () => {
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
      return next;
    });
  };

  const handleReset = () => {
    setLocalExpandedFields(new Set());
    setLocalExpandedTopics(new Set());
    setIsLocked(false);

    // Gently re-center all discipline hubs to their clean sphere positions
    bundle.disciplines.forEach((disc, idx) => {
      const hub = nodeCache.get(`field:${disc.id}`);
      if (hub) {
        const pos = fibonacciPosition(idx, bundle.disciplines.length, 85);
        hub.x = pos.x;
        hub.y = pos.y;
        hub.z = pos.z;
        hub.vx = 0;
        hub.vy = 0;
        hub.vz = 0;
        hub.fx = undefined;
        hub.fy = undefined;
        hub.fz = undefined;
      }
    });

    for (const node of nodeCache.values()) {
      node.fx = undefined;
      node.fy = undefined;
      node.fz = undefined;
    }

    onResetView?.();
    fgRef.current?.cameraPosition?.(
      { x: 0, y: 0, z: 270 },
      { x: 0, y: 0, z: 0 },
      650
    );
  };

  // Stable 3D node builder (does NOT rebuild on hover — huge CPU/GPU savings)
  const buildNodeObject = useCallback(
    (rawNode: object) => {
      const node = rawNode as RenderNode;
      const group = new THREE.Group();

      const radius = node.isField ? 10 : Math.max(4.5, Math.sqrt(node.val) * 2.0);
      const isSelected = selectedNodeId === node.id;

      // 1. Lightweight satin sphere (MeshStandardMaterial instead of heavy Physical shader)
      const geometry = new THREE.SphereGeometry(radius, 20, 20);
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(node.color),
        roughness: 0.34,
        metalness: 0.08,
        emissive: new THREE.Color(node.color),
        emissiveIntensity: isSelected ? 0.35 : isDark ? 0.12 : 0.04,
      });
      const sphere = new THREE.Mesh(geometry, material);
      group.add(sphere);

      // 2. Subtle orbital ring around discipline hubs (or halo when selected)
      if (node.isField || isSelected) {
        const ringGeo = new THREE.TorusGeometry(
          radius + (node.isField ? 3.0 : 2.2),
          isSelected ? 0.5 : 0.3,
          8,
          36
        );
        const ringMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(node.color),
          transparent: true,
          opacity: isSelected ? 0.85 : isDark ? 0.4 : 0.3,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 2.6;
        ring.rotation.y = Math.PI / 7;
        group.add(ring);
      }

      // 3. Crisp floating pill label below the sphere
      const label = createLabelSprite(
        node.name,
        isDark,
        node.isField,
        node.color,
        isSelected
      );
      label.position.set(0, -(radius + (node.isField ? 8 : 5.5)), 0);
      group.add(label);

      return group;
    },
    [isDark, selectedNodeId]
  );

  const isLinkActive = useCallback(
    (link: object) => {
      if (!selectedNodeId) return false;
      const l = link as RenderLink;
      return (
        getEndpointId(l.source) === selectedNodeId ||
        getEndpointId(l.target) === selectedNodeId
      );
    },
    [selectedNodeId]
  );

  return (
    <div
      className="relative h-screen w-screen overflow-hidden"
      style={{ backgroundColor: bgColor }}
    >
      <ForceGraph3D
        ref={fgRef}
        width={dimensions.width}
        height={dimensions.height}
        graphData={graphData}
        backgroundColor={bgColor}
        showNavInfo={false}
        nodeLabel={() => ""}
        nodeThreeObject={buildNodeObject}
        onNodeClick={handleNodeClick}
        onNodeHover={(node) => {
          document.body.style.cursor = node ? "pointer" : "default";
        }}
        linkWidth={(link) => {
          const l = link as RenderLink;
          if (isLinkActive(l)) return 2.2;
          return l.relation === "field" ? 1.4 : 1.0;
        }}
        linkColor={(link) => {
          const l = link as RenderLink;
          if (isLinkActive(l)) {
            return l.color ?? (isDark ? "#ECE8E0" : "#24211D");
          }
          return isDark
            ? "rgba(236, 232, 224, 0.24)"
            : "rgba(36, 33, 29, 0.22)";
        }}
        linkOpacity={0.85}
        linkDirectionalParticles={(link) => (isLinkActive(link) ? 2 : 0)}
        linkDirectionalParticleWidth={2.0}
        linkDirectionalParticleSpeed={0.004}
        linkDirectionalParticleColor={(link) => {
          const l = link as RenderLink;
          return l.color ?? (isDark ? "#5A8FF3" : "#4A7FE0");
        }}
        cooldownTicks={80}
      />

      {/* Bottom-Right Controls */}
      <div className="fixed bottom-5 right-5 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={handleToggleLock}
          className="rounded-xl border px-3.5 py-2 text-xs font-medium shadow-sm transition hover:opacity-85"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border-subtle)",
            color: "var(--ink-primary)",
          }}
        >
          {isLocked ? "🔒 Unlock Nodes" : "🔓 Lock Nodes"}
        </button>
        <button
          type="button"
          onClick={handleReset}
          className="rounded-xl border px-3.5 py-2 text-xs font-medium shadow-sm transition hover:opacity-85"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border-subtle)",
            color: "var(--ink-primary)",
          }}
        >
          Reset View
        </button>
      </div>
    </div>
  );
}
