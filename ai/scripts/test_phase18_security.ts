import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { getFunctionName } from "convex/server";
import { analyzeMaterial, generateUpcycling } from "../../convex/ai";
import * as internalHandlers from "../../convex/aiInternal";
import { sha256Hex } from "../../convex/lib/security";
import { evaluateListingSafety, PROHIBITED_MATERIALS } from "../../convex/lib/rules";
import { materialModelVersion } from "../../src/lib/materials";

type Row = Record<string, unknown>;
type Registered = { _handler: (ctx: unknown, args: unknown) => Promise<unknown> };
const out = "ai/experiments/phase18-final-validation-v1/security_regressions.json";
const token = "synthetic-phase18-session-token-not-a-real-credential";
const clientResult = { status: "completed", modelVersion: materialModelVersion, predictedCategory: "textile", confidence: .96,
  scores: ["organic", "paper", "plastic", "textile", "wood"].map((category) => ({ category, confidence: category === "textile" ? .96 : .01 })),
  provider: "wasm", inferenceMs: 10, analyzedAt: Date.now() };

function listing(id = "listing-A", sellerId = "user-A", patch: Row = {}): Row {
  return { _id: id, sellerId, category: "plastik", jenisBahan: "Synthetic plastic fixture", condition: "kering", cleanliness: "bersih",
    quantity: 2, stock: 2, unit: "kg", photoIds: ["photo-A"], photoUrls: [], description: "Synthetic QA only",
    declaredFreeOfProhibited: true, blacklistChecklist: Object.fromEntries(PROHIBITED_MATERIALS.map(({ key }) => [key, "tidak_ada"])),
    status: "terbit", safetyDecision: "lolos_awal", expiresAt: Date.now() + 3600000, ...patch };
}

async function fixture(rows: Row[] = [listing()]) {
  const tables: Record<string, Map<string, Row>> = { users: new Map([["user-A", { _id: "user-A", role: "seller", status: "active" }]]),
    sessions: new Map([["session-A", { _id: "session-A", userId: "user-A", tokenHash: await sha256Hex(token), expiresAt: Date.now() + 3600000 }]]),
    listings: new Map(rows.map((row) => [String(row._id), structuredClone(row)])), aiUsage: new Map() };
  let listingWrites = 0;
  const db = {
    get: async (table: string, id: string) => tables[table]?.get(id) ?? null,
    patch: async (table: string, id: string, patch: Row) => {
      const row = tables[table]?.get(id); assert.ok(row, "Mock patch must target an existing record");
      Object.assign(row, structuredClone(patch)); if (table === "listings") listingWrites++;
    },
    insert: async (table: string, row: Row) => { const id = `${table}-${tables[table].size+1}`; tables[table].set(id, { ...row, _id: id }); return id; },
    query: (table: string) => {
      const filters: [string, unknown][] = [];
      type Index = { eq: (key: string, value: unknown) => Index };
      const index: Index = { eq: (key, value) => { filters.push([key, value]); return index; } };
      const query = { withIndex: (_name: string, build: (value: typeof index) => unknown) => { build(index); return query; },
        unique: async () => [...tables[table].values()].find((row) => filters.every(([key, value]) => row[key] === value)) ?? null };
      return query;
    },
  };
  const ctx = { db, storage: { getUrl: async () => null },
    runMutation: async (ref: Parameters<typeof getFunctionName>[0], args: unknown) => dispatch(ref, args),
    runQuery: async (ref: Parameters<typeof getFunctionName>[0], args: unknown) => dispatch(ref, args) };
  const dispatch = async (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
    const name = getFunctionName(ref).split(":")[1];
    const registered = (internalHandlers as unknown as Record<string, Registered>)[name];
    assert.ok(registered, "Only existing internal AI handlers may be invoked");
    return registered._handler(ctx, args);
  };
  return { ctx, tables, writes: () => listingWrites };
}

async function analyze(f: Awaited<ReturnType<typeof fixture>>, id: string, sessionToken = token) {
  return (analyzeMaterial as unknown as Registered)._handler(f.ctx, { sessionToken, listingId: id, clientOnnxAnalysis: clientResult });
}
async function rejects(call: () => Promise<unknown>) {
  try { await call(); return false; } catch { return true; }
}
type Case = { id: string; name: string; status: "PASS" | "FAIL" | "NOT_TESTED"; evidenceScope: string; detail?: string; observed?: Row };

async function main() {
  process.env.AI_MODE = "off";
  globalThis.fetch = async () => { throw new Error("Network is forbidden in this synthetic regression process"); };
  const results: Case[] = [];
  const observations: Record<string, Row> = {};
  async function check(id: string, name: string, test: () => Promise<boolean>) {
    const passed = await test();
    results.push({ id, name, status: passed ? "PASS" : "FAIL", evidenceScope: "MOCK_EXECUTION_OF_CURRENT_REGISTERED_HANDLERS",
      ...(observations[id] ? { observed: observations[id] } : {}) });
  }
  await check("A1", "Authenticated user A attaches a result to their own listing without replacing confirmed category", async () => {
    const f = await fixture(); await analyze(f, "listing-A"); const row = f.tables.listings.get("listing-A")!;
    return f.writes() === 1 && row.category === "plastik" && row.sellerId === "user-A" &&
      JSON.stringify(row.clientOnnxAnalysis) === JSON.stringify(clientResult);
  });
  await check("A2", "Cross-owner AI result mutation must be rejected", async () => {
    const f = await fixture([listing("listing-B", "user-B")]);
    const rejected = await rejects(() => analyze(f, "listing-B"));
    observations.A2 = { rejected, targetListingWrites: f.writes(), authenticatedFixtureActor: "user-A",
      targetFixtureOwner: f.tables.listings.get("listing-B")!.sellerId,
      clientResultPersisted: Boolean(f.tables.listings.get("listing-B")!.clientOnnxAnalysis) };
    return rejected && f.writes() === 0;
  });
  await check("A3", "Invalid session must be rejected by the actual session resolver", async () => {
    const f = await fixture(); return await rejects(() => analyze(f, "listing-A", "invalid-session-token-fixture")) && f.writes() === 0;
  });
  await check("A4", "Nonexistent target must produce an explicit rejection", async () => {
    const f = await fixture(); return await rejects(() => analyze(f, "missing-listing")) && f.writes() === 0;
  });
  results.push({ id: "A5", name: "RPC rejects forged owner identifiers and derives owner from authenticated session", status: "NOT_TESTED",
    evidenceScope: "RPC_VALIDATOR_AND_AUTHENTICATED_BACKEND_REQUIRED",
    detail: "ownerId is not an action argument. Calling _handler with extra properties bypasses Convex validation and would not test RPC rejection." });
  await check("A6", "Replayed result must not bind to an unrelated listing or photograph", async () => {
    const f = await fixture([listing(), listing("listing-A2", "user-A", { photoIds: ["photo-other"] })]);
    await analyze(f, "listing-A"); const writes = f.writes();
    return await rejects(() => analyze(f, "listing-A2")) && f.writes() === writes;
  });
  await check("A7", "Image replacement invalidates the previous result", async () => {
    const f = await fixture(); await analyze(f, "listing-A"); const writes = f.writes();
    f.tables.listings.get("listing-A")!.photoIds = ["replacement-photo"];
    return await rejects(() => analyze(f, "listing-A")) && f.writes() === writes;
  });
  await check("A8", "Duplicate submission is rejected or idempotent without extra writes or quota consumption", async () => {
    const f = await fixture(); await analyze(f, "listing-A"); const writes = f.writes();
    if (await rejects(() => analyze(f, "listing-A"))) return f.writes() === writes;
    return f.writes() === writes && [...f.tables.aiUsage.values()].every((r) => r.count === 1);
  });
  results.push({ id: "A9", name: "Malformed Convex listing ID is rejected at the RPC validator", status: "NOT_TESTED",
    evidenceScope: "RPC_VALIDATOR_AND_AUTHENTICATED_BACKEND_REQUIRED", detail: "Mock IDs exercise handler lookup only, not Convex ID syntax or deployed argument validation." });

  const unsafe = { ...listing().blacklistChecklist as Row, kemasan_b3: "ada" };
  const variants: [string, string, Row, boolean][] = [
    ["B1", "Blocked material", { safetyDecision: "diblokir", blacklistChecklist: unsafe }, false],
    ["B2", "Rejected listing", { status: "ditolak" }, false],
    ["B3", "Pending moderation", { status: "menunggu_verifikasi" }, false],
    ["B4", "Missing seller declaration", { declaredFreeOfProhibited: false }, false],
    ["B5", "Conflicting declaration/checklist with stale favorable safety flag", { declaredFreeOfProhibited: true, blacklistChecklist: unsafe, safetyDecision: "lolos_awal" }, false],
    ["B6", "Approved current listing with complete declarations", {}, true],
    ["B7", "Expired listing", { status: "kedaluwarsa", expiresAt: Date.now() - 1000 }, false],
    ["B8", "Withdrawn listing", { status: "ditarik" }, false],
    ["B9", "Out-of-stock listing", { status: "habis", stock: 0 }, false],
    ["B10", "Blocked listing with stale actionable recommendation cache", { safetyDecision: "diblokir", blacklistChecklist: unsafe,
      upcycling: { provider: "rule_engine", disclaimer: "Synthetic cache only", ide: [{ nama_produk: "Synthetic cached idea", alat_atau_proses: ["Synthetic step"] }], generatedAt: 1 } }, false],
  ];
  for (const [id, name, patch, allowed] of variants) {
    await check(id, name, async () => {
      const f = await fixture([listing("listing-A", "user-A", patch)]);
      try {
        const value = await (generateUpcycling as unknown as Registered)._handler(f.ctx, { listingId: "listing-A" }) as { ide: unknown[] };
        observations[id] = { anonymousContext: true, rejected: false, returnedIdeaCount: value.ide.length,
          listingWrites: f.writes(), listingStatus: f.tables.listings.get("listing-A")!.status,
          recomputedExistingSafety: evaluateListingSafety(listing("listing-A", "user-A", patch) as unknown as Parameters<typeof evaluateListingSafety>[0]).decision };
        return allowed ? value.ide.length > 0 : value.ide.length === 0 && f.writes() === 0;
      } catch { observations[id] = { rejected: true, listingWrites: f.writes() }; return !allowed && f.writes() === 0; }
    });
  }
  const recomputed = evaluateListingSafety(listing("listing-A", "user-A", { blacklistChecklist: unsafe }) as unknown as Parameters<typeof evaluateListingSafety>[0]);
  assert.equal(recomputed.decision, "diblokir", "Existing server policy would block; recommendation action fails to apply it");
  const counts = Object.fromEntries(["PASS", "FAIL", "NOT_TESTED"].map((status) => [status, results.filter((r) => r.status === status).length]));
  writeFileSync(out, JSON.stringify({ scope: "Actual current action/internal/auth/rule code with an in-memory database. No real accounts, Convex deployment or database writes.",
    counts, cases: results, actual_backend_confirmed_findings: 0, mocked_security_failures_are_release_blockers: true,
    isolated_settings: { AI_MODE: "off", fetch: "denied" },
    required_ci_behavior: "After backend remediation, FAIL count must be zero; do not change expectations merely to make the suite green." }, null, 2));
  console.log(JSON.stringify(counts));
  if (counts.FAIL) process.exitCode = 1;
}
void main().catch((error: unknown) => { console.error(error); process.exitCode = 2; });
