"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { KnowledgeGraphBundle, GraphNode } from "@/packages/schema/graph";

interface OutlineListViewProps {
  bundle: KnowledgeGraphBundle;
  selectedNodeId: string | null;
  expandedFields: Set<string>;
  onToggleField: (disciplineId: string) => void;
  onSelectNode: (nodeId: string) => void;
}

const LEVELS: { id: GraphNode["difficulty"]; label: string }[] = [
  { id: "beginner", label: "Foundations (Beginner)" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
];

export default function OutlineListView({
  bundle,
  selectedNodeId,
  expandedFields,
  onToggleField,
  onSelectNode,
}: OutlineListViewProps) {
  // Track which intermediate/advanced level sections are expanded (key: `${discId}:${level}`)
  const [openLevels, setOpenLevels] = useState<Set<string>>(new Set());

  const nodeMap = useMemo(
    () => new Map(bundle.nodes.map((n) => [n.id, n])),
    [bundle.nodes]
  );

  // Auto-open the level containing the selected node (e.g., from Search)
  useEffect(() => {
    if (!selectedNodeId) return;
    const node = nodeMap.get(selectedNodeId);
    if (node && node.difficulty !== "beginner") {
      setOpenLevels((prev) => {
        const next = new Set(prev);
        next.add(`${node.disciplineId}:${node.difficulty}`);
        return next;
      });
    }
    const el = document.getElementById(`list-node-${selectedNodeId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [selectedNodeId, nodeMap]);

  const toggleLevel = (key: string) => {
    setOpenLevels((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <div
      className="h-screen w-full overflow-y-auto px-4 pb-16 pt-28 sm:px-6"
      style={{ backgroundColor: "var(--bg-canvas)" }}
    >
      <div className="mx-auto max-w-3xl space-y-4">
        {bundle.disciplines.map((disc) => {
          const discNodes = bundle.nodes.filter(
            (n) => n.disciplineId === disc.id
          );
          const isFieldOpen =
            expandedFields.size === 0 || expandedFields.has(disc.id);

          return (
            <section
              key={disc.id}
              className="overflow-hidden rounded-xl border"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <button
                type="button"
                onClick={() => onToggleField(disc.id)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: disc.color }}
                  />
                  <div className="min-w-0">
                    <h2 className="font-textbook text-base font-semibold">
                      {disc.name}
                    </h2>
                    <p
                      className="truncate text-xs"
                      style={{ color: "var(--ink-muted)" }}
                    >
                      {disc.description}
                    </p>
                  </div>
                </div>
                <span
                  className="shrink-0 text-xs font-medium"
                  style={{ color: "var(--ink-muted)" }}
                >
                  {discNodes.length} topics {isFieldOpen ? "▾" : "▸"}
                </span>
              </button>

              {isFieldOpen && (
                <div
                  className="space-y-3 border-t p-4"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {LEVELS.map((level) => {
                    const levelNodes = discNodes.filter(
                      (n) => n.difficulty === level.id
                    );
                    if (levelNodes.length === 0) return null;

                    const levelKey = `${disc.id}:${level.id}`;
                    const isLevelOpen =
                      level.id === "beginner" || openLevels.has(levelKey);

                    return (
                      <div
                        key={level.id}
                        className="overflow-hidden rounded-lg border"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          borderColor: "var(--border-subtle)",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            level.id !== "beginner" && toggleLevel(levelKey)
                          }
                          className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs font-semibold uppercase tracking-wider"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          <span>
                            {level.label} ({levelNodes.length})
                          </span>
                          {level.id !== "beginner" && (
                            <span>{isLevelOpen ? "Hide ▾" : "Show ▸"}</span>
                          )}
                        </button>

                        {isLevelOpen && (
                          <div
                            className="divide-y border-t"
                            style={{ borderColor: "var(--border-subtle)" }}
                          >
                            {levelNodes.map((node) => {
                              const isSelected = selectedNodeId === node.id;
                              return (
                                <button
                                  key={node.id}
                                  id={`list-node-${node.id}`}
                                  type="button"
                                  onClick={() => onSelectNode(node.id)}
                                  className="block w-full px-3.5 py-2.5 text-left transition hover:opacity-85"
                                  style={{
                                    borderLeft: isSelected
                                      ? `3px solid ${disc.color}`
                                      : "3px solid transparent",
                                    backgroundColor: isSelected
                                      ? "var(--surface)"
                                      : "transparent",
                                  }}
                                >
                                  <div className="text-sm font-medium">
                                    {node.title}
                                  </div>
                                  <p
                                    className="mt-0.5 text-xs"
                                    style={{ color: "var(--ink-muted)" }}
                                  >
                                    {node.summary}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
