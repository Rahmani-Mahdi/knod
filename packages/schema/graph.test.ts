import { describe, it, expect } from "vitest";
import { KnowledgeGraphBundleSchema } from "./graph.js";

const baseBundle = {
  version: "1.0.0",
  generatedAt: "2026-12-18T00:00:00.000Z",
  disciplines: [
    {
      id: "physics",
      name: "Physics",
      color: "#5A8FF3",
      description: "Study of matter, energy, and fundamental forces.",
    },
  ],
  nodes: [
    {
      id: "phys-qm",
      title: "Quantum Mechanics",
      disciplineId: "physics",
      summary: "Wavefunctions, operators, and quantum states.",
      difficulty: "intermediate",
      resources: [
        {
          id: "res-1",
          title: "MIT OCW Quantum Physics",
          url: "https://ocw.mit.edu",
          type: "course",
          status: "approved",
          upvotes: 10,
        },
      ],
    },
    {
      id: "phys-qfc",
      title: "Quantum Feedback Control",
      disciplineId: "physics",
      summary: "Real-time measurement and active control of quantum systems.",
      difficulty: "advanced",
      resources: [],
    },
  ],
  edges: [{ source: "phys-qm", target: "phys-qfc", relation: "prerequisite" }],
};

describe("KnowledgeGraphBundleSchema", () => {
  it("accepts a valid knowledge graph bundle", () => {
    const result = KnowledgeGraphBundleSchema.safeParse(baseBundle);
    expect(result.success).toBe(true);
  });

  it("rejects orphan edges referencing non-existent node IDs", () => {
    const invalid = {
      ...baseBundle,
      edges: [{ source: "phys-qm", target: "ghost-node", relation: "prerequisite" }],
    };
    const result = KnowledgeGraphBundleSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("rejects duplicate node IDs", () => {
    const invalid = {
      ...baseBundle,
      nodes: [...baseBundle.nodes, baseBundle.nodes[0]],
    };
    const result = KnowledgeGraphBundleSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });

  it("rejects invalid resource URLs", () => {
    const invalid = {
      ...baseBundle,
      nodes: [
        {
          ...baseBundle.nodes[0],
          resources: [
            {
              id: "bad-url",
              title: "Broken Link",
              url: "not-a-valid-url",
              type: "article",
            },
          ],
        },
      ],
      edges: [],
    };
    const result = KnowledgeGraphBundleSchema.safeParse(invalid);
    expect(result.success).toBe(false);
  });
});
