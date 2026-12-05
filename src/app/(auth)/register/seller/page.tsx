"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge, ErrorState } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";
import { AppServiceError, toServiceError, type ServiceError } from "@/types/domain";

const inputClass =
  "w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm text-foreground";

export default function RegisterSellerPage() {
  const router = useRouter();
  const { api, isMock } = useApp();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (!acceptedTerms) {
      setError({ code: "VALIDATION", message: "Anda wajib menyetujui ketentuan penggunaan SisaJadi." });
      return;
    }
    if (password !== confirmPassword) {
      setError({ code: "VALIDATION", message: "Konfirmasi kata sandi tidak sama." });
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.auth.signUpSeller({ name, email, phone, password });
      router.push("/seller/onboarding");
    } catch (err) {
      const normalized = err instanceof AppServiceError ? err : toServiceError(err);
      setError(normalized);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main lang="id" className="mx-auto my-8 w-full max-w-md px-4 sm:my-12">
      <section className="space-y-5 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-zinc-600 dark:text-zinc-400">SisaJadi</span>
            {isMock && <Badge tone="warning">DEMO / MOCK DATA</Badge>}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">Daftar Seller (UMKM)</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Buat akun penjual untuk menyalurkan bahan sisa produksi UMKM. Setelah daftar, Anda akan melengkapi profil usaha dan lokasi pickup.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block space-y-1 text-sm font-medium">
            <span>Nama penanggung jawab *</span>
            <input
              type="text"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-sm font-medium">
            <span>Email *</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-sm font-medium">
            <span>Nomor HP / WhatsApp *</span>
            <input
              type="tel"
              required
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="0812xxxxxxxx"
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-sm font-medium">
            <span>Kata sandi (min. 6 karakter) *</span>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-sm font-medium">
            <span>Konfirmasi kata sandi *</span>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className={inputClass}
            />
          </label>

          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(event) => setAcceptedTerms(event.target.checked)}
              className="mt-1"
            />
            <span>
              Saya menyetujui ketentuan platform SisaJadi dan memahami bahwa setiap pengajuan material wajib menyertakan deklarasi bebas bahan terlarang serta ditinjau admin.
            </span>
          </label>

          {error && <ErrorState error={error} />}

          <div className="flex flex-col gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background disabled:opacity-50"
            >
              {submitting ? "Mendaftarkan akun…" : "Daftar Seller"}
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
