import type { KnowledgeGraphBundle, GraphNode } from "./graph.js";

export interface ExtractSubgraphOptions {
  includeAncestors?: boolean;
  includeDescendants?: boolean;
  includeRelated?: boolean;
  maxDepth?: number;
}

export function extractSubgraph(
  graph: KnowledgeGraphBundle,
  rootNodeId: string,
  options: ExtractSubgraphOptions = {}
): KnowledgeGraphBundle {
  const {
    includeAncestors = true,
    includeDescendants = true,
    includeRelated = false,
    maxDepth = Infinity,
  } = options;

  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  if (!nodeMap.has(rootNodeId)) {
    throw new Error(`Root node "${rootNodeId}" not found in graph.`);
  }

  // Build adjacency lists for prerequisites and related edges
  const prereqsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  const relatedOf = new Map<string, string[]>();

  for (const edge of graph.edges) {
    if (edge.relation === "prerequisite") {
      if (!prereqsOf.has(edge.target)) prereqsOf.set(edge.target, []);
      prereqsOf.get(edge.target)!.push(edge.source);

      if (!childrenOf.has(edge.source)) childrenOf.set(edge.source, []);
      childrenOf.get(edge.source)!.push(edge.target);
    } else if (edge.relation === "related") {
      if (!relatedOf.has(edge.source)) relatedOf.set(edge.source, []);
      relatedOf.get(edge.source)!.push(edge.target);

      if (!relatedOf.has(edge.target)) relatedOf.set(edge.target, []);
      relatedOf.get(edge.target)!.push(edge.source);
    }
  }

  const collectedIds = new Set<string>([rootNodeId]);

  const traverse = (
    startId: string,
    adj: Map<string, string[]>,
    limit: number
  ) => {
    const visited = new Set<string>([startId]);
    const queue: { id: string; depth: number }[] = [{ id: startId, depth: 0 }];

    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current.depth >= limit) continue;

      const neighbors = adj.get(current.id) ?? [];
      for (const nextId of neighbors) {
        if (!visited.has(nextId) && nodeMap.has(nextId)) {
          visited.add(nextId);
          collectedIds.add(nextId);
          queue.push({ id: nextId, depth: current.depth + 1 });
        }
      }
    }
  };

  if (includeAncestors) {
    traverse(rootNodeId, prereqsOf, maxDepth);
  }
  if (includeDescendants) {
    traverse(rootNodeId, childrenOf, maxDepth);
  }
  if (includeRelated) {
    traverse(rootNodeId, relatedOf, 1);
  }

  const nodes = graph.nodes.filter((n) => collectedIds.has(n.id));
  const usedDisciplineIds = new Set(nodes.map((n) => n.disciplineId));
  const disciplines = graph.disciplines.filter((d) =>
    usedDisciplineIds.has(d.id)
  );
  const edges = graph.edges.filter(
    (e) => collectedIds.has(e.source) && collectedIds.has(e.target)
  );

  return {
    version: graph.version,
    generatedAt: new Date().toISOString(),
    disciplines,
    nodes,
    edges,
  };
}

export function formatStudyPackMarkdown(
  subgraph: KnowledgeGraphBundle,
  rootNodeId: string
): string {
  const nodeMap = new Map(subgraph.nodes.map((n) => [n.id, n]));
  const discMap = new Map(subgraph.disciplines.map((d) => [d.id, d.name]));
  const root = nodeMap.get(rootNodeId);

  if (!root) {
    throw new Error(`Root node "${rootNodeId}" not found in subgraph.`);
  }

  const prereqIds = new Set<string>();
  const descendantIds = new Set<string>();

  // Classify nodes relative to the root
  const queueUp = [rootNodeId];
  while (queueUp.length > 0) {
    const curr = queueUp.shift()!;
    for (const e of subgraph.edges) {
      if (e.relation === "prerequisite" && e.target === curr && !prereqIds.has(e.source)) {
        prereqIds.add(e.source);
        queueUp.push(e.source);
      }
    }
  }

  const queueDown = [rootNodeId];
  while (queueDown.length > 0) {
    const curr = queueDown.shift()!;
    for (const e of subgraph.edges) {
      if (e.relation === "prerequisite" && e.source === curr && !descendantIds.has(e.target)) {
        descendantIds.add(e.target);
        queueDown.push(e.target);
      }
    }
  }

  const formatNodeSection = (node: GraphNode): string => {
    const discName = discMap.get(node.disciplineId) ?? node.disciplineId;
    const lines: string[] = [
      `### ${node.title}`,
      `**Discipline:** ${discName} | **Difficulty:** ${node.difficulty}`,
      "",
      node.summary,
      "",
    ];

    if (node.resources.length > 0) {
      lines.push("**Curated Resources:**");
      for (const res of node.resources) {
        lines.push(`- [${res.title}](${res.url}) *(${res.type}, ▲ ${res.upvotes})*`);
      }
      lines.push("");
    }

    return lines.join("\n");
  };

  const md: string[] = [
    `# Knod Study Pack: ${root.title}`,
    "",
    `> Exported on ${new Date().toISOString().split("T")[0]} · ${subgraph.nodes.length} topics included`,
    "",
    "## Focus Topic",
    "",
    formatNodeSection(root),
  ];

  // Prerequisite Checklist
  const prereqNodes = subgraph.nodes.filter((n) => prereqIds.has(n.id));
  if (prereqNodes.length > 0) {
    md.push("## Prerequisite Checklist", "");
    for (const p of prereqNodes) {
      md.push(`- [ ] **${p.title}** *(${p.difficulty})* — ${p.summary}`);
    }
    md.push("", "## Prerequisite Details", "");
    for (const p of prereqNodes) {
      md.push(formatNodeSection(p));
    }
  }

  // Next / Descendant Topics
  const descendantNodes = subgraph.nodes.filter((n) => descendantIds.has(n.id));
  if (descendantNodes.length > 0) {
    md.push("## Next Topics & Extensions", "");
    for (const d of descendantNodes) {
      md.push(formatNodeSection(d));
    }
  }

  return md.join("\n").trim() + "\n";
}
