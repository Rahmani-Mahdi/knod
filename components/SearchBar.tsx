"use client";

import React, { useMemo, useRef, useState } from "react";
import Fuse from "fuse.js";
import type { KnowledgeGraphBundle } from "@/packages/schema/graph";

interface SearchItem {
  id: string;
  title: string;
  summary: string;
  disciplineName: string;
  disciplineColor: string;
  difficulty: string;
}

interface SearchBarProps {
  bundle: KnowledgeGraphBundle;
  onSelectResult: (nodeId: string) => void;
}

export default function SearchBar({ bundle, onSelectResult }: SearchBarProps) {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const items: SearchItem[] = useMemo(() => {
    const discMap = new Map(bundle.disciplines.map((d) => [d.id, d]));
    return bundle.nodes.map((node) => {
      const disc = discMap.get(node.disciplineId);
      return {
        id: node.id,
        title: node.title,
        summary: node.summary,
        disciplineName: disc?.name ?? node.disciplineId,
        disciplineColor: disc?.color ?? "#5A8FF3",
        difficulty: node.difficulty,
      };
    });
  }, [bundle]);

  const fuse = useMemo(
    () =>
      new Fuse(items, {
        keys: [
          { name: "title", weight: 0.5 },
          { name: "summary", weight: 0.25 },
          { name: "disciplineName", weight: 0.15 },
          { name: "difficulty", weight: 0.1 },
        ],
        threshold: 0.35,
        ignoreLocation: true,
      }),
    [items]
  );

  const results = useMemo(() => {
    if (!query.trim()) return [];
    return fuse.search(query).slice(0, 7).map((r) => r.item);
  }, [fuse, query]);

  const handleChoose = (id: string) => {
    onSelectResult(id);
    setQuery("");
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <input
        type="text"
        value={query}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setTimeout(() => setIsOpen(false), 150)}
        onChange={(e) => {
          setQuery(e.target.value);
          setIsOpen(true);
        }}
        placeholder="Search topics, concepts, or fields..."
        aria-label="Search knowledge graph"
        className="w-full rounded-lg border px-3.5 py-1.5 text-sm outline-none transition"
        style={{
          backgroundColor: "var(--bg-canvas)",
          color: "var(--ink-primary)",
          borderColor: "var(--border-subtle)",
        }}
      />

      {isOpen && query.trim().length > 0 && (
        <div
          className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-72 overflow-y-auto rounded-xl border shadow-lg"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {results.length === 0 ? (
            <div
              className="px-4 py-3 text-xs"
              style={{ color: "var(--ink-muted)" }}
            >
              No matching topics found.
            </div>
          ) : (
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                onMouseDown={() => handleChoose(item.id)}
                className="flex w-full items-start justify-between gap-3 border-b px-4 py-2.5 text-left transition last:border-b-0 hover:opacity-80"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">
                    {item.title}
                  </div>
                  <div
                    className="truncate text-xs"
                    style={{ color: "var(--ink-muted)" }}
                  >
                    {item.summary}
                  </div>
                </div>
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium text-white"
                  style={{ backgroundColor: item.disciplineColor }}
                >
                  {item.disciplineName}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
