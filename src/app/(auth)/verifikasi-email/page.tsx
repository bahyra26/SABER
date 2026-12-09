"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Badge, ErrorState, LoadingState } from "@/components/shared/ui-states";
import { buildAuthHref, sanitizeNextPath } from "@/lib/utils/auth-redirect";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError } from "@/types/domain";

const inputClass =
  "w-full rounded-lg border border-zinc-500 bg-background px-3 py-2 text-sm text-foreground dark:border-zinc-400";

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { api, hydrated, isMock, sessionUser } = useApp();

  const tokenFromUrl = searchParams.get("token")?.trim() ?? "";
  const fromRegister = searchParams.get("from") === "register";
  const nextPath = sanitizeNextPath(searchParams.get("next"));

  const initialNotice = useMemo(
    () => (hydrated ? api.auth.getLastAuthNotice() : null),
    [hydrated, api],
  );

  const [emailInput, setEmailInput] = useState("");
  const [code, setCode] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [verifiedLocally, setVerifiedLocally] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [resendDemoNotice, setResendDemoNotice] = useState<{ code?: string; notice?: string } | null>(null);
  const [error, setError] = useState<ServiceError | null>(null);
  const attemptedTokenRef = useRef<string | null>(null);

  const verified = verifiedLocally || Boolean(sessionUser?.emailVerified);
  const email = emailInput || initialNotice?.email || "";
  const effectiveEmail = sessionUser?.email || email;

  const activeDemoNotice =
    resendDemoNotice ??
    (initialNotice?.demoCode
      ? { code: initialNotice.demoCode, notice: initialNotice.notice }
      : null);

  const effectiveStatusMessage =
    statusMessage ||
    (!verified && initialNotice?.deliveryMode === "resend"
      ? `Kode OTP 6 digit dan tautan verifikasi telah dikirim ke ${effectiveEmail || "email Anda"}. Periksa kotak masuk atau folder spam.`
      : "");

  useEffect(() => {
    if (!hydrated || !tokenFromUrl || verified) return;
    if (attemptedTokenRef.current === tokenFromUrl) return;
    attemptedTokenRef.current = tokenFromUrl;

    let active = true;
    void api.auth
      .verifyEmailByToken(tokenFromUrl)
      .then(() => {
        if (!active) return;
        setVerifiedLocally(true);
        setStatusMessage("Email akun Anda berhasil diverifikasi melalui tautan email.");
      })
      .catch((err) => {
        if (!active) return;
        setError(toServiceError(err));
      });
    return () => {
      active = false;
    };
  }, [hydrated, tokenFromUrl, verified, api]);

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownLeft]);

  async function handleVerifyCode(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    const cleaned = code.replace(/\D/g, "").slice(0, 6);
    if (cleaned.length !== 6) {
      setError({ code: "VALIDATION", message: "Masukkan 6 digit kode OTP verifikasi." });
      return;
    }
    if (!sessionUser && !email.trim()) {
      setError({ code: "VALIDATION", message: "Masukkan email akun yang ingin diverifikasi." });
      return;
    }
    setSubmitting(true);
    setError(null);
    setStatusMessage("");
    try {
      await api.auth.verifyEmailByCode(cleaned, sessionUser ? undefined : email.trim());
      setVerifiedLocally(true);
      setStatusMessage("Email akun Anda berhasil diverifikasi.");
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    if (resending || cooldownLeft > 0) return;
    if (!sessionUser && !email.trim()) {
      setError({ code: "VALIDATION", message: "Masukkan email terdaftar terlebih dahulu." });
      return;
    }
    setResending(true);
    setError(null);
    setStatusMessage("");
    try {
      const res = await api.auth.resendVerificationEmail(sessionUser ? undefined : email.trim());
      setCooldownLeft(res.cooldownSeconds || 60);
      if (res.demoCode) {
        setResendDemoNotice({ code: res.demoCode, notice: res.notice });
      } else {
        setStatusMessage(
          `Kode verifikasi baru telah dikirim ke ${effectiveEmail || "email Anda"}.`,
        );
      }
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setResending(false);
    }
  }

  if (!hydrated) {
    return (
      <main lang="id" className="mx-auto my-12 w-full max-w-md px-4">
        <LoadingState message="Memeriksa status verifikasi email..." />
      </main>
    );
  }

  const nextDestination = sessionUser
    ? sessionUser.buyerProfileCompleted || sessionUser.profileCompleted
      ? (nextPath ?? "/buyer/marketplace")
      : nextPath
        ? `/buyer/onboarding?next=${encodeURIComponent(nextPath)}`
        : "/buyer/onboarding"
    : buildAuthHref("/login", nextPath);

  return (
    <main lang="id" className="mx-auto my-8 w-full max-w-md px-4 sm:my-12">
      <section className="space-y-5 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/"
              className="text-sm font-semibold text-zinc-700 underline underline-offset-4 hover:text-foreground dark:text-zinc-300 dark:hover:text-foreground"
            >
              Beranda SABER
            </Link>
            {verified ? (
              <Badge tone="success">Email Terverifikasi</Badge>
            ) : isMock ? (
              <Badge tone="warning">DEMO / MOCK DATA</Badge>
            ) : (
              <Badge tone="info">Verifikasi Email</Badge>
            )}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {verified ? "Email Berhasil Diverifikasi" : "Verifikasi Alamat Email"}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {verified
              ? "Alamat email akun SABER Anda sudah aktif dan terverifikasi."
              : fromRegister
                ? `Kami telah mengirimkan kode OTP 6 digit dan tautan verifikasi ke ${effectiveEmail || "email Anda"}.`
                : "Masukkan kode OTP 6 digit yang dikirim ke email Anda, atau klik tautan verifikasi dari kotak masuk."}
          </p>
        </div>

        {effectiveStatusMessage && (
          <p
            role="status"
            className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            {effectiveStatusMessage}
          </p>
        )}

        {activeDemoNotice?.code && !verified && (
          <div className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-semibold">Kode OTP Pratinjau: {activeDemoNotice.code}</p>
            {activeDemoNotice.notice && <p>{activeDemoNotice.notice}</p>}
          </div>
        )}

        {error && <ErrorState error={error} />}

        {verified ? (
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => router.push(nextDestination)}
              className="min-h-11 w-full rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background"
            >
              {sessionUser
                ? sessionUser.buyerProfileCompleted || sessionUser.profileCompleted
                  ? "Lanjut ke Marketplace"
                  : "Lanjut Lengkapi Profil Pembeli"
                : "Masuk ke Akun SABER"}
            </button>
          </div>
        ) : (
          <form onSubmit={handleVerifyCode} className="space-y-4">
            {!sessionUser && (
              <label className="block space-y-1 text-sm font-medium">
                <span>Email terdaftar *</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmailInput(event.target.value)}
                  placeholder="nama@contoh.id"
                  className={inputClass}
                />
              </label>
            )}

            <label className="block space-y-1 text-sm font-medium">
              <span>Kode OTP 6 digit *</span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                className={`${inputClass} font-mono text-center text-lg tracking-[0.35em]`}
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 w-full rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background disabled:opacity-50"
            >
              {submitting ? "Memverifikasi kode..." : "Verifikasi Email"}
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <button
                type="button"
                disabled={resending || cooldownLeft > 0}
                onClick={() => void handleResend()}
                className="font-medium underline underline-offset-4 disabled:opacity-50"
              >
                {resending
                  ? "Mengirim ulang..."
                  : cooldownLeft > 0
                    ? `Kirim ulang dalam ${cooldownLeft} dtk`
                    : "Kirim ulang kode verifikasi"}
              </button>
              {sessionUser && (
                <Link
                  href={nextDestination}
                  className="text-zinc-600 underline underline-offset-4 dark:text-zinc-400"
                >
                  Lanjutkan nanti
                </Link>
              )}
            </div>
          </form>
        )}
      </section>
    </main>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <main lang="id" className="mx-auto my-12 w-full max-w-md px-4">
          <LoadingState message="Memuat halaman verifikasi email..." />
        </main>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
