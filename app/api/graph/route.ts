import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import seedData from "@/data/seed.json";
import { KnowledgeGraphBundleSchema } from "@/packages/schema/graph";
import { getSupabaseServerClient } from "@/lib/supabase-server";

export async function GET(request: Request) {
  let payload = KnowledgeGraphBundleSchema.parse(seedData);

  const supabase = await getSupabaseServerClient();
  if (supabase) {
    const [discRes, nodeRes, edgeRes, resRes] = await Promise.all([
      supabase.from("disciplines").select("*"),
      supabase.from("nodes").select("*"),
      supabase.from("edges").select("*"),
      supabase.from("resources").select("*").eq("status", "approved"),
    ]);

    if (
      !discRes.error &&
      !nodeRes.error &&
      !edgeRes.error &&
      !resRes.error &&
      discRes.data.length > 0 &&
      nodeRes.data.length > 0
    ) {
      const resourcesByNode = new Map<string, typeof resRes.data>();
      for (const r of resRes.data) {
        const list = resourcesByNode.get(r.node_id) ?? [];
        list.push(r);
        resourcesByNode.set(r.node_id, list);
      }

      payload = KnowledgeGraphBundleSchema.parse({
        version: "1.0.0",
        generatedAt: new Date().toISOString(),
        disciplines: discRes.data,
        nodes: nodeRes.data.map((n) => ({
          id: n.id,
          title: n.title,
          disciplineId: n.discipline_id,
          summary: n.summary,
          difficulty: n.difficulty,
          resources: (resourcesByNode.get(n.id) ?? []).map((r) => ({
            id: r.id,
            title: r.title,
            url: r.url,
            type: r.type,
            difficulty: r.difficulty ?? undefined,
            status: r.status,
            upvotes: r.upvotes,
          })),
        })),
        edges: edgeRes.data.map((e) => ({
          source: e.source,
          target: e.target,
          relation: e.relation,
        })),
      });
    }
  }

  const body = JSON.stringify(payload);
  const etag = `"${createHash("sha256").update(body).digest("hex").slice(0, 16)}"`;

  if (request.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      },
    });
  }

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      ETag: etag,
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
    },
  });
}
