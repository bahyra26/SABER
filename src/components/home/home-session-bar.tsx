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
  const { hydrated, sessionUser, sellerSessionVerified, api } = useApp();
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);

  if (!hydrated || !sessionUser) {
    return null;
  }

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
    <div className="bg-[#fbf7e8] border-b border-[#e9e8d9] px-4 py-3 text-sm text-[#24231d] sm:px-8 lg:px-20">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-medium">
          Masuk sebagai <span className="font-semibold">{sessionUser.name}</span>{" "}
          <span className="text-[#89877f]">({roleLabels[sessionUser.role]})</span>
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {sessionUser.role === "admin" ? (
            <Link
              href="/admin/dashboard"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#807d4a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6e6b3e]"
            >
              Buka Area Admin
            </Link>
          ) : (
            <>
              <Link
                href={buyerRouteForUser(sessionUser)}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#807d4a] px-4 py-2 text-xs font-semibold text-white hover:bg-[#6e6b3e]"
              >
                Buka Marketplace
              </Link>
              <Link
                href={
                  sessionUser.role === "seller" && sellerSessionVerified
                    ? "/seller/dashboard"
                    : "/register/seller"
                }
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#807d4a] px-4 py-2 text-xs font-semibold text-[#24231d] hover:bg-[#e9e8d9]/60"
              >
                {sessionUser.role === "seller"
                  ? sellerSessionVerified
                    ? "Studio Penjual"
                    : "Masuk Mode Penjual"
                  : "Jadi Penjual"}
              </Link>
            </>
          )}
          <button
            type="button"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#c9c7bf] px-4 py-2 text-xs font-semibold text-[#24231d] hover:bg-[#ede6dd] disabled:opacity-50"
          >
            {signingOut ? "Keluar..." : "Keluar"}
          </button>
        </div>
      </div>
      {error && (
        <div className="mx-auto mt-2 max-w-[1280px]">
          <ErrorState error={error} onRetry={() => void handleSignOut()} />
        </div>
      )}
    </div>
  );
}
