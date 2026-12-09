"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { ServiceError } from "@/types/domain";

export type BadgeTone = "neutral" | "info" | "warning" | "danger" | "success";

const badgeClasses: Record<BadgeTone, string> = {
  neutral: "border-zinc-300 bg-zinc-100 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200",
  info: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200",
  warning: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200",
  danger: "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/60 dark:text-red-200",
  success:
    "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200",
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
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${badgeClasses[tone]}`}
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
    <header className="mb-6 flex flex-col gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        {backHref && (
          <Link
            href={backHref}
            className="inline-block text-sm text-zinc-600 underline underline-offset-4 hover:text-foreground dark:text-zinc-400"
          >
            ← {backLabel}
          </Link>
        )}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="text-sm text-zinc-600 dark:text-zinc-400">{description}</p>}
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
      className="rounded-xl border border-zinc-200 p-6 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400"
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
    <section className="rounded-xl border border-dashed border-zinc-300 p-6 text-center dark:border-zinc-700">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{description}</p>
      {actionLabel && actionHref && (
        <Link
          href={actionHref}
          className="mt-4 inline-block rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && !actionHref && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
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
      className="space-y-3 rounded-xl border border-red-300 bg-red-50 p-5 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="danger">{err.code}</Badge>
        <p className="font-medium">{err.message}</p>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-red-500 px-3 py-1.5 text-xs font-medium hover:bg-red-100 dark:hover:bg-red-900/40"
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
      <section className="space-y-4 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
        <Badge tone={kind === "forbidden" ? "danger" : "warning"}>
          {kind === "forbidden" ? "Akses Ditolak" : "Perlu Masuk"}
        </Badge>
        <h1 className="text-xl font-semibold">{resolvedTitle}</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">{resolvedDescription}</p>
        <div className="flex flex-wrap gap-3">
          <Link
            href={loginHref}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background hover:opacity-90"
          >
            {kind === "unauthenticated" && registerHref ? "Masuk" : "Ke Halaman Masuk"}
          </Link>
          {kind === "unauthenticated" && registerHref ? (
            <Link
              href={registerHref}
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
            >
              Daftar Akun Baru
            </Link>
          ) : (
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-zinc-400 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Ganti Akun
            </Link>
          )}
          {backHref && (
            <Link
              href={backHref}
              className="inline-flex min-h-11 items-center justify-center rounded-lg px-2 py-2 text-sm font-medium text-zinc-700 underline underline-offset-4 hover:text-foreground dark:text-zinc-300"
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
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="w-full max-w-md space-y-4 rounded-xl border border-zinc-300 bg-background p-5 shadow-lg dark:border-zinc-700">
        <h2 id="confirm-dialog-title" className="text-lg font-semibold">
          {title}
        </h2>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">{description}</p>
        {requireReason && (
          <label className="block space-y-1 text-sm font-medium">
            <span>{reasonLabel}</span>
            <textarea
              rows={3}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                setError("");
              }}
              className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
            />
          </label>
        )}
        {error && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-300">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setReason("");
              setError("");
              onCancel();
            }}
            className="rounded-lg border border-zinc-400 px-3 py-2 text-sm font-medium disabled:opacity-50"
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
            className="rounded-lg bg-foreground px-3 py-2 text-sm font-medium text-background disabled:opacity-50"
          >
            {busy ? "Memproses…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
