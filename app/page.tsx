"use client";

import React, { useEffect, useState } from "react";
import seedData from "@/data/seed.json";
import { KnowledgeGraphBundleSchema } from "@/packages/schema/graph";
import KnowledgeGraph3D, { type ThemeMode } from "@/components/KnowledgeGraph3D";

const validatedBundle = KnowledgeGraphBundleSchema.parse(seedData);

export default function HomePage() {
  const [theme, setTheme] = useState<ThemeMode>("cream");
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "cream" ? "charcoal" : "cream"));
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden">
      {/* Top Minimal Header */}
      <header
        className="pointer-events-auto fixed left-6 right-6 top-5 z-20 flex items-center justify-between rounded-xl border px-5 py-3 shadow-sm backdrop-blur-sm"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div>
          <h1 className="font-textbook text-xl font-semibold tracking-tight">
            Knod
          </h1>
          <p className="text-xs" style={{ color: "var(--ink-muted)" }}>
            Click a discipline to expand subfields · Click a topic to explore connections
          </p>
        </div>

        <div className="flex items-center gap-3">
          {selectedNodeId && (
            <span
              className="hidden rounded-md border px-2.5 py-1 text-xs sm:inline-block"
              style={{
                borderColor: "var(--border-subtle)",
                color: "var(--ink-muted)",
              }}
            >
              Selected: <strong>{selectedNodeId}</strong>
            </span>
          )}
          <button
            onClick={toggleTheme}
            className="rounded-lg border px-3.5 py-1.5 text-xs font-medium transition hover:opacity-85"
            style={{
              backgroundColor: "var(--bg-canvas)",
              color: "var(--ink-primary)",
              borderColor: "var(--border-subtle)",
            }}
          >
            {theme === "cream" ? "Charcoal Theme" : "Cream Theme"}
          </button>
        </div>
      </header>

      {/* 3D Knowledge Graph */}
      <KnowledgeGraph3D
        bundle={validatedBundle}
        theme={theme}
        onSelectNode={setSelectedNodeId}
      />
    </main>
  );
}
