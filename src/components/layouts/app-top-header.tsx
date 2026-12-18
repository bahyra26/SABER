"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SaberBrand } from "@/components/shared/saber-brand";
import { Badge } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";

type TopNavItem = {
  href: string;
  label: string;
  badge?: string;
};

function isNavActive(pathname: string, href: string): boolean {
  if (href === "/buyer/marketplace") {
    return pathname === "/buyer/marketplace" || pathname.startsWith("/buyer/marketplace/");
  }
  if (href === "/upcycling") {
    return (
      pathname === "/upcycling" ||
      pathname === "/buyer/upcycling" ||
      pathname.startsWith("/buyer/upcycling/")
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppTopHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { hydrated, sessionUser, sellerSessionVerified, api, isMock, revision } = useApp();

  const [cartCount, setCartCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileWrapRef = useRef<HTMLDivElement | null>(null);

  const isBuyerCapable =
    sessionUser?.role === "buyer" || sessionUser?.role === "seller";
  const isAdmin = sessionUser?.role === "admin";

  useEffect(() => {
    if (!profileOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setProfileOpen(false);
    }
    function handleClickOutside(event: MouseEvent) {
      if (profileWrapRef.current && !profileWrapRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [profileOpen]);

  useEffect(() => {
    let active = true;
    if (!hydrated || !sessionUser || !isBuyerCapable) return;
    void (async () => {
      try {
        const [cart, notifications] = await Promise.all([
          api.cart.getMine().catch(() => ({ totalItems: 0 })),
          api.notifications.listMine().catch(() => []),
        ]);
        if (!active) return;
        setCartCount(cart.totalItems);
        setUnreadCount(notifications.filter((n) => !n.read).length);
      } catch {
        // Ignore badge count errors on unauthenticated/guest states.
      }
    })();
    return () => {
      active = false;
    };
  }, [hydrated, sessionUser, isBuyerCapable, api, revision]);

  const navItems: TopNavItem[] =
    hydrated && sessionUser && isBuyerCapable
      ? [
          { href: "/buyer/marketplace", label: "Marketplace" },
          { href: "/upcycling", label: "AI Upcycling" },
          { href: "/dampak", label: "Dampak" },
          {
            href: "/buyer/cart",
            label: "Keranjang",
            badge: cartCount > 0 ? String(cartCount) : undefined,
          },
          { href: "/buyer/orders", label: "Pesanan" },
        ]
      : hydrated && sessionUser && isAdmin
        ? [
            { href: "/buyer/marketplace", label: "Marketplace" },
            { href: "/upcycling", label: "AI Upcycling" },
            { href: "/dampak", label: "Dampak" },
            { href: "/admin/dashboard", label: "Admin" },
          ]
        : [
            { href: "/buyer/marketplace", label: "Marketplace" },
            { href: "/upcycling", label: "AI Upcycling" },
            { href: "/dampak", label: "Dampak" },
          ];

  const firstName = sessionUser?.name.trim().split(/\s+/)[0] || "Akun";
  const nameParts = sessionUser?.name.trim().split(/\s+/).filter(Boolean) ?? [];
  const initials =
    nameParts.length >= 2
      ? `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase()
      : (nameParts[0]?.slice(0, 2) || "U").toUpperCase();

  const sellerHref =
    sessionUser?.role === "seller" && sellerSessionVerified
      ? "/seller/dashboard"
      : "/register/seller";
  const sellerLabel =
    sessionUser?.role === "seller"
      ? sellerSessionVerified
        ? "Area Penjual"
        : "Masuk Mode Penjual"
      : "Jadi Penjual";

  async function handleLogout() {
    setProfileOpen(false);
    await api.auth.signOut();
    router.push("/login");
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[#e5e2d7] bg-[#fbf7e8]/95 text-[#24231d] backdrop-blur-xs">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5 sm:flex-nowrap sm:px-8 sm:py-3 lg:px-20">
        <div className="order-1 flex items-center gap-2.5">
          <Link href="/" className="inline-flex min-h-10 items-center">
            <SaberBrand
              variant="color"
              size="sm"
              subtitle="Sisa Bermanfaat"
              subtitleClassName="hidden text-xs font-normal text-[#73716a] sm:inline"
            />
          </Link>
          {isMock && <Badge tone="warning">Mode Demo</Badge>}
        </div>

        <nav
          aria-label="Navigasi Utama SABER"
          className="order-3 flex w-full items-center gap-1 overflow-x-auto pb-0.5 text-xs sm:order-2 sm:ml-auto sm:w-auto sm:overflow-visible sm:pb-0 sm:text-sm"
        >
          {navItems.map((item) => {
            const active = isNavActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 transition-colors sm:min-h-10 sm:px-3.5 ${
                  active
                    ? "bg-[#807d4a] font-semibold text-white"
                    : "font-medium text-[#45433b] hover:bg-[#e9e8d9] hover:text-[#24231d]"
                }`}
              >
                <span>{item.label}</span>
                {item.badge && (
                  <span
                    className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.2 text-[11px] font-bold ${
                      active ? "bg-white text-[#807d4a]" : "bg-[#807d4a] text-white"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="order-2 flex shrink-0 items-center gap-2 sm:order-3">
          {!hydrated ? (
            <span
              aria-hidden="true"
              className="inline-block h-10 w-24 animate-pulse rounded-full bg-[#e9e8d9] motion-reduce:animate-none"
            />
          ) : sessionUser ? (
            <div ref={profileWrapRef} className="relative">
              <button
                type="button"
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                onClick={() => setProfileOpen((prev) => !prev)}
                className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[#d4d0c3] bg-white py-1 pr-3 pl-1.5 text-sm font-semibold text-[#24231d] transition-colors hover:border-[#807d4a] hover:bg-[#f1f0ea]"
              >
                <span className="relative inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-[#807d4a] text-xs font-bold text-white">
                  {initials}
                  {unreadCount > 0 && (
                    <span
                      aria-label={`${unreadCount} notifikasi belum dibaca`}
                      className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border-2 border-white bg-[#713d2f]"
                    />
                  )}
                </span>
                <span className="max-w-[96px] truncate">{firstName}</span>
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  className={`size-3.5 shrink-0 text-[#5c5a52] transition-transform duration-200 ${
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
                  className="home-drawer-enter absolute right-0 mt-2 w-60 rounded-2xl border border-[#e5e2d7] bg-white p-2 text-sm text-[#24231d] shadow-[0_20px_50px_-18px_rgba(36,35,29,0.22)]"
                >
                  <div className="border-b border-[#e5e2d7] px-3 py-2.5">
                    <p className="truncate font-semibold text-[#24231d]">{sessionUser.name}</p>
                    <p className="truncate text-xs text-[#5c5a52]">{sessionUser.email}</p>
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
                          href="/buyer/favorites"
                          role="menuitem"
                          onClick={() => setProfileOpen(false)}
                          className="flex min-h-9 items-center rounded-xl px-3 py-1.5 font-medium text-[#24231d] hover:bg-[#fbf7e8]"
                        >
                          Favorit
                        </Link>
                        <Link
                          href="/buyer/notifications"
                          role="menuitem"
                          onClick={() => setProfileOpen(false)}
                          className="flex min-h-9 items-center justify-between rounded-xl px-3 py-1.5 font-medium text-[#24231d] hover:bg-[#fbf7e8]"
                        >
                          <span>Notifikasi</span>
                          {unreadCount > 0 && (
                            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[#713d2f] px-1.5 py-0.2 text-[11px] font-bold text-white">
                              {unreadCount}
                            </span>
                          )}
                        </Link>
                        <Link
                          href="/buyer/settings"
                          role="menuitem"
                          onClick={() => setProfileOpen(false)}
                          className="flex min-h-9 items-center rounded-xl px-3 py-1.5 font-medium text-[#24231d] hover:bg-[#fbf7e8]"
                        >
                          Pengaturan
                        </Link>
                      </>
                    )}
                  </div>

                  <div className="space-y-0.5 border-t border-[#e5e2d7] pt-1.5">
                    {!isAdmin && (
                      <Link
                        href={sellerHref}
                        role="menuitem"
                        onClick={() => setProfileOpen(false)}
                        className="flex min-h-9 items-center rounded-xl px-3 py-1.5 font-semibold text-[#807d4a] hover:bg-[#fbf7e8]"
                      >
                        {sellerLabel}
                      </Link>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleLogout()}
                      className="flex min-h-9 w-full items-center rounded-xl px-3 py-1.5 text-left font-semibold text-[#713d2f] hover:bg-[#fdf2f0]"
                    >
                      Keluar
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <Link
                href="/register/buyer"
                className="hidden min-h-10 items-center justify-center rounded-full border border-[#807d4a] bg-white px-4 py-1.5 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea] sm:inline-flex"
              >
                Daftar
              </Link>
              <Link
                href="/login"
                className="inline-flex min-h-10 items-center justify-center rounded-full bg-[#807d4a] px-5 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-[#6d6a3e]"
              >
                Masuk
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
