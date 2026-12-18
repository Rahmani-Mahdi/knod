"use client";

import NodeDetailDrawer from "@/components/NodeDetailDrawer";
import React, { useCallback, useEffect, useState } from "react";
import seedData from "@/data/seed.json";
import { KnowledgeGraphBundleSchema } from "@/packages/schema/graph";
import KnowledgeGraph3D, { type ThemeMode } from "@/components/KnowledgeGraph3D";
import SkillTree2D from "@/components/SkillTree2D";
import OutlineListView from "@/components/OutlineListView";
import SearchBar from "@/components/SearchBar";

const validatedBundle = KnowledgeGraphBundleSchema.parse(seedData);

type ViewMode = "3d" | "tree-up" | "tree-down" | "list";

const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: "3d", label: "3D Space" },
  { id: "tree-up", label: "2D Tree ↑" },
  { id: "tree-down", label: "2D Tree ↓" },
  { id: "list", label: "List" },
];

export default function HomePage() {
  const [theme, setTheme] = useState<ThemeMode>("cream");
  const [viewMode, setViewMode] = useState<ViewMode>("3d");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [expandedFields, setExpandedFields] = useState<Set<string>>(new Set());
  const [expandedTopics, setExpandedTopics] = useState<Set<string>>(new Set());

  // Default mobile viewports (< 768px) to List view
  useEffect(() => {
    if (window.innerWidth < 768) {
      setViewMode("list");
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const handleExpandField = useCallback((disciplineId: string) => {
    setExpandedFields((prev) => {
      const next = new Set(prev);
      next.add(disciplineId);
      return next;
    });
  }, []);

  const handleToggleField = useCallback((disciplineId: string) => {
    setExpandedFields((prev) => {
      const next = new Set(prev);
      if (next.has(disciplineId)) {
        next.delete(disciplineId);
      } else {
        next.add(disciplineId);
      }
      return next;
    });
  }, []);

  const handleExpandTopic = useCallback((topicId: string) => {
    setExpandedTopics((prev) => {
      const next = new Set(prev);
      next.add(topicId);
      return next;
    });
  }, []);

  const handleSelectAndFocus = useCallback((nodeId: string) => {
    setSelectedNodeId(nodeId);
    const node = validatedBundle.nodes.find((n) => n.id === nodeId);
    if (node) {
      setExpandedFields((prev) => {
        const next = new Set(prev);
        next.add(node.disciplineId);
        return next;
      });
      setExpandedTopics((prev) => {
        const next = new Set(prev);
        next.add(node.id);
        return next;
      });
    }
  }, []);

  const handleResetView = useCallback(() => {
    setExpandedFields(new Set());
    setExpandedTopics(new Set());
    setSelectedNodeId(null);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden">
      {/* Top Navigation Header */}
      <header
        className="pointer-events-auto fixed left-3 right-3 top-3 z-30 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 shadow-sm backdrop-blur-sm sm:left-5 sm:right-5 sm:top-4"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {/* Left: Brand */}
        <div className="flex items-center gap-2">
          <h1 className="font-textbook text-lg font-semibold tracking-tight sm:text-xl">
            Knod
          </h1>
        </div>

        {/* Center: Fuzzy Search Bar */}
        <div className="order-3 w-full md:order-2 md:w-auto md:flex-1 md:px-4">
          <div className="mx-auto flex justify-center">
            <SearchBar
              bundle={validatedBundle}
              onSelectResult={handleSelectAndFocus}
            />
          </div>
        </div>

        {/* Right: Layout Mode Switcher & Theme Toggle */}
        <div className="order-2 flex flex-wrap items-center gap-1.5 md:order-3">
          <div
            className="flex items-center rounded-lg border p-0.5"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            {VIEW_MODES.map((mode) => {
              const active = viewMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setViewMode(mode.id)}
                  className="rounded-md px-2 py-1 text-xs font-medium transition"
                  style={{
                    backgroundColor: active ? "var(--ink-primary)" : "transparent",
                    color: active ? "var(--bg-canvas)" : "var(--ink-primary)",
                  }}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() =>
              setTheme((prev) => (prev === "cream" ? "charcoal" : "cream"))
            }
            className="rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:opacity-85"
            style={{
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-primary)",
              borderColor: "var(--border-subtle)",
            }}
          >
            {theme === "cream" ? "Charcoal" : "Cream"}
          </button>
        </div>
      </header>

      {/* Active View */}
      {viewMode === "3d" && (
        <KnowledgeGraph3D
          bundle={validatedBundle}
          theme={theme}
          selectedNodeId={selectedNodeId}
          expandedFields={expandedFields}
          expandedTopics={expandedTopics}
          onSelectNode={setSelectedNodeId}
          onExpandField={handleExpandField}
          onExpandTopic={handleExpandTopic}
          onResetView={handleResetView}
        />
      )}

      {viewMode === "tree-up" && (
        <SkillTree2D
          bundle={validatedBundle}
          direction="upward"
          selectedNodeId={selectedNodeId}
          expandedTopics={expandedTopics}
          onSelectNode={handleSelectAndFocus}
          onResetView={handleResetView}
        />
      )}

      {viewMode === "tree-down" && (
        <SkillTree2D
          bundle={validatedBundle}
          direction="downward"
          selectedNodeId={selectedNodeId}
          expandedTopics={expandedTopics}
          onSelectNode={handleSelectAndFocus}
          onResetView={handleResetView}
        />
      )}

      {viewMode === "list" && (
        <OutlineListView
          bundle={validatedBundle}
          selectedNodeId={selectedNodeId}
          expandedFields={expandedFields}
          onToggleField={handleToggleField}
          onSelectNode={handleSelectAndFocus}
        />
      )}
      {/* Node Detail Slide-Over Drawer */}
      <NodeDetailDrawer
        bundle={validatedBundle}
        selectedNodeId={selectedNodeId}
        onSelectNode={handleSelectAndFocus}
        onClose={() => setSelectedNodeId(null)}
      />
    </main>
  );
}
