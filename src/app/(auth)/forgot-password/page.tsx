"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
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
    <AuthCardShell
      topBadge={
        <>
          <Badge tone="neutral">Pemulihan Akun</Badge>
          {isMock && <Badge tone="warning">Mode Demo</Badge>}
        </>
      }
    >
      <div className="space-y-1.5">
        <h1 className="font-[family-name:var(--font-montserrat)] text-2xl font-bold tracking-tight text-[#24231d]">
          Lupa Kata Sandi
        </h1>
        <p className="text-sm leading-relaxed text-[#5c5a52]">
          Masukkan email terdaftar untuk meminta pengaturan ulang kata sandi.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
          <span>Email terdaftar *</span>
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="nama@contoh.id"
            className="min-h-11 w-full rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-sm text-[#24231d] placeholder:text-[#89877f] focus:border-[#807d4a] focus:outline-none"
          />
        </label>
        {error && <ErrorState error={error} />}
        {notice && (
          <div role="status" className="space-y-2 rounded-xl border border-[#9cb894] bg-[#eef4ec] p-3.5 text-sm text-[#2c4c27]">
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
        <div className="flex flex-col gap-2.5 pt-1">
          <button
            type="submit"
            disabled={submitting}
            className="min-h-11 w-full rounded-xl bg-[#807d4a] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e] disabled:opacity-50"
          >
            {submitting ? "Mengirim permintaan…" : "Kirim Permintaan Reset"}
          </button>
          <Link
            href="/login"
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-center text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
          >
            Kembali Masuk
          </Link>
        </div>
      </form>
    </AuthCardShell>
  );
}
