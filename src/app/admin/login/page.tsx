"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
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
    <main lang="id" className="mx-auto my-12 w-full max-w-md px-4">
      <section className="space-y-5 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <Badge tone="danger">Akses Terbatas</Badge>
            {isMock && <Badge tone="warning">DEMO / MOCK DATA</Badge>}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Masuk Admin & Moderator</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Hanya akun admin yang diotorisasi server yang dapat masuk. Pendaftaran admin tidak dibuka untuk publik.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1 text-sm font-medium">
            <span>Email admin *</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
            />
          </label>

          <div className="space-y-1 text-sm font-medium">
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
                className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="shrink-0 rounded-lg border border-zinc-400 px-3 py-2 text-xs font-medium"
              >
                {showPassword ? "Sembunyikan" : "Lihat"}
              </button>
            </div>
          </div>

          {error && <ErrorState error={error} />}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background disabled:opacity-50"
          >
            {submitting ? "Memverifikasi akses…" : "Masuk Admin"}
          </button>
        </form>

        {isMock && (
          <div className="space-y-2 border-t border-dashed border-zinc-300 pt-4 dark:border-zinc-700">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
              Fixture Admin Demo (Dev Only)
            </p>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleAdminDemo()}
              className="w-full rounded-lg border border-zinc-400 px-3 py-2 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Masuk Admin Demo
            </button>
          </div>
        )}

        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          Bukan admin?{" "}
          <Link href="/login" className="font-medium underline underline-offset-4">
            Kembali ke Login Pengguna
          </Link>{" "}
          atau{" "}
          <Link href="/" className="font-medium underline underline-offset-4">
            Ke Beranda
          </Link>
          .
        </p>
      </section>
    </main>
  );
}
