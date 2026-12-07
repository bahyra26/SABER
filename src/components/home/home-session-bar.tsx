"use client";

import Link from "next/link";
import { useState } from "react";
import { ErrorState } from "@/components/shared/ui-states";
import { roleLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError, type UserVM } from "@/types/domain";

function buyerRouteForUser(user: UserVM): string {
  const buyerDone =
    user.buyerProfileCompleted ?? (user.role === "seller" ? true : user.profileCompleted);
  return buyerDone ? "/buyer/marketplace" : "/buyer/onboarding";
}

export function HomeSessionBar() {
  const { hydrated, isMock, sessionUser, sellerSessionVerified, api } = useApp();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    setError(null);
    try {
      await api.auth.signOut();
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="min-h-20 rounded-lg border border-zinc-300 bg-zinc-50 p-4 text-sm dark:border-zinc-700 dark:bg-zinc-900">
      {!hydrated ? (
        <p role="status" aria-live="polite" className="text-zinc-700 dark:text-zinc-300">
          Memeriksa status sesi akun Anda...
        </p>
      ) : sessionUser ? (
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="font-medium text-foreground">
                Sesi aktif: {sessionUser.name} ({roleLabels[sessionUser.role]})
              </p>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                {sessionUser.role === "admin"
                  ? "Anda masuk sebagai admin platform dan dapat langsung membuka panel moderasi."
                  : sessionUser.role === "seller"
                    ? "Akun Anda aktif sebagai Pembeli sekaligus Penjual UMKM. Verifikasi ulang diperlukan untuk membuka area Penjual."
                    : "Anda masuk sebagai Pembeli. Ingin berjualan bahan sisa? Verifikasi akun dan lengkapi data toko untuk menjadi Penjual."}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {sessionUser.role === "admin" ? (
                <Link
                  href="/admin/dashboard"
                  className="inline-flex min-h-11 items-center justify-center rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 active:opacity-80 motion-reduce:transition-none"
                >
                  Buka Area Admin
                </Link>
              ) : (
                <>
                  <Link
                    href={buyerRouteForUser(sessionUser)}
                    className="inline-flex min-h-11 items-center justify-center rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 active:opacity-80 motion-reduce:transition-none"
                  >
                    Buka Area Pembeli
                  </Link>
                  <Link
                    href={
                      sessionUser.role === "seller" && sellerSessionVerified
                        ? "/seller/dashboard"
                        : "/register/seller"
                    }
                    className="inline-flex min-h-11 items-center justify-center rounded-md border border-zinc-500 px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-zinc-200 active:bg-zinc-300 motion-reduce:transition-none dark:border-zinc-400 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
                  >
                    {sessionUser.role === "seller"
                      ? sellerSessionVerified
                        ? "Buka Area Penjual"
                        : "Masuk Mode Penjual"
                      : "Jadi Penjual"}
                  </Link>
                </>
              )}
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-zinc-500 px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-zinc-200 active:bg-zinc-300 disabled:opacity-50 motion-reduce:transition-none dark:border-zinc-400 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
              >
                {signingOut ? "Keluar..." : "Keluar Sesi"}
              </button>
            </div>
          </div>
          {error && <ErrorState error={error} onRetry={() => void handleSignOut()} />}
        </div>
      ) : (
        <div className="space-y-1">
          <p className="font-medium text-foreground">Belum ada sesi masuk</p>
          <p className="text-zinc-700 dark:text-zinc-300">
            Silakan Login atau Sign Up sebagai Pembeli terlebih dahulu. Untuk menjadi Penjual UMKM, verifikasi ulang akun dan daftarkan nama toko Anda setelah masuk sebagai Pembeli.
            {isMock
              ? " Mode demo aktif, sehingga akun simulasi Pembeli, Pembeli+Penjual, dan Admin tersedia di halaman Login."
              : ""}
          </p>
        </div>
      )}
    </div>
  );
}
