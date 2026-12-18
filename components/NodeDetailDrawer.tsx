"use client";

import React, { useEffect, useMemo, useState } from "react";
import ImpactGraphModal from "@/components/ImpactGraphModal";
import {
  extractSubgraph,
  formatStudyPackMarkdown,
} from "@/packages/schema/exporter";
import type {
  KnowledgeGraphBundle,
  GraphNode,
  Resource,
} from "@/packages/schema/graph";

type DifficultyFilter = "all" | "beginner" | "intermediate" | "advanced";

interface NodeDetailDrawerProps {
  bundle: KnowledgeGraphBundle;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  onClose: () => void;
}

const DIFFICULTIES: { id: DifficultyFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "beginner", label: "Beginner" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
];

export default function NodeDetailDrawer({
  bundle,
  selectedNodeId,
  onSelectNode,
  onClose,
}: NodeDetailDrawerProps) {
  const [difficultyFilter, setDifficultyFilter] =
    useState<DifficultyFilter>("all");
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [impactModalOpen, setImpactModalOpen] = useState(false);

  // Reset filter and menus whenever the user switches to a different node
  useEffect(() => {
    setDifficultyFilter("all");
    setDownloadMenuOpen(false);
    setImpactModalOpen(false);
  }, [selectedNodeId]);

  // Close drawer on Escape key (only if the impact modal isn't open)
  useEffect(() => {
    if (!selectedNodeId || impactModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedNodeId, impactModalOpen, onClose]);

  const nodeMap = useMemo(
    () => new Map(bundle.nodes.map((n) => [n.id, n])),
    [bundle.nodes]
  );

  const disciplineMap = useMemo(
    () => new Map(bundle.disciplines.map((d) => [d.id, d])),
    [bundle.disciplines]
  );

  const node: GraphNode | undefined = selectedNodeId
    ? nodeMap.get(selectedNodeId)
    : undefined;

  const { prerequisites, nextTopics, relatedTopics } = useMemo(() => {
    if (!node) {
      return { prerequisites: [], nextTopics: [], relatedTopics: [] };
    }
    const prereqs: GraphNode[] = [];
    const next: GraphNode[] = [];
    const related: GraphNode[] = [];

    for (const edge of bundle.edges) {
      if (edge.relation === "prerequisite") {
        if (edge.target === node.id) {
          const src = nodeMap.get(edge.source);
          if (src) prereqs.push(src);
        } else if (edge.source === node.id) {
          const tgt = nodeMap.get(edge.target);
          if (tgt) next.push(tgt);
        }
      } else if (edge.relation === "related") {
        if (edge.source === node.id) {
          const tgt = nodeMap.get(edge.target);
          if (tgt) related.push(tgt);
        } else if (edge.target === node.id) {
          const src = nodeMap.get(edge.source);
          if (src) related.push(src);
        }
      }
    }

    return {
      prerequisites: prereqs,
      nextTopics: next,
      relatedTopics: related,
    };
  }, [bundle.edges, node, nodeMap]);

  // Filter resources by difficulty and group by format (type)
  const groupedResources = useMemo(() => {
    if (!node) return new Map<string, Resource[]>();

    const filtered = node.resources.filter((res) => {
      if (difficultyFilter === "all") return true;
      const effectiveDifficulty = res.difficulty ?? node.difficulty;
      return effectiveDifficulty === difficultyFilter;
    });

    const groups = new Map<string, Resource[]>();
    for (const res of filtered) {
      const list = groups.get(res.type) ?? [];
      list.push(res);
      groups.set(res.type, list);
    }

    for (const list of groups.values()) {
      list.sort((a, b) => b.upvotes - a.upvotes);
    }

    return groups;
  }, [node, difficultyFilter]);

  const triggerDownload = (
    filename: string,
    content: string,
    mimeType: string
  ) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setDownloadMenuOpen(false);
  };

  const handleDownloadJSON = () => {
    if (!node) return;
    const sub = extractSubgraph(bundle, node.id);
    triggerDownload(
      `knod-${node.id}.json`,
      JSON.stringify(sub, null, 2),
      "application/json"
    );
  };

  const handleDownloadMarkdown = () => {
    if (!node) return;
    const sub = extractSubgraph(bundle, node.id);
    const md = formatStudyPackMarkdown(sub, node.id);
    triggerDownload(`knod-${node.id}.md`, md, "text/markdown;charset=utf-8");
  };

  // Only open for topic nodes (ignore top-level "field:*" clicks)
  if (!node) return null;

  const discipline = disciplineMap.get(node.disciplineId);
  const outgoingImpactCount = bundle.edges.filter(
    (e) => e.source === node.id
  ).length;

  return (
    <>
      <aside
        role="dialog"
        aria-label={`${node.title} details`}
        className="fixed bottom-5 left-4 top-20 z-30 flex w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border shadow-2xl transition-all"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border-subtle)",
          color: "var(--ink-primary)",
        }}
      >
        {/* Header */}
        <div
          className="flex items-start justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              {discipline && (
                <span
                  className="rounded-full px-2.5 py-0.5 text-[11px] font-medium text-white"
                  style={{ backgroundColor: discipline.color }}
                >
                  {discipline.name}
                </span>
              )}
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
            <h2 className="font-textbook text-xl font-semibold leading-snug">
              {node.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="rounded-lg border px-2.5 py-1 text-xs font-medium transition hover:opacity-80"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            ✕ Esc
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {/* Summary */}
          <section>
            <h3
              className="mb-1.5 text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--ink-muted)" }}
            >
              Overview
            </h3>
            <p className="text-sm leading-relaxed">{node.summary}</p>
          </section>

          {/* Prerequisites */}
          <section>
            <h3
              className="mb-2 text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--ink-muted)" }}
            >
              Prerequisites ({prerequisites.length})
            </h3>
            {prerequisites.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
                Foundational topic — no prerequisites required.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {prerequisites.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectNode(p.id)}
                    className="rounded-lg border px-2.5 py-1 text-xs font-medium transition hover:opacity-80"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    ← {p.title}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Next Topics */}
          <section>
            <h3
              className="mb-2 text-xs font-semibold uppercase tracking-wider"
              style={{ color: "var(--ink-muted)" }}
            >
              Next Topics ({nextTopics.length})
            </h3>
            {nextTopics.length === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
                Leaf topic in the current roadmap.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {nextTopics.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => onSelectNode(n.id)}
                    className="rounded-lg border px-2.5 py-1 text-xs font-medium transition hover:opacity-80"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    {n.title} →
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Related Topics (if any) */}
          {relatedTopics.length > 0 && (
            <section>
              <h3
                className="mb-2 text-xs font-semibold uppercase tracking-wider"
                style={{ color: "var(--ink-muted)" }}
              >
                Related Topics ({relatedTopics.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                {relatedTopics.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onSelectNode(r.id)}
                    className="rounded-lg border border-dashed px-2.5 py-1 text-xs font-medium transition hover:opacity-80"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    {r.title}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Curated Resources */}
          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3
                className="text-xs font-semibold uppercase tracking-wider"
                style={{ color: "var(--ink-muted)" }}
              >
                Curated Resources ({node.resources.length})
              </h3>

              {/* Difficulty Filter Pills */}
              <div className="flex items-center gap-1">
                {DIFFICULTIES.map((d) => {
                  const active = difficultyFilter === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setDifficultyFilter(d.id)}
                      className="rounded-md border px-2 py-0.5 text-[11px] font-medium transition"
                      style={{
                        backgroundColor: active
                          ? "var(--ink-primary)"
                          : "var(--bg-canvas)",
                        color: active
                          ? "var(--bg-canvas)"
                          : "var(--ink-primary)",
                        borderColor: "var(--border-subtle)",
                      }}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {groupedResources.size === 0 ? (
              <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
                No resources match this difficulty filter yet.
              </p>
            ) : (
              <div className="space-y-4">
                {Array.from(groupedResources.entries()).map(
                  ([format, items]) => (
                    <div key={format}>
                      <h4
                        className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide"
                        style={{ color: "var(--ink-muted)" }}
                      >
                        {format}
                      </h4>
                      <div className="space-y-2">
                        {items.map((res) => {
                          const isBroken = res.status === "broken";
                          return (
                            <a
                              key={res.id}
                              href={res.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-sm transition hover:opacity-80"
                              style={{
                                backgroundColor: "var(--bg-canvas)",
                                borderColor: isBroken
                                  ? "#DC2626"
                                  : "var(--border-subtle)",
                                opacity: isBroken ? 0.65 : 1,
                              }}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`truncate font-medium ${
                                      isBroken ? "line-through" : ""
                                    }`}
                                  >
                                    {res.title}
                                  </span>
                                  {isBroken ? (
                                    <span className="shrink-0 rounded bg-red-600/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-600">
                                      Broken Link
                                    </span>
                                  ) : (
                                    <span
                                      aria-hidden="true"
                                      className="text-xs"
                                      style={{ color: "var(--ink-muted)" }}
                                    >
                                      ↗
                                    </span>
                                  )}
                                </div>
                                <div
                                  className="truncate text-[11px]"
                                  style={{ color: "var(--ink-muted)" }}
                                >
                                  {res.url}
                                </div>
                              </div>

                              <span
                                className="shrink-0 rounded-md border px-2 py-0.5 text-xs font-medium"
                                style={{
                                  borderColor: "var(--border-subtle)",
                                  color: "var(--ink-muted)",
                                }}
                              >
                                ▲ {res.upvotes}
                              </span>
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
          </section>
        </div>

        {/* Footer: Impact Graph & Download Offline Menu */}
        <div
          className="relative border-t px-5 py-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          {/* View Impact / Downstream Graph Button */}
          <button
            type="button"
            onClick={() => setImpactModalOpen(true)}
            disabled={outgoingImpactCount === 0}
            className="mb-2 flex w-full items-center justify-between rounded-lg border px-3.5 py-2 text-xs font-semibold transition hover:opacity-85 disabled:opacity-45"
            style={{
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-primary)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <span>↑ View Impact / Downstream Graph</span>
            <span
              className="rounded-full px-2 py-0.5 text-[11px]"
              style={{
                backgroundColor: "var(--surface)",
                color: "var(--ink-muted)",
              }}
            >
              {outgoingImpactCount}
            </span>
          </button>

          {/* Download Offline Study Pack Button */}
          <button
            type="button"
            onClick={() => setDownloadMenuOpen((prev) => !prev)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition hover:opacity-85"
            style={{
              backgroundColor: "var(--ink-primary)",
              color: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <span>⬇ Download Offline Study Pack</span>
            <span>{downloadMenuOpen ? "▾" : "▴"}</span>
          </button>

          {downloadMenuOpen && (
            <div
              className="absolute bottom-full left-5 right-5 mb-2 overflow-hidden rounded-xl border shadow-lg"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <button
                type="button"
                onClick={handleDownloadJSON}
                className="flex w-full flex-col border-b px-4 py-2.5 text-left transition hover:opacity-80"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <span className="text-xs font-semibold">
                  JSON Bundle (.json)
                </span>
                <span
                  className="text-[11px]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Valid KnowledgeGraphBundle for this topic branch
                </span>
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="flex w-full flex-col px-4 py-2.5 text-left transition hover:opacity-80"
              >
                <span className="text-xs font-semibold">
                  Markdown Study Pack (.md)
                </span>
                <span
                  className="text-[11px]"
                  style={{ color: "var(--ink-muted)" }}
                >
                  Obsidian-ready notes, checklists & resource links
                </span>
              </button>
            </div>
          )}
        </div>
      </aside>

      {impactModalOpen && (
        <ImpactGraphModal
          bundle={bundle}
          rootNodeId={node.id}
          onSelectTarget={onSelectNode}
          onClose={() => setImpactModalOpen(false)}
        />
      )}
    </>
  );
}
