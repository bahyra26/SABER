import { ConvexHttpClient } from "convex/browser";
import { api as convexApi } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import {
  buildMaterialChatContext,
  buildUpcyclingSystemPrompt,
  sanitizeNoEmDash,
  validateUpcyclingChatPayload,
  type UpcyclingChatImage,
  type UpcyclingChatWireMessage,
  type UpcyclingMaterialContext,
} from "@/lib/ai/upcycling-chat";
import {
  authenticateAiRouteRequest,
  checkRouteRateLimit,
  isSameOriginAllowed,
  resolveGeminiModels,
} from "@/lib/server/ai-route-guard";
import { categoryLabels, deliveryMethodLabels, materialCharacteristicsLabels } from "@/lib/utils/format";
import type { Category, DeliveryMethod, MaterialCharacteristics, MaterialVM } from "@/types/domain";

export const maxDuration = 60;

const DEFAULT_GEMINI_MODELS = ["gemini-2.5-flash-lite", "gemini-2.5-flash"] as const;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PER_WINDOW = 25;

function buildGenerationConfig(model: string) {
  return {
    temperature: 0.6,
    maxOutputTokens: 2048,
    ...(model.startsWith("gemini-2.5") ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
  };
}

let cachedDemoMaterials: MaterialVM[] | null = null;
async function getDevDemoMaterials(): Promise<MaterialVM[]> {
  if (process.env.NODE_ENV !== "development") return [];
  if (!cachedDemoMaterials) {
    const mod = await import("@/mocks/fixtures");
    cachedDemoMaterials = mod.createDemoMaterials();
  }
  return cachedDemoMaterials;
}

const SABER_TO_UI_CATEGORY: Record<string, Category> = {
  organik: "organic",
  kain: "textile",
  kayu: "wood",
  kardus: "paper",
  plastik: "plastic",
};

const SABER_TO_UI_CHAR: Record<string, MaterialCharacteristics> = {
  cepat_rusak: "perishable",
  kering_tahan_lama: "dry_durable",
  berisiko_terkontaminasi: "prohibited",
};

const SABER_TO_UI_DELIVERY: Record<string, DeliveryMethod> = {
  pickup: "pickup",
  kurir_lokal: "local_courier",
  kurir_instan: "instant_local",
  kurir_sameday: "same_day_local",
  ekspedisi_antarkota: "intercity_expedition",
};

async function resolveAuthoritativeMaterial(
  clientMaterial: UpcyclingMaterialContext,
): Promise<{ material: UpcyclingMaterialContext; source: "convex" | "demo_fixture" | "client" } | null> {
  // 1. In development only, cross-check against demo fixtures if ID matches.
  const demoMaterials = await getDevDemoMaterials();
  const demoMatch = demoMaterials.find((m) => m.id === clientMaterial.id);
  if (demoMatch) {
    const isBlocked =
      demoMatch.policyOverlay.status === "blocked" ||
      demoMatch.intelligence.safety.status === "blocked";
    const isReview =
      !isBlocked &&
      (demoMatch.policyOverlay.status === "needs_review" ||
        demoMatch.intelligence.safety.status === "needs_review");
    const safetyConcerns = [
      ...demoMatch.policyOverlay.blockedReasons,
      ...demoMatch.intelligence.safety.triggers.map((t) => t.message),
    ];
    const baseCtx = buildMaterialChatContext(demoMatch, null, null);
    return {
      source: "demo_fixture",
      material: {
        ...baseCtx,
        recommendationMode: isBlocked ? "blocked" : isReview ? "review_only" : "ordinary",
        safetyStatus: isBlocked
          ? "blocked"
          : isReview
            ? "needs_review"
            : "no_known_policy_trigger",
        safetyConcerns: Array.from(new Set(safetyConcerns)).slice(0, 8),
        requiredInformation: isBlocked ? [] : clientMaterial.requiredInformation,
        baselineIdeas: isBlocked ? [] : clientMaterial.baselineIdeas,
      },
    };
  }

  // 2. If Convex URL is configured and ID does not look like a local demo ID, query Convex directly.
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (
    convexUrl &&
    clientMaterial.id &&
    !clientMaterial.id.startsWith("mat-") &&
    /^[a-zA-Z0-9_-]{8,64}$/.test(clientMaterial.id)
  ) {
    try {
      const client = new ConvexHttpClient(convexUrl);
      const detail = await client.query(convexApi.listings.getPublicDetail, {
        listingId: clientMaterial.id as Id<"listings">,
      });
      if (detail) {
        const uiCategory = SABER_TO_UI_CATEGORY[detail.category] ?? clientMaterial.category;
        const uiChar = SABER_TO_UI_CHAR[detail.characteristic] ?? clientMaterial.characteristics;
        const uiDeliveries: DeliveryMethod[] = Array.from(
          new Set(
            (detail.deliveryMethods ?? [])
              .map((m) => SABER_TO_UI_DELIVERY[m])
              .filter((m): m is DeliveryMethod => Boolean(m)),
          ),
        );
        const isBlocked =
          String(detail.characteristic) === "berisiko_terkontaminasi" ||
          !detail.declaredFreeOfProhibited;
        return {
          source: "convex",
          material: {
            ...clientMaterial,
            id: String(detail._id),
            name: detail.title,
            category: uiCategory,
            categoryLabel: categoryLabels[uiCategory] ?? detail.categoryLabel,
            subtype: detail.jenisBahan || clientMaterial.subtype,
            description: detail.description,
            conditionNote: detail.conditionNote ?? detail.condition ?? clientMaterial.conditionNote,
            characteristics: uiChar,
            characteristicsLabel: materialCharacteristicsLabels[uiChar] ?? uiChar,
            quantity: detail.stock,
            unit: detail.unit,
            pricePerUnit: detail.pricePerUnit,
            minimumOrder: Math.max(1, detail.minOrder),
            city: detail.city,
            deliveryMethods: uiDeliveries.length ? uiDeliveries : clientMaterial.deliveryMethods,
            deliveryMethodLabels: (uiDeliveries.length
              ? uiDeliveries
              : clientMaterial.deliveryMethods
            ).map((m) => deliveryMethodLabels[m] ?? m),
            sellerName: detail.seller?.businessName || clientMaterial.sellerName,
            canPurchase: detail.purchasable,
            recommendationMode: isBlocked ? "blocked" : "ordinary",
            safetyStatus: isBlocked ? "blocked" : "no_known_policy_trigger",
            safetyConcerns: isBlocked ? ["Material berisiko / belum memenuhi deklarasi bebas B3."] : [],
            baselineIdeas: isBlocked
              ? []
              : (detail.upcycling?.ide ?? []).slice(0, 5).map((idea) => ({
                  productName: idea.nama_produk,
                  eligibility: "eligible",
                  difficulty: idea.tingkat_kesulitan,
                  tools: idea.alat_atau_proses,
                  additionalMaterials: [],
                })),
          },
        };
      }
    } catch {
      // Fall through to not-found handling below.
    }
  }

  if (process.env.NODE_ENV !== "development") {
    return null;
  }

  return { material: clientMaterial, source: "client" };
}

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

type GeminiContentTurn = {
  role: "user" | "model";
  parts: GeminiPart[];
};

function toGeminiContents(
  messages: UpcyclingChatWireMessage[],
  images: UpcyclingChatImage[] = [],
): GeminiContentTurn[] {
  const firstUserIdx = messages.findIndex((msg) => msg.role === "user");
  const sliced = firstUserIdx >= 0 ? messages.slice(firstUserIdx) : messages;
  const turns: GeminiContentTurn[] = [];
  for (const msg of sliced) {
    const role: "user" | "model" = msg.role === "assistant" ? "model" : "user";
    const last = turns[turns.length - 1];
    if (last && last.role === role) {
      const firstPart = last.parts[0];
      if (firstPart && "text" in firstPart) {
        firstPart.text = `${firstPart.text}\n\n${msg.content}`;
      } else {
        last.parts.push({ text: msg.content });
      }
    } else {
      turns.push({ role, parts: [{ text: msg.content }] });
    }
  }
  if (images.length > 0 && turns[0] && turns[0].role === "user") {
    for (const img of images) {
      turns[0].parts.push({
        inlineData: {
          mimeType: img.mimeType,
          data: img.data,
        },
      });
    }
  }
  return turns;
}

async function openGeminiStream(
  model: string,
  apiKey: string,
  systemPrompt: string,
  contents: GeminiContentTurn[],
  signal: AbortSignal,
): Promise<{ ok: true; response: Response } | { ok: false; status: number; message: string }> {
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents,
          generationConfig: buildGenerationConfig(model),
        }),
      },
    );
    if (!response.ok || !response.body) {
      return {
        ok: false,
        status: response.status || 502,
        message:
          response.status === 429
            ? "Kuota sementara Gemini sedang padat. Silakan coba lagi sebentar."
            : `Layanan AI mengembalikan status HTTP ${response.status}.`,
      };
    }
    return { ok: true, response };
  } catch (error) {
    const isAbort = error instanceof Error && error.name === "AbortError";
    return {
      ok: false,
      status: 504,
      message: isAbort
        ? "Permintaan ke AI dibatalkan atau melebihi batas waktu."
        : error instanceof Error
          ? error.message
          : "Gagal menghubungi layanan AI.",
    };
  }
}

async function callGeminiNonStreaming(
  model: string,
  apiKey: string,
  systemPrompt: string,
  contents: GeminiContentTurn[],
): Promise<{ ok: true; text: string } | { ok: false; status: number; message: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents,
          generationConfig: buildGenerationConfig(model),
        }),
      },
    );
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        message:
          response.status === 429
            ? "Kuota sementara Gemini sedang padat. Silakan coba lagi sebentar."
            : `Layanan AI mengembalikan status HTTP ${response.status}.`,
      };
    }
    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim();
    if (!rawText) {
      return { ok: false, status: 502, message: "AI tidak mengembalikan jawaban." };
    }
    return { ok: true, text: sanitizeNoEmDash(rawText) };
  } catch (error) {
    return {
      ok: false,
      status: 504,
      message: error instanceof Error ? error.message : "Gagal menghubungi layanan AI.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: Request) {
  if (!isSameOriginAllowed(request)) {
    return Response.json(
      { ok: false, code: "FORBIDDEN", message: "Permintaan lintas situs tidak diizinkan." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const auth = await authenticateAiRouteRequest(request);
  if (!auth.ok) {
    return Response.json(
      { ok: false, code: "UNAUTHORIZED", message: auth.message },
      { status: auth.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const limit = await checkRouteRateLimit({
    namespace: "upcycling",
    rateKey: auth.rateKey,
    nowMs: Date.now(),
    windowMs: RATE_WINDOW_MS,
    maxPerWindow: RATE_MAX_PER_WINDOW,
  });
  if (!limit.allowed) {
    return Response.json(
      {
        ok: false,
        code: "RATE_LIMITED",
        message: "Terlalu banyak pesan diskusi dalam 1 menit. Tunggu sebentar lalu coba lagi.",
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(limit.retryAfterSec),
        },
      },
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return Response.json(
      {
        ok: false,
        code: "UNAVAILABLE",
        message: "GEMINI_API_KEY belum terpasang di server sehingga chatbot AI belum aktif.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { ok: false, code: "VALIDATION", message: "Format JSON permintaan tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const validated = validateUpcyclingChatPayload(body);
  if (!validated.ok) {
    return Response.json(
      { ok: false, code: "VALIDATION", message: validated.message },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const resolved = await resolveAuthoritativeMaterial(validated.data.material);
  if (!resolved) {
    return Response.json(
      { ok: false, code: "NOT_FOUND", message: "Listing bahan tidak ditemukan atau tidak lagi tersedia." },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  const images = validated.data.images ?? [];
  const systemPrompt = buildUpcyclingSystemPrompt(
    resolved.material,
    validated.data.buyer,
    images.length,
  );
  const contents = toGeminiContents(validated.data.messages, images);

  // Non-streaming JSON mode (if explicitly requested via stream: false)
  if (validated.data.stream === false) {
    let lastStatus = 502;
    let lastError = "Gagal menghubungi layanan AI.";
    for (const model of resolveGeminiModels(DEFAULT_GEMINI_MODELS)) {
      const attempt = await callGeminiNonStreaming(model, apiKey, systemPrompt, contents);
      if (attempt.ok) {
        return Response.json(
          {
            ok: true,
            model,
            contextSource: resolved.source,
            imagesAnalyzed: images.length,
            reply: attempt.text,
          },
          { status: 200, headers: { "Cache-Control": "no-store" } },
        );
      }
      lastStatus = attempt.status;
      lastError = attempt.message;
      if (attempt.status === 429 || attempt.status >= 500) continue;
      break;
    }
    return Response.json(
      {
        ok: false,
        code: lastStatus === 429 ? "RATE_LIMITED" : "UNAVAILABLE",
        message: lastError,
      },
      {
        status: lastStatus >= 400 && lastStatus < 600 ? lastStatus : 502,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  // Streaming SSE mode (default) with transparent mid-stream 503/drop fallback
  const modelsToTry = resolveGeminiModels(DEFAULT_GEMINI_MODELS);
  const encoder = new TextEncoder();
  const contextSource = resolved.source;
  const imagesAnalyzed = images.length;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      let lastError = "Gagal menghubungi layanan AI.";
      let succeeded = false;

      for (let idx = 0; idx < modelsToTry.length; idx += 1) {
        if (request.signal.aborted) break;
        const modelName = modelsToTry[idx];
        const attemptController = new AbortController();
        const timeoutId = setTimeout(() => attemptController.abort(), 45_000);
        const onClientAbort = () => attemptController.abort();
        request.signal.addEventListener("abort", onClientAbort, { once: true });

        try {
          const attempt = await openGeminiStream(
            modelName,
            apiKey,
            systemPrompt,
            contents,
            attemptController.signal,
          );
          if (!attempt.ok) {
            lastError = attempt.message;
            if (attempt.status === 429 || attempt.status >= 500) {
              continue;
            }
            break;
          }

          if (idx > 0) {
            emit({ type: "reset", model: modelName });
          }
          emit({
            type: "meta",
            model: modelName,
            contextSource,
            imagesAnalyzed,
          });

          const reader = attempt.response.body!.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let emittedAnyText = false;
          let streamErrorCode: number | null = null;
          let streamErrorMsg: string | null = null;
          let finishReason: string | null = null;

          const processLine = (rawLine: string) => {
            const line = rawLine.trim();
            if (!line.startsWith("data:")) return;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr || jsonStr === "[DONE]") return;
            try {
              const parsed = JSON.parse(jsonStr) as {
                error?: { code?: number; message?: string };
                candidates?: Array<{
                  finishReason?: string;
                  content?: { parts?: Array<{ text?: string; thought?: boolean }> };
                }>;
              };
              if (parsed.error) {
                streamErrorCode = parsed.error.code ?? 503;
                streamErrorMsg =
                  streamErrorCode === 429 || streamErrorCode === 503
                    ? "Model utama sedang padat, mencoba model cadangan..."
                    : parsed.error.message || "Terjadi gangguan pada layanan AI.";
                return;
              }
              const cand = parsed.candidates?.[0];
              if (cand?.finishReason) {
                finishReason = cand.finishReason;
              }
              const chunk = cand?.content?.parts
                ?.filter((p) => !p.thought)
                .map((p) => p.text ?? "")
                .join("");
              if (chunk) {
                emittedAnyText = true;
                emit({ type: "delta", text: sanitizeNoEmDash(chunk) });
              }
            } catch {
              // Ignore malformed intermediate SSE line.
            }
          };

          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() ?? "";
              for (const rawLine of lines) {
                processLine(rawLine);
              }
              if (streamErrorCode !== null) break;
            }
            if (streamErrorCode === null) {
              buffer += decoder.decode();
              if (buffer.trim()) {
                for (const rawLine of buffer.split("\n")) {
                  processLine(rawLine);
                }
              }
            }
          } finally {
            try {
              reader.releaseLock();
            } catch {}
          }

          if (streamErrorCode !== null) {
            lastError =
              streamErrorCode === 503 || streamErrorCode === 429
                ? "Layanan AI sedang padat. Coba kirim ulang sebentar lagi."
                : streamErrorMsg || lastError;
            if ((streamErrorCode === 503 || streamErrorCode === 429 || streamErrorCode >= 500) && idx + 1 < modelsToTry.length) {
              continue;
            }
            break;
          }

          const completedCleanly =
            emittedAnyText && (finishReason === "STOP" || finishReason === "MAX_TOKENS");
          if (completedCleanly) {
            emit({ type: "done", model: modelName });
            succeeded = true;
            break;
          }

          // Stream dropped mid-sentence without finishReason: retry on next model if available.
          lastError = "Respons AI terputus di tengah jalan. Coba kirim ulang.";
          if (idx + 1 < modelsToTry.length) {
            continue;
          }
          break;
        } catch (err) {
          if (request.signal.aborted) break;
          lastError =
            err instanceof Error
              ? err.message
              : "Streaming jawaban AI terputus. Coba kirim ulang.";
          if (idx + 1 < modelsToTry.length) {
            continue;
          }
          break;
        } finally {
          clearTimeout(timeoutId);
          request.signal.removeEventListener("abort", onClientAbort);
        }
      }

      if (!succeeded && !request.signal.aborted) {
        emit({ type: "error", message: lastError });
      }
      controller.close();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
