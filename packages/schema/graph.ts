import { z } from "zod";

export const ResourceTypeSchema = z.enum([
  "article",
  "video",
  "course",
  "paper",
  "book",
  "interactive",
  "documentation",
]);

export const ResourceStatusSchema = z.enum([
  "approved",
  "pending_review",
  "broken",
]);

export const ResourceSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  url: z.string().url("Resource URL must be a valid http/https URL"),
  type: ResourceTypeSchema,
  difficulty: z.enum(["beginner", "intermediate", "advanced"]).optional(),
  status: ResourceStatusSchema.default("approved"),
  upvotes: z.number().int().min(0).default(0),
});


export const DisciplineSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Color must be a 6-digit hex code"),
  description: z.string().min(1),
});

export const GraphNodeSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  disciplineId: z.string().min(1),
  summary: z.string().min(10),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]),
  resources: z.array(ResourceSchema).default([]),
});

export const GraphEdgeSchema = z.object({
  source: z.string().min(1),
  target: z.string().min(1),
  relation: z.enum(["prerequisite", "related"]).default("prerequisite"),
  weight: z.number().min(0.1).max(1.0).optional(),
});

export const KnowledgeGraphBundleSchema = z
  .object({
    version: z.string().min(1),
    generatedAt: z.string().datetime(),
    disciplines: z.array(DisciplineSchema).min(1),
    nodes: z.array(GraphNodeSchema).min(1),
    edges: z.array(GraphEdgeSchema),
  })
  .superRefine((data, ctx) => {
    // 1. Check for duplicate discipline IDs
    const disciplineIds = new Set<string>();
    data.disciplines.forEach((d, idx) => {
      if (disciplineIds.has(d.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["disciplines", idx, "id"],
          message: `Duplicate discipline ID: "${d.id}"`,
        });
      }
      disciplineIds.add(d.id);
    });

    // 2. Check for duplicate node IDs & valid discipline references
    const nodeIds = new Set<string>();
    data.nodes.forEach((n, idx) => {
      if (nodeIds.has(n.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["nodes", idx, "id"],
          message: `Duplicate node ID: "${n.id}"`,
        });
      }
      nodeIds.add(n.id);

      if (!disciplineIds.has(n.disciplineId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["nodes", idx, "disciplineId"],
          message: `Node "${n.id}" references unknown discipline "${n.disciplineId}"`,
        });
      }
    });

    // 3. Check for orphan edges & self-loops
    data.edges.forEach((e, idx) => {
      if (!nodeIds.has(e.source)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["edges", idx, "source"],
          message: `Orphan edge: source node "${e.source}" does not exist`,
        });
      }
      if (!nodeIds.has(e.target)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["edges", idx, "target"],
          message: `Orphan edge: target node "${e.target}" does not exist`,
        });
      }
      if (e.source === e.target) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["edges", idx],
          message: `Self-loop detected on node "${e.source}"`,
        });
      }
    });
  });

export type ResourceType = z.infer<typeof ResourceTypeSchema>;
export type ResourceStatus = z.infer<typeof ResourceStatusSchema>;
export type Resource = z.infer<typeof ResourceSchema>;
export type Discipline = z.infer<typeof DisciplineSchema>;
export type GraphNode = z.infer<typeof GraphNodeSchema>;
export type GraphEdge = z.infer<typeof GraphEdgeSchema>;
export type KnowledgeGraphBundle = z.infer<typeof KnowledgeGraphBundleSchema>;
