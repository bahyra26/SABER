"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { Badge, ErrorState, LoadingState } from "@/components/shared/ui-states";
import { buildAuthHref, sanitizeNextPath } from "@/lib/utils/auth-redirect";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError } from "@/types/domain";

const inputClass =
  "min-h-11 w-full rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-sm text-[#24231d] placeholder:text-[#89877f] focus:border-[#807d4a] focus:outline-none";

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
    <AuthCardShell
      topBadge={
        verified ? (
          <Badge tone="success">Email Terverifikasi</Badge>
        ) : isMock ? (
          <Badge tone="warning">Mode Demo</Badge>
        ) : (
          <Badge tone="info">Verifikasi Email</Badge>
        )
      }
    >
      <div className="space-y-1.5">
        <h1 className="font-[family-name:var(--font-montserrat)] text-2xl font-bold tracking-tight text-[#24231d]">
          {verified ? "Email Berhasil Diverifikasi" : "Verifikasi Alamat Email"}
        </h1>
        <p className="text-sm leading-relaxed text-[#5c5a52]">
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
          className="rounded-xl border border-[#9cb894] bg-[#eef4ec] p-3.5 text-sm text-[#2c4c27]"
        >
          {effectiveStatusMessage}
        </p>
      )}

      {activeDemoNotice?.code && !verified && (
        <div className="space-y-1 rounded-xl border border-[#d4be74] bg-[#fbf7e8] p-3.5 text-xs text-[#80651f]">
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
            className="min-h-11 w-full rounded-xl bg-[#807d4a] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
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
            <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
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

          <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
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
            className="min-h-11 w-full rounded-xl bg-[#807d4a] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e] disabled:opacity-50"
          >
            {submitting ? "Memverifikasi kode..." : "Verifikasi Email"}
          </button>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
            <button
              type="button"
              disabled={resending || cooldownLeft > 0}
              onClick={() => void handleResend()}
              className="font-semibold text-[#807d4a] underline underline-offset-4 hover:text-[#6e6b3e] disabled:opacity-50"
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
                className="text-[#5c5a52] underline underline-offset-4 hover:text-[#24231d]"
              >
                Lanjutkan nanti
              </Link>
            )}
          </div>
        </form>
      )}
    </AuthCardShell>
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
