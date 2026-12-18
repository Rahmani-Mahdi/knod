import { describe, it, expect } from "vitest";
import { KnowledgeGraphBundleSchema, type KnowledgeGraphBundle } from "./graph.js";
import { extractSubgraph, formatStudyPackMarkdown } from "./exporter.js";

const sampleGraph: KnowledgeGraphBundle = {
  version: "1.0.0",
  generatedAt: "2026-12-18T00:00:00.000Z",
  disciplines: [
    { id: "math", name: "Mathematics", color: "#F59E0B", description: "Math" },
    { id: "phys", name: "Physics", color: "#5A8FF3", description: "Physics" },
  ],
  nodes: [
    {
      id: "a",
      title: "Linear Algebra",
      disciplineId: "math",
      summary: "Vectors and matrices.",
      difficulty: "beginner",
      resources: [
        {
          id: "r1",
          title: "3Blue1Brown",
          url: "https://www.3blue1brown.com",
          type: "video",
          status: "approved",
          upvotes: 12,
        },
      ],
    },
    {
      id: "b",
      title: "Quantum Mechanics",
      disciplineId: "phys",
      summary: "Wavefunctions and operators.",
      difficulty: "intermediate",
      resources: [],
    },
    {
      id: "c",
      title: "Quantum Feedback",
      disciplineId: "phys",
      summary: "Closed-loop quantum control.",
      difficulty: "advanced",
      resources: [],
    },
    {
      id: "unrelated",
      title: "Unrelated Topic",
      disciplineId: "math",
      summary: "Should not appear in the exported branch.",
      difficulty: "beginner",
      resources: [],
    },
  ],
  edges: [
    { source: "a", target: "b", relation: "prerequisite" },
    { source: "b", target: "c", relation: "prerequisite" },
  ],
};

describe("extractSubgraph & formatStudyPackMarkdown", () => {
  it("extracts root, ancestors, and descendants while excluding unrelated nodes", () => {
    const sub = extractSubgraph(sampleGraph, "b");
    const ids = sub.nodes.map((n) => n.id);
    expect(ids).toEqual(expect.arrayContaining(["a", "b", "c"]));
    expect(ids).not.toContain("unrelated");
    expect(sub.edges).toHaveLength(2);
  });

  it("produces a valid KnowledgeGraphBundle that passes Zod validation", () => {
    const sub = extractSubgraph(sampleGraph, "b");
    const parsed = KnowledgeGraphBundleSchema.safeParse(sub);
    expect(parsed.success).toBe(true);
  });

  it("handles cyclic graphs gracefully without infinite loops", () => {
    const cyclicGraph: KnowledgeGraphBundle = {
      ...sampleGraph,
      edges: [
        { source: "a", target: "b", relation: "prerequisite" },
        { source: "b", target: "c", relation: "prerequisite" },
        { source: "c", target: "a", relation: "prerequisite" }, // cycle!
      ],
    };

    const sub = extractSubgraph(cyclicGraph, "b");
    expect(sub.nodes.map((n) => n.id)).toHaveLength(3);
    expect(KnowledgeGraphBundleSchema.safeParse(sub).success).toBe(true);
  });

  it("formats a clean Markdown study pack with checklists and resource links", () => {
    const sub = extractSubgraph(sampleGraph, "b");
    const md = formatStudyPackMarkdown(sub, "b");
    expect(md).toContain("# Knod Study Pack: Quantum Mechanics");
    expect(md).toContain("## Prerequisite Checklist");
    expect(md).toContain("- [ ] **Linear Algebra**");
    expect(md).toContain("[3Blue1Brown](https://www.3blue1brown.com)");
    expect(md).toContain("### Quantum Feedback");
  });
});
