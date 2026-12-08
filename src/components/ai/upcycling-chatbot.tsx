"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Badge } from "@/components/shared/ui-states";
import { getStoredRealSessionToken } from "@/lib/api/real-adapter";
import {
  MAX_CHAT_IMAGES,
  MAX_CHAT_TURNS,
  MAX_IMAGE_BASE64_CHARS,
  MAX_MESSAGE_CHARS,
  buildMaterialChatContext,
  buildMaterialStarterPrompts,
  buildOpeningAssistantMessage,
  type UpcyclingBuyerContext,
  type UpcyclingChatImage,
  type UpcyclingChatMessage,
} from "@/lib/ai/upcycling-chat";
import type { RecommendationResult } from "@/lib/ai";
import {
  formatIdr,
  recommendationModeLabels,
} from "@/lib/utils/format";
import type { MaterialVM, PublicSellerVM } from "@/types/domain";

function renderInlineBold(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function ChatMessageBody({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i] ?? "";
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^#{1,3}\s+/.test(trimmed)) {
      const headingText = trimmed.replace(/^#{1,3}\s+/, "");
      blocks.push(
        <p key={`h-${i}`} className="pt-1 font-semibold">
          {renderInlineBold(headingText)}
        </p>,
      );
      i += 1;
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test((lines[i] ?? "").trim())) {
        items.push((lines[i] ?? "").trim().replace(/^[-*]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc space-y-1 pl-5">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineBold(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? "").trim())) {
        items.push((lines[i] ?? "").trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal space-y-1 pl-5">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineBold(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const paragraphLines: string[] = [trimmed];
    i += 1;
    while (
      i < lines.length &&
      (lines[i] ?? "").trim() !== "" &&
      !/^#{1,3}\s+/.test((lines[i] ?? "").trim()) &&
      !/^[-*]\s+/.test((lines[i] ?? "").trim()) &&
      !/^\d+\.\s+/.test((lines[i] ?? "").trim())
    ) {
      paragraphLines.push((lines[i] ?? "").trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed">
        {renderInlineBold(paragraphLines.join(" "))}
      </p>,
    );
  }

  return <div className="space-y-2 text-sm">{blocks}</div>;
}

let localMessageSeq = 0;

function createChatMessage(
  role: "user" | "assistant",
  content: string,
  model?: string,
): UpcyclingChatMessage {
  localMessageSeq += 1;
  return {
    id: `${role}-${Date.now()}-${localMessageSeq}`,
    role,
    content,
    createdAt: Date.now(),
    ...(model ? { model } : {}),
  };
}

function readStoredMessages(storageKey: string): UpcyclingChatMessage[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    const valid = parsed.filter(
      (item): item is UpcyclingChatMessage =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as UpcyclingChatMessage).id === "string" &&
        ((item as UpcyclingChatMessage).role === "user" ||
          (item as UpcyclingChatMessage).role === "assistant") &&
        typeof (item as UpcyclingChatMessage).content === "string",
    );
    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}

function isRasterImageUrl(url: string): boolean {
  const lower = url.trim().toLowerCase();
  if (!lower) return false;
  if (lower.startsWith("data:image/svg+xml")) return false;
  if (lower.startsWith("data:image/jpeg") || lower.startsWith("data:image/png") || lower.startsWith("data:image/webp")) {
    return true;
  }
  return lower.startsWith("http://") || lower.startsWith("https://") || lower.startsWith("/") || lower.startsWith("blob:");
}

async function prepareInlineChatImage(url: string): Promise<UpcyclingChatImage | null> {
  if (typeof window === "undefined" || !isRasterImageUrl(url)) return null;

  // Fast path: already compact raster data URL
  const dataMatch = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(url.trim());
  if (dataMatch && dataMatch[2].length <= MAX_IMAGE_BASE64_CHARS) {
    return {
      mimeType: dataMatch[1].toLowerCase() as UpcyclingChatImage["mimeType"],
      data: dataMatch[2],
    };
  }

  return await new Promise<UpcyclingChatImage | null>((resolve) => {
    const img = new window.Image();
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const maxSide = 640;
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
        const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
        const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const encoded = canvas.toDataURL("image/jpeg", 0.82);
        const commaIdx = encoded.indexOf(",");
        const base64 = commaIdx >= 0 ? encoded.slice(commaIdx + 1) : "";
        if (!base64 || base64.length > MAX_IMAGE_BASE64_CHARS) {
          resolve(null);
          return;
        }
        resolve({ mimeType: "image/jpeg", data: base64 });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

export function UpcyclingChatbot({
  material,
  seller,
  recommendation,
  buyer,
  userId,
  onOpenEconomicCalculator,
}: {
  material: MaterialVM;
  seller: PublicSellerVM | null;
  recommendation: RecommendationResult | null;
  buyer?: UpcyclingBuyerContext;
  userId?: string;
  onOpenEconomicCalculator?: () => void;
}) {
  const materialContext = useMemo(
    () => buildMaterialChatContext(material, seller, recommendation),
    [material, seller, recommendation],
  );
  const starterPrompts = useMemo(
    () => buildMaterialStarterPrompts(materialContext),
    [materialContext],
  );
  const storageKey = `saber.upcycling.chat.v2:${userId || "guest"}:${material.id}`;

  const [messages, setMessages] = useState<UpcyclingChatMessage[]>(() => {
    const restored = readStoredMessages(storageKey);
    return restored ?? [buildOpeningAssistantMessage(materialContext)];
  });
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failedHistory, setFailedHistory] = useState<UpcyclingChatMessage[] | null>(null);
  const [preparedImages, setPreparedImages] = useState<UpcyclingChatImage[]>([]);

  const logEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hydratedKeyRef = useRef<string>(storageKey);

  // Prepare up to 2 raster listing images for multimodal Gemini Vision context.
  const imageUrlsSignature = material.imageUrls.join("|");
  useEffect(() => {
    let active = true;
    const candidates = material.imageUrls.filter(isRasterImageUrl).slice(0, MAX_CHAT_IMAGES);
    if (candidates.length === 0) {
      queueMicrotask(() => {
        if (active) setPreparedImages([]);
      });
      return () => {
        active = false;
      };
    }
    void Promise.all(candidates.map((url) => prepareInlineChatImage(url))).then((results) => {
      if (!active) return;
      setPreparedImages(results.filter((img): img is UpcyclingChatImage => img !== null));
    });
    return () => {
      active = false;
    };
  }, [imageUrlsSignature, material.imageUrls]);

  // Reset or restore when switching material or user account.
  useEffect(() => {
    if (hydratedKeyRef.current === storageKey) return;
    hydratedKeyRef.current = storageKey;
    abortRef.current?.abort();
    const restored = readStoredMessages(storageKey);
    setMessages(restored ?? [buildOpeningAssistantMessage(materialContext)]);
    setDraft("");
    setErrorMsg(null);
    setNotice(null);
    setFailedHistory(null);
    setStreamingMsgId(null);
  }, [materialContext, storageKey]);

  // Persist current chat thread in localStorage per user + material.
  useEffect(() => {
    if (typeof window === "undefined") return;
    // Skip saving while an assistant message is completely empty mid-startup
    const nonEmpty = messages.filter((m) => m.content.trim().length > 0);
    if (nonEmpty.length === 0) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(nonEmpty.slice(-MAX_CHAT_TURNS)));
    } catch {
      // Ignore storage quota errors.
    }
  }, [messages, storageKey]);

  useEffect(() => {
    if (messages.length > 1 || sending) {
      logEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages, sending]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function dispatchHistory(nextHistory: UpcyclingChatMessage[]) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSending(true);
    setErrorMsg(null);
    setNotice(null);
    setFailedHistory(null);

    const placeholder = createChatMessage("assistant", "");
    setStreamingMsgId(placeholder.id);
    setMessages([...nextHistory, placeholder]);

    try {
      const wireMessages = nextHistory.slice(-MAX_CHAT_TURNS).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const token = getStoredRealSessionToken();
      const res = await fetch("/api/ai/upcycling-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: controller.signal,
        body: JSON.stringify({
          material: materialContext,
          messages: wireMessages,
          buyer,
          images: preparedImages,
          stream: true,
        }),
      });

      const contentType = res.headers.get("content-type") ?? "";
      if (!res.ok || !contentType.includes("text/event-stream") || !res.body) {
        const payload = (await res.json().catch(() => null)) as
          | { ok: true; reply: string; model?: string }
          | { ok: false; message?: string }
          | null;

        if (res.ok && payload && payload.ok) {
          setMessages([
            ...nextHistory,
            { ...placeholder, content: payload.reply, model: payload.model },
          ]);
          return;
        }

        const message =
          payload && !payload.ok && payload.message
            ? payload.message
            : "Gagal mendapatkan respons dari AI. Coba kirim ulang.";
        setMessages(nextHistory);
        setErrorMsg(message);
        setFailedHistory(nextHistory);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";
      let activeModel: string | undefined;
      let streamErr: string | null = null;

      const processClientLine = (rawLine: string) => {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) return;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) return;
        try {
          const event = JSON.parse(jsonStr) as
            | { type: "reset"; model?: string }
            | { type: "meta"; model?: string }
            | { type: "delta"; text?: string }
            | { type: "done"; model?: string }
            | { type: "error"; message?: string };

          if (event.type === "reset") {
            accumulated = "";
            if (event.model) activeModel = event.model;
            const snapshotModel = activeModel;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === placeholder.id
                  ? { ...m, content: "", model: snapshotModel }
                  : m,
              ),
            );
          } else if (event.type === "meta" && event.model) {
            activeModel = event.model;
          } else if (event.type === "delta" && event.text) {
            accumulated += event.text;
            const snapshotText = accumulated;
            const snapshotModel = activeModel;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === placeholder.id
                  ? { ...m, content: snapshotText, model: snapshotModel }
                  : m,
              ),
            );
          } else if (event.type === "done" && event.model) {
            activeModel = event.model;
            const snapshotModel = activeModel;
            setMessages((prev) =>
              prev.map((m) => (m.id === placeholder.id ? { ...m, model: snapshotModel } : m)),
            );
          } else if (event.type === "error") {
            streamErr = event.message || "Streaming jawaban AI terhenti.";
          }
        } catch {
          // Ignore malformed SSE fragment.
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const rawLine of lines) {
          processClientLine(rawLine);
        }
      }
      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const rawLine of buffer.split("\n")) {
          processClientLine(rawLine);
        }
      }

      if (streamErr && !accumulated.trim()) {
        setMessages(nextHistory);
        setErrorMsg(streamErr);
        setFailedHistory(nextHistory);
      } else if (streamErr) {
        setErrorMsg(streamErr);
        setFailedHistory(nextHistory);
      } else if (!accumulated.trim()) {
        setMessages(nextHistory);
        setErrorMsg("AI tidak mengembalikan jawaban. Coba kirim ulang.");
        setFailedHistory(nextHistory);
      }
    } catch (error) {
      const aborted = error instanceof Error && error.name === "AbortError";
      if (aborted) {
        setMessages((prev) => {
          const target = prev.find((m) => m.id === placeholder.id);
          if (target && target.content.trim().length > 0) {
            return prev;
          }
          return nextHistory;
        });
        setNotice("Respons AI dihentikan.");
      } else {
        setMessages(nextHistory);
        setErrorMsg("Koneksi ke layanan AI terputus. Periksa jaringan lalu coba kirim ulang.");
        setFailedHistory(nextHistory);
      }
    } finally {
      setSending(false);
      setStreamingMsgId(null);
      abortRef.current = null;
    }
  }

  async function handleSendText(rawText: string) {
    const trimmed = rawText.trim().slice(0, MAX_MESSAGE_CHARS);
    if (!trimmed || sending) return;
    const userMsg = createChatMessage("user", trimmed);
    const nextHistory = [...messages, userMsg];
    setDraft("");
    await dispatchHistory(nextHistory);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void handleSendText(draft);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSendText(draft);
    }
  }

  function handleStopStream() {
    abortRef.current?.abort();
  }

  function handleResetConversation() {
    if (sending) return;
    const fresh = [buildOpeningAssistantMessage(materialContext)];
    setMessages(fresh);
    setDraft("");
    setErrorMsg(null);
    setNotice(null);
    setFailedHistory(null);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(storageKey);
      } catch {
        // Ignore storage errors.
      }
    }
    inputRef.current?.focus();
  }

  async function handleCopyTranscript() {
    const text = [
      `Ringkasan Diskusi AI Upcycling SABER: ${materialContext.name}`,
      `Harga: ${formatIdr(materialContext.pricePerUnit)}/${materialContext.unit} | Stok: ${materialContext.quantity} ${materialContext.unit} | Kota: ${materialContext.city}`,
      "",
      ...messages
        .filter((m) => m.content.trim().length > 0)
        .map((m) => `${m.role === "user" ? "Pembeli" : "Asisten AI SABER"}:\n${m.content}`),
    ].join("\n\n");

    try {
      await navigator.clipboard.writeText(text);
      setNotice("Ringkasan diskusi disalin ke papan klip.");
    } catch {
      setNotice("Gagal menyalin otomatis. Silakan salin manual dari kotak percakapan.");
    }
  }

  const hasUserTurn = messages.some((m) => m.role === "user");
  const modeTone =
    materialContext.recommendationMode === "blocked"
      ? "danger"
      : materialContext.recommendationMode === "review_only"
        ? "warning"
        : "success";

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
      {/* Material Context Panel */}
      <aside
        aria-label="Ringkasan data barang untuk AI"
        className="space-y-4 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700 lg:sticky lg:top-4"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-base font-semibold">Data Barang di Konteks AI</h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              AI otomatis membaca data listing ini dan menyimpannya di browser Anda.
            </p>
          </div>
          <Badge tone={modeTone}>
            {materialContext.recommendationMode === "blocked"
              ? "Diblokir"
              : materialContext.recommendationMode === "review_only"
                ? "Perlu Review"
                : "Siap Diskusi"}
          </Badge>
        </div>

        {material.imageUrls[0] && (
          <Image
            src={material.imageUrls[0]}
            alt={material.name}
            unoptimized
            width={320}
            height={180}
            className="h-36 w-full rounded-lg border border-zinc-200 bg-zinc-100 object-cover dark:border-zinc-800 dark:bg-zinc-900"
          />
        )}

        <p className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
          {preparedImages.length > 0
            ? `Visual aktif: ${preparedImages.length} foto asli barang ikut dilihat oleh AI.`
            : "Mode teks: foto simulasi SVG tidak dikirim ke visual; AI membaca seluruh spesifikasi teks barang."}
        </p>

        <div className="space-y-1">
          <p className="font-semibold">{materialContext.name}</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            {materialContext.categoryLabel}
            {materialContext.subtype ? ` · ${materialContext.subtype}` : ""} ·{" "}
            {materialContext.city}
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-2 border-t border-zinc-200 pt-3 text-xs dark:border-zinc-800">
          <div>
            <dt className="text-zinc-600 dark:text-zinc-400">Harga</dt>
            <dd className="font-semibold">
              {formatIdr(materialContext.pricePerUnit)}/{materialContext.unit}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-600 dark:text-zinc-400">Stok tersedia</dt>
            <dd className="font-medium">
              {materialContext.quantity} {materialContext.unit}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-600 dark:text-zinc-400">Minimal beli</dt>
            <dd className="font-medium">
              {materialContext.minimumOrder} {materialContext.unit}
            </dd>
          </div>
          <div>
            <dt className="text-zinc-600 dark:text-zinc-400">Penjual</dt>
            <dd className="truncate font-medium">{materialContext.sellerName}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-zinc-600 dark:text-zinc-400">Kondisi tercatat</dt>
            <dd>{materialContext.conditionNote || "-"}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-zinc-600 dark:text-zinc-400">Karakteristik</dt>
            <dd>{materialContext.characteristicsLabel}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-zinc-600 dark:text-zinc-400">Status kebijakan</dt>
            <dd>{recommendationModeLabels[materialContext.recommendationMode]}</dd>
          </div>
        </dl>

        {materialContext.description && (
          <details className="border-t border-zinc-200 pt-3 text-xs dark:border-zinc-800">
            <summary className="font-medium">Lihat deskripsi lengkap penjual</summary>
            <p className="mt-2 leading-relaxed text-zinc-700 dark:text-zinc-300">
              {materialContext.description}
            </p>
          </details>
        )}

        <div className="flex flex-col gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
          <Link
            href={`/buyer/marketplace/${material.id}`}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground px-4 py-2 text-center text-sm font-medium text-background hover:opacity-90"
          >
            Lihat Detail & Beli Material
          </Link>
          {onOpenEconomicCalculator && materialContext.recommendationMode !== "blocked" && (
            <button
              type="button"
              onClick={onOpenEconomicCalculator}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-zinc-500 px-4 py-2 text-center text-sm font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
            >
              Buka Kalkulator HPP
            </button>
          )}
        </div>
      </aside>

      {/* Interactive Chat Area */}
      <section
        aria-label="Ruang diskusi chatbot AI Upcycling"
        className="flex min-w-0 flex-col rounded-xl border border-zinc-300 bg-background dark:border-zinc-700"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <div>
            <h2 className="text-base font-semibold">Diskusi Ide Usaha & Upcycling dengan AI</h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Jawaban tampil secara real-time (streaming) dan riwayat tersimpan otomatis di browser ini.
            </p>
          </div>
          {hasUserTurn && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleCopyTranscript()}
                className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
              >
                Salin Diskusi
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={handleResetConversation}
                className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-400 dark:hover:bg-zinc-800"
              >
                Mulai Diskusi Baru
              </button>
            </div>
          )}
        </div>

        {/* Message Transcript */}
        <div
          role="log"
          aria-live="polite"
          aria-relevant="additions"
          className="max-h-[540px] min-h-[300px] space-y-4 overflow-y-auto p-4"
        >
          {messages.map((msg) => {
            const isUser = msg.role === "user";
            const isStreamingThis = msg.id === streamingMsgId && sending;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
              >
                <div className="mb-1 flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                  <span className="font-medium">{isUser ? "Anda" : "Asisten AI SABER"}</span>
                  {!isUser && msg.model && <span>({msg.model})</span>}
                  {isStreamingThis && <span>· Mengetik...</span>}
                </div>
                <div
                  className={`max-w-[92%] rounded-xl px-4 py-3 sm:max-w-[85%] ${
                    isUser
                      ? "bg-foreground text-background"
                      : "border border-zinc-300 bg-zinc-50 text-foreground dark:border-zinc-700 dark:bg-zinc-900"
                  }`}
                >
                  {isUser ? (
                    <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
                  ) : msg.content.trim().length > 0 ? (
                    <ChatMessageBody content={msg.content} />
                  ) : (
                    <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">
                      AI sedang menganalisis data barang dan menyusun jawaban...
                    </p>
                  )}
                </div>
              </div>
            );
          })}

          <div ref={logEndRef} />
        </div>

        {notice && (
          <p
            role="status"
            className="mx-4 mb-3 rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-xs font-medium dark:border-zinc-700 dark:bg-zinc-900"
          >
            {notice}
          </p>
        )}

        {/* Error Banner with Retry */}
        {errorMsg && (
          <div
            role="alert"
            className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
          >
            <span>{errorMsg}</span>
            {failedHistory && (
              <button
                type="button"
                disabled={sending}
                onClick={() => void dispatchHistory(failedHistory)}
                className="inline-flex min-h-11 items-center rounded-lg border border-red-500 px-3 py-1.5 text-xs font-medium hover:bg-red-100 disabled:opacity-50 dark:hover:bg-red-900/40"
              >
                Coba Kirim Ulang
              </button>
            )}
          </div>
        )}

        {/* Starter Prompts */}
        <div className="border-t border-zinc-200 px-4 py-3 dark:border-zinc-800">
          {!hasUserTurn ? (
            <div className="space-y-2">
              <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Pertanyaan cepat untuk mulai diskusi:
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {starterPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={sending}
                    onClick={() => void handleSendText(prompt)}
                    className="min-h-11 rounded-lg border border-zinc-400 px-3 py-2 text-left text-xs font-medium text-foreground hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:hover:bg-zinc-800"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Lanjut diskusi cepat (atau ketik bebas di bawah):
              </p>
              <div className="flex flex-wrap gap-2">
                {(materialContext.recommendationMode === "blocked"
                  ? starterPrompts
                  : [
                      "Buatkan 3 ide usaha + estimasi HPP dan harga jualnya",
                      "Saya pemula dengan alat sederhana, mulai dari produk apa?",
                      "Bagaimana strategi jualan dan target pasar yang cocok?",
                    ]
                ).map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={sending}
                    onClick={() => void handleSendText(prompt)}
                    className="min-h-11 rounded-lg border border-zinc-400 px-3 py-1.5 text-left text-xs font-medium hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-600 dark:hover:bg-zinc-800"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Composer Form */}
        <form
          onSubmit={handleSubmit}
          className="space-y-2 border-t border-zinc-200 p-4 dark:border-zinc-800"
        >
          <label htmlFor="upcycling-chat-input" className="block text-xs font-medium">
            Tulis pertanyaan atau cerita rencana usaha Anda
          </label>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <textarea
              ref={inputRef}
              id="upcycling-chat-input"
              rows={2}
              maxLength={MAX_MESSAGE_CHARS}
              disabled={sending}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Contoh: Modal saya Rp200.000 dan cuma punya gunting + lem tembak, enaknya bikin produk apa?"
              className="min-h-11 w-full flex-1 resize-y rounded-lg border border-zinc-500 bg-background px-3 py-2 text-sm text-foreground disabled:opacity-60 dark:border-zinc-400"
            />
            {sending ? (
              <button
                type="button"
                onClick={handleStopStream}
                className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg border border-red-500 px-5 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
              >
                Hentikan
              </button>
            ) : (
              <button
                type="submit"
                disabled={!draft.trim()}
                className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-foreground px-5 py-2 text-sm font-medium text-background hover:opacity-90 disabled:opacity-50"
              >
                Kirim
              </button>
            )}
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Tekan Enter untuk mengirim (Shift + Enter untuk baris baru). Estimasi bisnis dari AI bersifat simulasi dan bukan jaminan keuntungan.
          </p>
        </form>
      </section>
    </div>
  );
}
