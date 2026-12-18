import { NextResponse } from "next/server";
import { z } from "zod";
import { ResourceTypeSchema } from "@/packages/schema/graph";
import { getSupabaseServerClient } from "@/lib/supabase-server";
import { checkRateLimit } from "@/lib/rate-limit";

const SuggestResourceSchema = z.object({
  nodeId: z.string().min(1),
  title: z.string().min(3).max(160),
  url: z
    .string()
    .url("Must be a valid http/https URL")
    .refine(
      (u) => u.startsWith("http://") || u.startsWith("https://"),
      "URL must start with http:// or https://"
    ),
  type: ResourceTypeSchema,
  difficulty: z.enum(["beginner", "intermediate", "advanced"]).optional(),
});

export async function POST(request: Request) {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Database not configured" },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!checkRateLimit(`suggest:${user.id}`, 10, 60_000)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const json = await request.json().catch(() => null);
  const parsed = SuggestResourceSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid submission", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { nodeId, title, url, type, difficulty } = parsed.data;

  // Duplicate URL check on the same node
  const { data: existing } = await supabase
    .from("resources")
    .select("id")
    .eq("node_id", nodeId)
    .eq("url", url)
    .maybeSingle();

  if (existing) {
    return NextResponse.json(
      { error: "This resource URL has already been submitted for this topic." },
      { status: 409 }
    );
  }

  const { data, error } = await supabase
    .from("resources")
    .insert({
      node_id: nodeId,
      title,
      url,
      type,
      difficulty: difficulty ?? null,
      status: "pending_review",
      submitted_by: user.id,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ resource: data }, { status: 201 });
}
