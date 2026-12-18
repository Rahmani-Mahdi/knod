import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { KnowledgeGraphBundleSchema } from "../packages/schema/graph.js";

interface ResourceTarget {
  id: string;
  title: string;
  url: string;
}

const CONCURRENCY = 4;
const DOMAIN_DELAY_MS = 1000;
const TIMEOUT_MS = 8000;
const MAX_ATTEMPTS = 2;

const lastDomainHit = new Map<string, number>();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForDomainSlot(urlStr: string) {
  try {
    const host = new URL(urlStr).hostname;
    const now = Date.now();
    const last = lastDomainHit.get(host) ?? 0;
    const wait = DOMAIN_DELAY_MS - (now - last);
    if (wait > 0) {
      await sleep(wait);
    }
    lastDomainHit.set(host, Date.now());
  } catch {
    // Ignore malformed URLs; fetch will report them as broken
  }
}

async function probeUrl(
  url: string,
  method: "HEAD" | "GET"
): Promise<{ ok: boolean; status: number | "TIMEOUT" | "ERROR" }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method,
      redirect: "follow",
      signal: controller.signal,
      headers: { "User-Agent": "KnodLinkChecker/1.0" },
    });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return { ok: false, status: isAbort ? "TIMEOUT" : "ERROR" };
  } finally {
    clearTimeout(timer);
  }
}

async function checkResource(target: ResourceTarget) {
  let lastStatus: number | "TIMEOUT" | "ERROR" = "ERROR";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    await waitForDomainSlot(target.url);

    let result = await probeUrl(target.url, "HEAD");
    // Some servers reject HEAD (405/403/501) — fall back to GET
    if (!result.ok && result.status !== 404 && result.status !== 410) {
      result = await probeUrl(target.url, "GET");
    }

    lastStatus = result.status;
    if (result.ok) {
      return { ...target, broken: false, status: result.status };
    }

    // Persistent 404/410 or timeout — retry once after a brief pause
    if (attempt < MAX_ATTEMPTS) {
      await sleep(1200);
    }
  }

  const isDead =
    lastStatus === 404 ||
    lastStatus === 410 ||
    lastStatus === "TIMEOUT" ||
    lastStatus === "ERROR";

  return { ...target, broken: isDead, status: lastStatus };
}

async function runPool<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let index = 0;

  async function next() {
    while (index < items.length) {
      const current = index++;
      results[current] = await worker(items[current]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, next));
  return results;
}

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  let targets: ResourceTarget[] = [];
  const supabase =
    supabaseUrl && serviceKey ? createClient(supabaseUrl, serviceKey) : null;

  if (supabase) {
    const { data, error } = await supabase
      .from("resources")
      .select("id, title, url")
      .eq("status", "approved");

    if (error) {
      console.error("Failed to fetch resources from Supabase:", error.message);
      process.exit(1);
    }
    targets = data ?? [];
  } else {
    // Fallback to checking data/seed.json locally
    const seedPath = path.resolve(process.cwd(), "data/seed.json");
    const parsed = KnowledgeGraphBundleSchema.parse(
      JSON.parse(fs.readFileSync(seedPath, "utf-8"))
    );
    targets = parsed.nodes.flatMap((n) =>
      n.resources
        .filter((r) => r.status === "approved")
        .map((r) => ({ id: r.id, title: r.title, url: r.url }))
    );
  }

  console.log(`Checking ${targets.length} active resource URLs...`);
  const results = await runPool(targets, CONCURRENCY, checkResource);

  const broken = results.filter((r) => r.broken);
  const healthy = results.length - broken.length;

  if (supabase && broken.length > 0) {
    const brokenIds = broken.map((b) => b.id);
    const { error } = await supabase
      .from("resources")
      .update({ status: "broken" })
      .in("id", brokenIds);

    if (error) {
      console.error("Failed to mark broken resources:", error.message);
    }
  }

  console.log("\n--- Link-Rot Health Report ---");
  console.log(`Total checked : ${results.length}`);
  console.log(`Healthy       : ${healthy}`);
  console.log(`Flagged broken: ${broken.length}`);
  for (const item of broken) {
    console.log(`  [BROKEN - ${item.status}] ${item.title} (${item.url})`);
  }
}

main();
