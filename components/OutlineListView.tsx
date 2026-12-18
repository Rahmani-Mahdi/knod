"use client";

import React, { useEffect, useMemo } from "react";
import type { KnowledgeGraphBundle } from "@/packages/schema/graph";

interface OutlineListViewProps {
  bundle: KnowledgeGraphBundle;
  selectedNodeId: string | null;
  expandedFields: Set<string>;
  onToggleField: (disciplineId: string) => void;
  onSelectNode: (nodeId: string) => void;
}

export default function OutlineListView({
  bundle,
  selectedNodeId,
  expandedFields,
  onToggleField,
  onSelectNode,
}: OutlineListViewProps) {
  const nodeMap = useMemo(
    () => new Map(bundle.nodes.map((n) => [n.id, n])),
    [bundle.nodes]
  );

  const prereqsByNode = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const e of bundle.edges) {
      if (e.relation === "prerequisite") {
        if (!map.has(e.target)) map.set(e.target, []);
        map.get(e.target)!.push(e.source);
      }
    }
    return map;
  }, [bundle.edges]);

  useEffect(() => {
    if (!selectedNodeId) return;
    const el = document.getElementById(`list-node-${selectedNodeId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [selectedNodeId]);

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
          const isOpen =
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
                  {discNodes.length} topics {isOpen ? "▾" : "▸"}
                </span>
              </button>

              {isOpen && (
                <div
                  className="divide-y border-t"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {discNodes.map((node) => {
                    const isSelected = selectedNodeId === node.id;
                    const prereqs = prereqsByNode.get(node.id) ?? [];

                    return (
                      <div
                        key={node.id}
                        id={`list-node-${node.id}`}
                        onClick={() => onSelectNode(node.id)}
                        className="cursor-pointer px-4 py-3 transition"
                        style={{
                          backgroundColor: isSelected
                            ? "var(--bg-canvas)"
                            : "transparent",
                          borderLeft: isSelected
                            ? `3px solid ${disc.color}`
                            : "3px solid transparent",
                        }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold">
                            {node.title}
                          </h3>
                          <span
                            className="rounded-md border px-2 py-0.5 text-[11px] capitalize"
                            style={{
                              borderColor: "var(--border-subtle)",
                              color: "var(--ink-muted)",
                            }}
                          >
                            {node.difficulty}
                          </span>
                        </div>
                        <p
                          className="mt-1 text-xs leading-relaxed"
                          style={{ color: "var(--ink-muted)" }}
                        >
                          {node.summary}
                        </p>

                        {prereqs.length > 0 && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span
                              className="text-[11px]"
                              style={{ color: "var(--ink-muted)" }}
                            >
                              Prerequisites:
                            </span>
                            {prereqs.map((pid) => (
                              <button
                                key={pid}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectNode(pid);
                                }}
                                className="rounded-md border px-2 py-0.5 text-[11px] transition hover:opacity-80"
                                style={{
                                  backgroundColor: "var(--surface)",
                                  borderColor: "var(--border-subtle)",
                                }}
                              >
                                {nodeMap.get(pid)?.title ?? pid}
                              </button>
                            ))}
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
