"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SaberBrand } from "@/components/shared/saber-brand";
import { roleLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";

const sectionLinks = [
  { href: "#beranda", label: "Beranda" },
  { href: "#kategori", label: "Kategori" },
  { href: "#keunggulan", label: "Keunggulan" },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function getFirstName(name: string): string {
  return name.trim().split(/\s+/)[0] || "Akun";
}

export function HomeHeader() {
  const { hydrated, sessionUser, sellerSessionVerified, api } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const profileWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen && !profileOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (profileOpen) setProfileOpen(false);
        if (menuOpen) {
          setMenuOpen(false);
          triggerRef.current?.focus();
        }
      }
    }
    function handleClickOutside(event: MouseEvent) {
      if (
        profileOpen &&
        profileWrapRef.current &&
        !profileWrapRef.current.contains(event.target as Node)
      ) {
        setProfileOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [menuOpen, profileOpen]);

  const isLoggedIn = hydrated && Boolean(sessionUser);
  const isAdmin = sessionUser?.role === "admin";
  const buyerProfileDone = sessionUser
    ? (sessionUser.buyerProfileCompleted ??
      (sessionUser.role === "seller" ? true : sessionUser.profileCompleted))
    : false;
  const primaryHref = isLoggedIn
    ? isAdmin
      ? "/admin/dashboard"
      : buyerProfileDone
        ? "/buyer/marketplace"
        : "/buyer/onboarding"
    : "/login";
  const primaryLabel = isLoggedIn ? (isAdmin ? "Admin" : "Marketplace") : "Masuk";

  const sellerHref =
    sessionUser?.role === "seller" && sellerSessionVerified
      ? "/seller/dashboard"
      : "/register/seller";
  const sellerLabel =
    sessionUser?.role === "seller"
      ? sellerSessionVerified
        ? "Studio Penjual"
        : "Masuk Mode Penjual"
      : "Jadi Penjual";

  async function handleSignOut() {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await api.auth.signOut();
      setProfileOpen(false);
      setMenuOpen(false);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <header className="absolute inset-x-0 top-0 z-40 mx-auto w-full max-w-[1440px] px-4 pt-6 sm:px-8 sm:pt-10 lg:px-6 lg:pt-[45px] xl:px-16 2xl:px-20">
      <div className="flex min-h-[68px] w-full items-center justify-between gap-3 rounded-full border border-[#e9e8d9] bg-[rgba(241,238,248,0.2)] px-5 py-2.5 backdrop-blur-[4px] sm:min-h-[78px] sm:px-7 lg:min-h-[84px] lg:px-6 xl:min-h-[88px] xl:px-10">
        <Link
          href="#beranda"
          aria-label="SABER Beranda"
          className="inline-flex min-h-11 shrink-0 items-center rounded-full px-1 py-1 text-white transition-opacity duration-200 hover:opacity-90 focus-visible:outline-white"
        >
          <SaberBrand variant="white" size="md" />
        </Link>

        <nav
          aria-label="Navigasi Utama"
          className="hidden items-center gap-1.5 lg:flex lg:gap-2 xl:gap-5"
        >
          {sectionLinks.map((item, idx) => (
            <a
              key={item.href}
              href={item.href}
              className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-1.5 text-sm text-white transition-opacity duration-200 hover:opacity-80 focus-visible:outline-white lg:px-2 lg:text-[15px] xl:text-[17px] ${
                idx === 0 ? "font-semibold" : "font-medium"
              }`}
            >
              {item.label}
            </a>
          ))}
          <Link
            href="/upcycling"
            className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-1.5 text-sm font-medium text-white transition-opacity duration-200 hover:opacity-80 focus-visible:outline-white lg:px-2 lg:text-[15px] xl:text-[17px]"
          >
            AI Upcycling
          </Link>
          <Link
            href="/dampak"
            className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-1.5 text-sm font-medium text-white transition-opacity duration-200 hover:opacity-80 focus-visible:outline-white lg:px-2 lg:text-[15px] xl:text-[17px]"
          >
            Dampak
          </Link>
          {!isLoggedIn && (
            <Link
              href="/buyer/marketplace"
              className="inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-1.5 text-sm font-medium text-white transition-opacity duration-200 hover:opacity-80 focus-visible:outline-white lg:px-2 lg:text-[15px] xl:text-[17px]"
            >
              Katalog
            </Link>
          )}

          <div className="ml-1 flex shrink-0 items-center gap-2">
            <Link
              href={primaryHref}
              className="inline-flex min-h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-[#f1f0ea] px-4 py-2 text-sm font-semibold text-[#24231d] transition-[background-color,transform] duration-200 hover:bg-white active:scale-[0.98] motion-reduce:active:scale-100 xl:px-5"
            >
              {primaryLabel}
            </Link>

            {isLoggedIn && sessionUser && (
              <div ref={profileWrapRef} className="relative">
                <button
                  type="button"
                  aria-expanded={profileOpen}
                  aria-haspopup="menu"
                  onClick={() => setProfileOpen((prev) => !prev)}
                  className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#e9e8d9]/80 bg-[#24231d]/30 py-1 pr-2.5 pl-1.5 text-sm font-semibold text-white transition-colors hover:bg-[#24231d]/45 focus-visible:outline-white xl:pr-3"
                >
                  <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[#fbf7e8] text-xs font-bold text-[#24231d]">
                    {getInitials(sessionUser.name)}
                  </span>
                  <span className="hidden max-w-[88px] truncate xl:inline">
                    {getFirstName(sessionUser.name)}
                  </span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    className={`size-3.5 shrink-0 transition-transform duration-200 ${
                      profileOpen ? "rotate-180" : ""
                    }`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>

                {profileOpen && (
                  <div
                    role="menu"
                    className="home-drawer-enter absolute right-0 mt-2.5 w-60 rounded-2xl border border-[#e5e2d7] bg-white p-2 text-sm text-[#24231d] shadow-[0_20px_50px_-18px_rgba(36,35,29,0.28)]"
                  >
                    <div className="border-b border-[#e5e2d7] px-3 py-2.5">
                      <p className="truncate font-semibold text-[#24231d]">{sessionUser.name}</p>
                      <p className="truncate text-xs text-[#5c5a52]">
                        {roleLabels[sessionUser.role]}
                      </p>
                    </div>
                    <div className="space-y-0.5 py-1.5">
                      {isAdmin ? (
                        <Link
                          href="/admin/dashboard"
                          role="menuitem"
                          onClick={() => setProfileOpen(false)}
                          className="flex min-h-9 items-center rounded-xl px-3 py-1.5 font-medium text-[#24231d] hover:bg-[#fbf7e8]"
                        >
                          Dashboard Admin
                        </Link>
                      ) : (
                        <>
                          <Link
                            href="/buyer/profile"
                            role="menuitem"
                            onClick={() => setProfileOpen(false)}
                            className="flex min-h-9 items-center rounded-xl px-3 py-1.5 font-medium text-[#24231d] hover:bg-[#fbf7e8]"
                          >
                            Profil Saya
                          </Link>
                          <Link
                            href="/buyer/orders"
                            role="menuitem"
                            onClick={() => setProfileOpen(false)}
                            className="flex min-h-9 items-center rounded-xl px-3 py-1.5 font-medium text-[#24231d] hover:bg-[#fbf7e8]"
                          >
                            Pesanan Saya
                          </Link>
                          <Link
                            href="/buyer/cart"
                            role="menuitem"
                            onClick={() => setProfileOpen(false)}
                            className="flex min-h-9 items-center rounded-xl px-3 py-1.5 font-medium text-[#24231d] hover:bg-[#fbf7e8]"
                          >
                            Keranjang
                          </Link>
                          <Link
                            href={sellerHref}
                            role="menuitem"
                            onClick={() => setProfileOpen(false)}
                            className="flex min-h-9 items-center rounded-xl px-3 py-1.5 font-semibold text-[#807d4a] hover:bg-[#fbf7e8]"
                          >
                            {sellerLabel}
                          </Link>
                        </>
                      )}
                    </div>
                    <div className="border-t border-[#e5e2d7] pt-1.5">
                      <button
                        type="button"
                        role="menuitem"
                        disabled={signingOut}
                        onClick={() => void handleSignOut()}
                        className="flex min-h-9 w-full items-center rounded-xl px-3 py-1.5 text-left font-semibold text-[#713d2f] hover:bg-[#fdf2f0] disabled:opacity-50"
                      >
                        {signingOut ? "Keluar..." : "Keluar"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </nav>

        <button
          ref={triggerRef}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="home-mobile-nav"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[#e9e8d9] bg-white/15 px-4 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-white/25 focus-visible:outline-white lg:hidden"
        >
          {menuOpen ? "Tutup" : "Menu"}
        </button>
      </div>

      {menuOpen && (
        <nav
          id="home-mobile-nav"
          aria-label="Navigasi Utama Mobile"
          className="home-drawer-enter mt-3 rounded-3xl border border-[#e9e8d9]/60 bg-[#24231d]/95 p-4 text-white backdrop-blur-md lg:hidden"
        >
          <div className="flex flex-col gap-1.5">
            {sectionLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 items-center rounded-2xl px-4 py-2 text-base font-medium text-white hover:bg-white/10"
              >
                {item.label}
              </a>
            ))}
            <Link
              href="/upcycling"
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-11 items-center rounded-2xl px-4 py-2 text-base font-medium text-white hover:bg-white/10"
            >
              AI Upcycling
            </Link>
            <Link
              href="/dampak"
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-11 items-center rounded-2xl px-4 py-2 text-base font-medium text-white hover:bg-white/10"
            >
              Dampak Lingkungan
            </Link>
            {!isLoggedIn && (
              <Link
                href="/buyer/marketplace"
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 items-center rounded-2xl px-4 py-2 text-base font-medium text-white hover:bg-white/10"
              >
                Katalog
              </Link>
            )}
            <div className="mt-2 flex flex-col gap-2 border-t border-white/15 pt-3">
              {isLoggedIn && sessionUser && (
                <p className="px-2 text-xs text-[#e9e8d9]">
                  Masuk sebagai <strong className="text-white">{sessionUser.name}</strong> (
                  {roleLabels[sessionUser.role]})
                </p>
              )}
              <Link
                href={primaryHref}
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-[#f1f0ea] px-4 py-2 text-sm font-semibold text-[#24231d]"
              >
                {primaryLabel}
              </Link>
              {isLoggedIn && sessionUser && !isAdmin && (
                <>
                  <Link
                    href="/buyer/profile"
                    onClick={() => setMenuOpen(false)}
                    className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-[#e9e8d9]/50 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
                  >
                    Profil Saya
                  </Link>
                  <Link
                    href={sellerHref}
                    onClick={() => setMenuOpen(false)}
                    className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-[#ebd67b]/60 px-4 py-2 text-sm font-semibold text-[#ebd67b] hover:bg-white/10"
                  >
                    {sellerLabel}
                  </Link>
                </>
              )}
              {isLoggedIn ? (
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => void handleSignOut()}
                  className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-white/25 px-4 py-2 text-sm font-semibold text-white/90 hover:bg-white/10 disabled:opacity-50"
                >
                  {signingOut ? "Keluar..." : "Keluar"}
                </button>
              ) : (
                <Link
                  href="/register/buyer"
                  onClick={() => setMenuOpen(false)}
                  className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-[#e9e8d9]/60 px-4 py-2 text-sm font-semibold text-white hover:bg-white/10"
                >
                  Daftar Pembeli
                </Link>
              )}
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
