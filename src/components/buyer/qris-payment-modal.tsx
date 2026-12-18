"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { Badge, ErrorState } from "@/components/shared/ui-states";
import { formatIdr } from "@/lib/utils/format";
import { toServiceError, type OrderVM, type ServiceError } from "@/types/domain";

type QrisPaymentModalProps = {
  open: boolean;
  order: OrderVM;
  onClose: () => void;
  onConfirmPayment: () => Promise<OrderVM>;
  onSuccessAction?: () => void;
  successActionLabel?: string;
};

const QR_SIZE = 25;
const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const INITIAL_SECONDS = 15 * 60;

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

function buildDummyQrMatrix(seedText: string): boolean[][] {
  const grid: boolean[][] = Array.from({ length: QR_SIZE }, () =>
    Array.from({ length: QR_SIZE }, () => false),
  );
  const reserved: boolean[][] = Array.from({ length: QR_SIZE }, () =>
    Array.from({ length: QR_SIZE }, () => false),
  );

  function placeFinder(startR: number, startC: number) {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = startR + r;
        const cc = startC + c;
        if (rr < 0 || rr >= QR_SIZE || cc < 0 || cc >= QR_SIZE) continue;
        reserved[rr][cc] = true;
        const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        if (!inside) {
          grid[rr][cc] = false;
        } else {
          const isOuter = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[rr][cc] = isOuter || isCenter;
        }
      }
    }
  }

  placeFinder(0, 0);
  placeFinder(0, QR_SIZE - 7);
  placeFinder(QR_SIZE - 7, 0);

  // Alignment pattern (bottom-right)
  const alignCenter = QR_SIZE - 7;
  for (let r = -2; r <= 2; r += 1) {
    for (let c = -2; c <= 2; c += 1) {
      const rr = alignCenter + r;
      const cc = alignCenter + c;
      reserved[rr][cc] = true;
      const isBorder = Math.abs(r) === 2 || Math.abs(c) === 2;
      grid[rr][cc] = isBorder || (r === 0 && c === 0);
    }
  }

  // Timing patterns
  for (let i = 8; i < QR_SIZE - 8; i += 1) {
    reserved[6][i] = true;
    grid[6][i] = i % 2 === 0;
    reserved[i][6] = true;
    grid[i][6] = i % 2 === 0;
  }

  // Center badge quiet zone (3x3) for clean SABER mark
  const mid = Math.floor(QR_SIZE / 2);
  for (let r = mid - 2; r <= mid + 2; r += 1) {
    for (let c = mid - 2; c <= mid + 2; c += 1) {
      reserved[r][c] = true;
      grid[r][c] = false;
    }
  }

  // Deterministic Mulberry32 fill for remaining modules
  let state = hashString(`SABER-QRIS-${seedText}`);
  const nextBit = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) > 0.48;
  };

  for (let r = 0; r < QR_SIZE; r += 1) {
    for (let c = 0; c < QR_SIZE; c += 1) {
      if (!reserved[r][c]) {
        grid[r][c] = nextBit();
      }
    }
  }
  return grid;
}

function formatCountdown(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function QrisPaymentModal(props: QrisPaymentModalProps) {
  if (!props.open) return null;
  return <QrisPaymentModalInner key={props.order.id} {...props} />;
}

function QrisPaymentModalInner({
  order,
  onClose,
  onConfirmPayment,
  onSuccessAction,
  successActionLabel = "Lihat Detail Pesanan",
}: QrisPaymentModalProps) {
  const [step, setStep] = useState<"scan" | "verifying" | "success">(
    order.paymentStatus === "paid" ? "success" : "scan",
  );
  const [proofName, setProofName] = useState("");
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<ServiceError | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(INITIAL_SECONDS);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const qrMatrix = useMemo(
    () => buildDummyQrMatrix(`${order.id}-${order.total}`),
    [order.id, order.total],
  );

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (step !== "scan") return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [step]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && step !== "verifying") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [step, onClose]);

  async function processPaymentConfirmation() {
    setStep("verifying");
    setError(null);
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const delayMs = reducedMotion ? 120 : 750;
    try {
      await Promise.all([
        onConfirmPayment(),
        new Promise((resolve) => window.setTimeout(resolve, delayMs)),
      ]);
      setStep("success");
    } catch (err) {
      setError(toServiceError(err));
      setStep("scan");
    }
  }

  function handleProofSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError({
        code: "VALIDATION",
        message: "Bukti pembayaran harus berupa file gambar (JPG, PNG, atau WebP).",
      });
      return;
    }
    if (file.size > MAX_PROOF_BYTES) {
      setError({
        code: "VALIDATION",
        message: "Ukuran file bukti pembayaran maksimal 5 MB.",
      });
      return;
    }

    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const nextUrl = URL.createObjectURL(file);
    previewUrlRef.current = nextUrl;
    setProofPreviewUrl(nextUrl);
    setProofName(file.name);
    void processPaymentConfirmation();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qris-payment-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#24231d]/60 p-4 backdrop-blur-[2px]"
      onClick={() => {
        if (step !== "verifying") onClose();
      }}
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-[28px] border border-[#e5e2d7] bg-[#fbf7e8] p-5 text-[#24231d] shadow-[0_24px_60px_-20px_rgba(36,35,29,0.45)] sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="qris-payment-title"
                className="font-[family-name:var(--font-montserrat)] text-lg font-bold text-[#24231d]"
              >
                {step === "success" ? "Pembayaran Berhasil" : "Pembayaran QRIS"}
              </h2>
              <Badge tone={step === "success" ? "success" : "warning"}>
                {step === "success" ? "Terverifikasi" : "Simulasi Demo"}
              </Badge>
            </div>
            <p className="text-xs text-[#5c5a52]">
              SABER Marketplace · {order.sellerName}
            </p>
          </div>

          {step !== "verifying" && (
            <button
              type="button"
              aria-label="Tutup popup pembayaran QRIS"
              onClick={onClose}
              className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-[#d4d0c3] bg-white text-sm font-semibold text-[#45433b] transition-colors hover:bg-[#f1f0ea] hover:text-[#24231d]"
            >
              ×
            </button>
          )}
        </div>

        {/* Amount Summary Strip */}
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-[#e5e2d7] bg-white px-4 py-3">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#5c5a52]">Total Tagihan</p>
            <p className="font-[family-name:var(--font-montserrat)] text-lg font-bold text-[#24231d]">
              {formatIdr(order.total)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-medium text-[#5c5a52]">Ref Pesanan</p>
            <p className="max-w-[140px] truncate font-mono text-xs font-semibold text-[#45433b]">
              {order.id}
            </p>
          </div>
        </div>

        {error && (
          <div className="mt-4">
            <ErrorState error={error} />
          </div>
        )}

        {step === "scan" && (
          <div className="mt-4 space-y-4">
            {/* Dummy QRIS Card */}
            <div className="rounded-2xl border border-[#e5e2d7] bg-white p-4 text-center shadow-[0_6px_22px_-12px_rgba(36,35,29,0.12)]">
              <div className="mb-3 flex items-center justify-between border-b border-[#f1f0ea] pb-2.5 text-left">
                <div>
                  <p className="font-[family-name:var(--font-montserrat)] text-sm font-extrabold tracking-wide text-[#24231d]">
                    QRIS
                  </p>
                  <p className="text-[10px] font-medium text-[#5c5a52]">
                    NMID: ID10260000SABER
                  </p>
                </div>
                <span className="rounded-full bg-[#fbf7e8] px-2.5 py-1 font-mono text-xs font-semibold text-[#80651f]">
                  {formatCountdown(secondsLeft)}
                </span>
              </div>

              <div className="mx-auto inline-flex flex-col items-center rounded-2xl border border-[#e5e2d7] bg-white p-3">
                <svg
                  role="img"
                  aria-label={`Kode QRIS dummy untuk pesanan ${order.id}`}
                  viewBox={`0 0 ${QR_SIZE + 2} ${QR_SIZE + 2}`}
                  className="size-48 sm:size-52"
                  shapeRendering="crispEdges"
                >
                  <rect width={QR_SIZE + 2} height={QR_SIZE + 2} fill="#ffffff" />
                  {qrMatrix.map((row, r) =>
                    row.map((filled, c) =>
                      filled ? (
                        <rect
                          key={`${r}-${c}`}
                          x={c + 1}
                          y={r + 1}
                          width={1}
                          height={1}
                          fill="#24231d"
                        />
                      ) : null,
                    ),
                  )}
                  <rect
                    x={Math.floor(QR_SIZE / 2) - 1}
                    y={Math.floor(QR_SIZE / 2) - 1}
                    width={5}
                    height={5}
                    rx={1}
                    fill="#807d4a"
                  />
                  <text
                    x={Math.floor(QR_SIZE / 2) + 1.5}
                    y={Math.floor(QR_SIZE / 2) + 2.4}
                    textAnchor="middle"
                    fontSize="2.5"
                    fontWeight="800"
                    fill="#ffffff"
                  >
                    S
                  </text>
                </svg>
              </div>

              <p className="mt-2.5 text-[11px] leading-relaxed text-[#5c5a52]">
                QRIS simulasi demo tanpa memotong saldo nyata. Unggah gambar bukti pembayaran di bawah untuk langsung menyelesaikan pesanan.
              </p>
            </div>

            {/* Proof Upload Area */}
            <div className="rounded-2xl border border-dashed border-[#807d4a] bg-white/90 p-4">
              <p className="text-xs font-semibold text-[#24231d]">
                Langkah Akhir: Unggah Bukti Pembayaran
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#5c5a52]">
                Pilih foto atau screenshot bukti transfer (JPG/PNG/WebP). Status pembayaran akan otomatis terverifikasi setelah diunggah.
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleProofSelected}
                className="sr-only"
                aria-label="Unggah file bukti pembayaran"
              />

              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#807d4a] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    className="size-4 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M10 13V4m0 0L6.5 7.5M10 4l3.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M4 13.5v1.5A1.5 1.5 0 005.5 16.5h9a1.5 1.5 0 001.5-1.5v-1.5" strokeLinecap="round" />
                  </svg>
                  <span>Unggah Bukti Pembayaran</span>
                </button>
                {proofPreviewUrl && error && (
                  <button
                    type="button"
                    onClick={() => void processPaymentConfirmation()}
                    className="inline-flex min-h-11 items-center rounded-xl border border-[#807d4a] bg-[#fbf7e8] px-4 py-2 text-xs font-semibold text-[#24231d] hover:bg-[#e9e8d9]"
                  >
                    Coba Lagi
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {step === "verifying" && (
          <div className="mt-5 flex flex-col items-center rounded-2xl border border-[#e5e2d7] bg-white px-5 py-8 text-center">
            <div className="size-11 animate-spin rounded-full border-4 border-[#e9e8d9] border-t-[#807d4a] motion-reduce:animate-none" />
            <p className="mt-4 font-[family-name:var(--font-montserrat)] text-base font-bold text-[#24231d]">
              Memverifikasi Bukti Pembayaran...
            </p>
            {proofName && (
              <p className="mt-1 max-w-full truncate text-xs text-[#5c5a52]">
                File: {proofName}
              </p>
            )}
            {proofPreviewUrl && (
              <div className="mt-4 overflow-hidden rounded-xl border border-[#e5e2d7]">
                <Image
                  src={proofPreviewUrl}
                  alt="Pratinjau bukti pembayaran"
                  width={120}
                  height={120}
                  unoptimized
                  className="size-24 object-cover"
                />
              </div>
            )}
          </div>
        )}

        {step === "success" && (
          <div className="mt-5 space-y-4">
            <div className="flex flex-col items-center rounded-2xl border border-[#b8c49e] bg-white px-5 py-6 text-center">
              <div className="inline-flex size-14 items-center justify-center rounded-full bg-[#eef3e3] text-[#4d6229]">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="size-8"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <h3 className="mt-3 font-[family-name:var(--font-montserrat)] text-lg font-bold text-[#24231d]">
                Pembayaran Berhasil Diverifikasi
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#5c5a52]">
                Bukti pembayaran diterima (Mode Demo). Kontak WhatsApp dan alamat pickup penjual kini sudah terbuka pada detail pesanan.
              </p>

              {proofPreviewUrl && (
                <div className="mt-4 flex w-full items-center gap-3 rounded-xl border border-[#e5e2d7] bg-[#fbf7e8] p-2.5 text-left">
                  <Image
                    src={proofPreviewUrl}
                    alt="Bukti pembayaran terunggah"
                    width={48}
                    height={48}
                    unoptimized
                    className="size-12 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#24231d]">
                      {proofName || "bukti-pembayaran.jpg"}
                    </p>
                    <p className="text-[11px] font-medium text-[#4d6229]">
                      Otomatis disetujui · Lunas
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (onSuccessAction) onSuccessAction();
                  else onClose();
                }}
                className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-[#807d4a] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
              >
                {successActionLabel}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-sm font-semibold text-[#24231d] hover:bg-[#f1f0ea]"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
