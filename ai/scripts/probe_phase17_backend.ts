import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { getFunctionName } from "convex/server";
import { analyzeMaterial, generateUpcycling } from "../../convex/ai";

type Handler = { _handler: (ctx: unknown, args: unknown) => Promise<unknown> };
const calls: { name: string; args: Record<string, unknown> }[] = [];
const listing = { _id: "synthetic-other-owner-listing", sellerId: "synthetic-other-owner", category: "plastik",
  jenisBahan: "Synthetic fixture", quantity: 2, unit: "kg", condition: "kering", cleanliness: "bersih",
  description: "Synthetic blocked listing; no real material", safetyDecision: "diblokir", status: "ditolak",
  declaredFreeOfProhibited: false, blacklistChecklist: { kemasan_b3: "ada" } };
const ctx = {
  runMutation: async (ref: Parameters<typeof getFunctionName>[0], args: Record<string, unknown>) => {
    const name = getFunctionName(ref); calls.push({ name, args });
    if (name.endsWith("resolveUserAndRateLimit")) return { remaining: 14, userId: "synthetic-caller", role: "seller" };
    return null;
  },
  runQuery: async () => ({ listing }),
};

async function main() {
  process.env.AI_MODE = "off";
  await (analyzeMaterial as unknown as Handler)._handler(ctx, { sessionToken: "synthetic-only", listingId: listing._id });
  const write = calls.find(({ name }) => name.endsWith("saveAiResultOnListing"));
  assert.equal(write?.args.listingId, listing._id);
  const ideas = await (generateUpcycling as unknown as Handler)._handler(ctx, { listingId: listing._id }) as { ide: unknown[] };
  assert.ok(ideas.ide.length > 0);
  const result = {
    scope: "Pure mocked handler probes; no authenticated deployment, network, real tokens or database writes",
    expected_existing_gaps_reproduced: 2,
    integration_release_blocked: true,
    findings: [
      { id: "AI17-B1", severity: "high", path: "convex/ai.ts:275; convex/aiInternal.ts:92",
        evidence: "analyzeMaterial passes arbitrary listingId to saveAiResultOnListing after user quota check; no owner check binds it to returned userId",
        required_fix: "Backend owner must authorize target listing and photo ownership, role and mutation permissions before persistence" },
      { id: "AI17-B2", severity: "high", path: "convex/ai.ts:416",
        evidence: "generateUpcycling returned nonempty rule ideas for synthetic diblokir/ditolak listing without a session or safety guard",
        returned_idea_count: ideas.ide.length,
        required_fix: "Backend owner must enforce visibility/authentication and server safety/admin gates before cached or generated guidance and cache writes" },
    ],
  };
  writeFileSync("ai/experiments/phase17-integration-v1/backend_boundary_probes.json", JSON.stringify(result, null, 2));
  console.log("Two existing backend integration gaps reproduced with mocks; release blocked.");
}
void main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
