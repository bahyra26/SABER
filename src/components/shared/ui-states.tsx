"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import type { ServiceError } from "@/types/domain";

export type BadgeTone = "neutral" | "info" | "warning" | "danger" | "success";

const badgeClasses: Record<BadgeTone, string> = {
  neutral: "border-[#d4d0c3] bg-[#e9e8d9] text-[#24231d]",
  info: "border-[#c4d4de] bg-[#eef5f8] text-[#244454]",
  warning: "border-[#d4be74] bg-[#fbf7e8] text-[#80651f]",
  danger: "border-[#d9a69b] bg-[#fdf2f0] text-[#713d2f]",
  success: "border-[#9cb894] bg-[#eef4ec] text-[#2c4c27]",
};

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: BadgeTone;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badgeClasses[tone]}`}
    >
      {children}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  backHref,
  backLabel = "Kembali",
  actions,
}: {
  title: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-3 border-b border-[#e5e2d7] pb-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        {backHref && (
          <Link
            href={backHref}
            className="inline-block text-sm font-medium text-[#5c5a52] underline underline-offset-4 transition-colors hover:text-[#807d4a]"
          >
            ← {backLabel}
          </Link>
        )}
        <h1 className="font-[family-name:var(--font-montserrat)] text-2xl font-bold tracking-tight text-[#24231d]">
          {title}
        </h1>
        {description && <p className="text-sm text-[#5c5a52]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function LoadingState({ message = "Memuat data…" }: { message?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl border border-[#e5e2d7] bg-white p-6 text-sm text-[#5c5a52] shadow-[0_6px_24px_-14px_rgba(36,35,29,0.08)]"
    >
      {message}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
}) {
  return (
    <section className="rounded-2xl border border-dashed border-[#c9c7bf] bg-white p-7 text-center">
      <h2 className="font-[family-name:var(--font-montserrat)] text-base font-bold text-[#24231d]">
        {title}
      </h2>
      <p className="mt-1.5 text-sm text-[#5c5a52]">{description}</p>
      {actionLabel && actionHref && (
        <Link
          href={actionHref}
          className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#807d4a] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && !actionHref && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#807d4a] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
        >
          {actionLabel}
        </button>
      )}
    </section>
  );
}

export function ErrorState({
  error,
  onRetry,
}: {
  error: ServiceError | string;
  onRetry?: () => void;
}) {
  const err: ServiceError =
    typeof error === "string" ? { code: "UNKNOWN", message: error } : error;
  return (
    <section
      role="alert"
      className="space-y-3 rounded-2xl border border-[#d9a69b] bg-[#fdf2f0] p-5 text-sm text-[#713d2f]"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="danger">{err.code}</Badge>
        <p className="font-medium">{err.message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-9 items-center rounded-xl border border-[#c47a6b] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#713d2f] transition-colors hover:bg-[#fae5e0]"
        >
          Coba lagi
        </button>
      )}
    </section>
  );
}

export function AuthGuardState({
  kind,
  loginHref,
  registerHref,
  expectedRoleLabel,
  currentRoleLabel,
  title,
  description,
  backHref,
  backLabel,
}: {
  kind: "unauthenticated" | "forbidden";
  loginHref: string;
  registerHref?: string;
  expectedRoleLabel: string;
  currentRoleLabel?: string;
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
}) {
  const resolvedTitle =
    title ??
    (kind === "forbidden"
      ? "Peran akun tidak sesuai untuk area ini"
      : `Masuk sebagai ${expectedRoleLabel}`);
  const resolvedDescription =
    description ??
    (kind === "forbidden"
      ? `Halaman ini khusus ${expectedRoleLabel}. Akun Anda saat ini masuk sebagai ${currentRoleLabel ?? "peran lain"}.`
      : `Anda harus masuk sebagai ${expectedRoleLabel} untuk mengakses halaman ini.`);

  return (
    <main lang="id" className="mx-auto my-12 w-full max-w-lg px-4">
      <section className="space-y-4 rounded-[28px] border border-[#e5e2d7] bg-white p-7 shadow-[0_18px_45px_-20px_rgba(36,35,29,0.12)]">
        <Badge tone={kind === "forbidden" ? "danger" : "warning"}>
          {kind === "forbidden" ? "Akses Ditolak" : "Perlu Masuk"}
        </Badge>
        <h1 className="font-[family-name:var(--font-montserrat)] text-xl font-bold text-[#24231d]">
          {resolvedTitle}
        </h1>
        <p className="text-sm leading-relaxed text-[#5c5a52]">{resolvedDescription}</p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link
            href={loginHref}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#807d4a] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
          >
            {kind === "unauthenticated" && registerHref ? "Masuk" : "Ke Halaman Masuk"}
          </Link>
          {kind === "unauthenticated" && registerHref ? (
            <Link
              href={registerHref}
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#c9c7bf] bg-white px-5 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
            >
              Daftar Akun Baru
            </Link>
          ) : (
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#c9c7bf] bg-white px-5 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
            >
              Ganti Akun
            </Link>
          )}
          {backHref && (
            <Link
              href={backHref}
              className="inline-flex min-h-11 items-center justify-center rounded-xl px-2 py-2 text-sm font-medium text-[#5c5a52] underline underline-offset-4 transition-colors hover:text-[#24231d]"
            >
              {backLabel ?? "Kembali ke Katalog"}
            </Link>
          )}
        </div>
      </section>
    </main>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Ya, Lanjutkan",
  cancelLabel = "Batal",
  requireReason = false,
  reasonLabel = "Alasan / catatan wajib",
  onConfirm,
  onCancel,
  busy = false,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  requireReason?: boolean;
  reasonLabel?: string;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  busy?: boolean;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open || busy) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setReason("");
        setError("");
        onCancel();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#24231d]/45 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md space-y-4 rounded-[24px] border border-[#e5e2d7] bg-white p-6 shadow-[0_24px_60px_-20px_rgba(36,35,29,0.28)]">
        <h2
          id="confirm-dialog-title"
          className="font-[family-name:var(--font-montserrat)] text-lg font-bold text-[#24231d]"
        >
          {title}
        </h2>
        <p className="text-sm leading-relaxed text-[#5c5a52]">{description}</p>
        {requireReason && (
          <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
            <span>{reasonLabel}</span>
            <textarea
              rows={3}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                setError("");
              }}
              className="w-full rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2.5 text-sm text-[#24231d] focus:border-[#807d4a] focus:outline-none"
            />
          </label>
        )}
        {error && (
          <p role="alert" className="text-xs font-medium text-[#713d2f]">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setReason("");
              setError("");
              onCancel();
            }}
            className="inline-flex min-h-11 items-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (requireReason && !reason.trim()) {
                setError("Alasan atau catatan wajib diisi.");
                return;
              }
              const val = reason.trim();
              setReason("");
              setError("");
              onConfirm(val);
            }}
            className="inline-flex min-h-11 items-center rounded-xl bg-[#807d4a] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e] disabled:opacity-50"
          >
            {busy ? "Memproses…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
