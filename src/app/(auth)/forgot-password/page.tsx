"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Badge, ErrorState } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError } from "@/types/domain";

export default function ForgotPasswordPage() {
  const { api, isMock } = useApp();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState("");
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [error, setError] = useState<ServiceError | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setNotice("");
    setDemoCode(null);
    try {
      const res = await api.auth.requestPasswordReset(email);
      setNotice(res.message);
      if (res.demoCode) setDemoCode(res.demoCode);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main lang="id" className="mx-auto my-12 w-full max-w-md px-4">
      <section className="space-y-5 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/"
              className="text-sm font-semibold text-zinc-700 underline underline-offset-4 hover:text-foreground dark:text-zinc-300 dark:hover:text-foreground"
            >
              Beranda SABER
            </Link>
            {isMock && <Badge tone="warning">DEMO / MOCK DATA</Badge>}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Lupa Kata Sandi</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Masukkan email terdaftar untuk meminta pengaturan ulang kata sandi.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1 text-sm font-medium">
            <span>Email terdaftar *</span>
            <input
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
            />
          </label>
          {error && <ErrorState error={error} />}
          {notice && (
            <div role="status" className="space-y-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
              <p>{notice}</p>
              {demoCode && (
                <p className="font-mono text-xs font-semibold">Kode OTP Pratinjau: {demoCode}</p>
              )}
              {!isMock && (
                <Link
                  href={`/reset-password?email=${encodeURIComponent(email.trim())}`}
                  className="inline-flex text-xs font-semibold underline underline-offset-4"
                >
                  Masukkan kode OTP dan buat kata sandi baru
                </Link>
              )}
            </div>
          )}
          <div className="flex flex-col gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background disabled:opacity-50"
            >
              {submitting ? "Mengirim permintaan…" : "Kirim Permintaan Reset"}
            </button>
            <Link
              href="/login"
              className="w-full rounded-lg border border-zinc-400 px-4 py-2 text-center text-sm font-medium"
            >
              Kembali Masuk
            </Link>
          </div>
        </form>
      </section>
    </main>
  );
}
