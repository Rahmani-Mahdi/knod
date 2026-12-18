import fs from "node:fs";
import path from "node:path";
import { KnowledgeGraphBundleSchema } from "../packages/schema/graph.js";

const seedPath = path.resolve(process.cwd(), "data/seed.json");

try {
  const raw = fs.readFileSync(seedPath, "utf-8");
  const json = JSON.parse(raw);
  const parsed = KnowledgeGraphBundleSchema.safeParse(json);

  if (!parsed.success) {
    console.error("Seed validation failed:");
    for (const issue of parsed.error.issues) {
      console.error(`  - [${issue.path.join(".")}] ${issue.message}`);
    }
    process.exit(1);
  }

  const { disciplines, nodes, edges } = parsed.data;
  console.log(
    `Seed valid! Loaded ${disciplines.length} disciplines, ${nodes.length} nodes, and ${edges.length} edges.`
  );
  process.exit(0);
} catch (err) {
  console.error("Failed to read or parse data/seed.json:", err);
  process.exit(1);
}
