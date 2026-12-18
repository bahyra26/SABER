"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { Badge, ErrorState, LoadingState } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError } from "@/types/domain";

export default function AdminLoginPage() {
  const router = useRouter();
  const { api, hydrated, isMock } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);

  if (!hydrated) {
    return (
      <main lang="id" className="mx-auto my-12 w-full max-w-md px-4">
        <LoadingState message="Memuat halaman masuk admin…" />
      </main>
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.auth.signInAdmin(email, password);
      router.push("/admin/dashboard");
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdminDemo() {
    if (!isMock || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.auth.signInDemo("admin-1");
      router.push("/admin/dashboard");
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
          <Badge tone="danger">Akses Terbatas</Badge>
          {isMock && <Badge tone="warning">Mode Demo</Badge>}
        </>
      }
    >
      <div className="space-y-1.5">
        <h1 className="font-[family-name:var(--font-montserrat)] text-2xl font-bold tracking-tight text-[#24231d]">
          Masuk Admin &amp; Moderator
        </h1>
        <p className="text-sm leading-relaxed text-[#5c5a52]">
          Hanya akun admin yang diotorisasi server yang dapat masuk. Pendaftaran admin tidak dibuka untuk publik.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
          <span>Email admin *</span>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="admin@saber.web.id"
            className="min-h-11 w-full rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-sm text-[#24231d] placeholder:text-[#89877f] focus:border-[#807d4a] focus:outline-none"
          />
        </label>

        <div className="space-y-1.5 text-sm font-medium text-[#24231d]">
          <label htmlFor="admin-password" className="block">
            Kata sandi *
          </label>
          <div className="flex gap-2">
            <input
              id="admin-password"
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="min-h-11 w-full rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-sm text-[#24231d] focus:border-[#807d4a] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              className="shrink-0 rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-xs font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
            >
              {showPassword ? "Sembunyikan" : "Lihat"}
            </button>
          </div>
        </div>

        {error && <ErrorState error={error} />}

        <button
          type="submit"
          disabled={submitting}
          className="min-h-11 w-full rounded-xl bg-[#24231d] px-4 py-2.5 text-sm font-semibold text-[#fbf7e8] transition-colors hover:bg-[#3a382f] disabled:opacity-50"
        >
          {submitting ? "Memverifikasi akses…" : "Masuk Admin"}
        </button>
      </form>

      {isMock && (
        <div className="space-y-2 border-t border-dashed border-[#d4d0c3] pt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#5c5a52]">
            Fixture Admin Demo (Dev Only)
          </p>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleAdminDemo()}
            className="min-h-11 w-full rounded-xl border border-[#c9c7bf] bg-[#fbf7e8] px-3 py-2 text-xs font-semibold text-[#24231d] hover:bg-[#e9e8d9]"
          >
            Masuk Admin Demo
          </button>
        </div>
      )}

      <p className="text-xs text-[#5c5a52]">
        Bukan admin?{" "}
        <Link href="/login" className="font-semibold text-[#807d4a] underline underline-offset-4 hover:text-[#6e6b3e]">
          Kembali ke Login Pengguna
        </Link>{" "}
        atau{" "}
        <Link href="/" className="font-semibold text-[#24231d] underline underline-offset-4 hover:text-[#807d4a]">
          Ke Beranda
        </Link>
        .
      </p>
    </AuthCardShell>
  );
}
