"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { SaberBrand } from "@/components/shared/saber-brand";
import { AuthGuardState, Badge, LoadingState } from "@/components/shared/ui-states";
import { buildAuthHref, sanitizeNextPath, type AuthPromptReason } from "@/lib/utils/auth-redirect";
import { roleLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";

function isPublicCatalogPath(pathname: string): boolean {
  return pathname === "/buyer/marketplace" || pathname.startsWith("/buyer/marketplace/");
}

function isAiUpcyclingPath(pathname: string): boolean {
  return pathname === "/buyer/upcycling" || pathname.startsWith("/buyer/upcycling/");
}

function isHiFiBuyerRoute(pathname: string): boolean {
  return isPublicCatalogPath(pathname) || isAiUpcyclingPath(pathname);
}

type NavItem = { href: string; label: string; badge?: string };

function NavLinks({
  items,
  onNavigate,
  accent = "olive",
}: {
  items: NavItem[];
  onNavigate?: () => void;
  accent?: "olive" | "ink";
}) {
  const pathname = usePathname();
  const activeClass =
    accent === "ink"
      ? "bg-[#24231d] font-semibold text-[#fbf7e8]"
      : "bg-[#807d4a] font-semibold text-white";
  return (
    <ul className="space-y-1 text-sm">
      {items.map((item) => {
        const active =
          pathname === item.href ||
          (item.href !== "/seller/dashboard" &&
            item.href !== "/buyer/marketplace" &&
            item.href !== "/admin/dashboard" &&
            pathname.startsWith(`${item.href}/`));
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              onClick={onNavigate}
              className={`flex min-h-10 items-center justify-between rounded-xl px-3 py-2 transition-colors ${
                active ? activeClass : "text-[#45433b] hover:bg-[#f1f0ea] hover:text-[#24231d]"
              }`}
            >
              <span>{item.label}</span>
              {item.badge && (
                <span className="rounded-full border border-current px-1.5 py-0.2 text-xs">
                  {item.badge}
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const sellerNavItems: NavItem[] = [
  { href: "/seller/dashboard", label: "Dashboard" },
  { href: "/seller/materials", label: "Material Saya" },
  { href: "/seller/materials/new", label: "Tambah Material" },
  { href: "/seller/orders", label: "Pesanan" },
  { href: "/seller/profile", label: "Profil UMKM" },
  { href: "/seller/transactions", label: "Transaksi" },
  { href: "/seller/notifications", label: "Notifikasi" },
  { href: "/seller/settings", label: "Pengaturan" },
];

const adminNavItems: NavItem[] = [
  { href: "/admin/dashboard", label: "Dashboard" },
  { href: "/admin/sellers", label: "Verifikasi Penjual" },
  { href: "/admin/verification", label: "Verifikasi Material" },
  { href: "/admin/materials", label: "Kelola Listing" },
  { href: "/admin/users", label: "Pengguna" },
  { href: "/admin/orders", label: "Pantau Pesanan" },
  { href: "/admin/reports", label: "Laporan Pengguna" },
  { href: "/admin/policies", label: "Kebijakan & Aktivasi" },
  { href: "/admin/audit-logs", label: "Audit Log" },
  { href: "/admin/settings", label: "Pengaturan" },
];

function SellerShellContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { hydrated, sessionUser, sellerSessionVerified, api, isMock } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (
      hydrated &&
      sessionUser?.role === "seller" &&
      sellerSessionVerified &&
      !(sessionUser.sellerProfileCompleted ?? sessionUser.profileCompleted) &&
      pathname !== "/seller/onboarding"
    ) {
      router.replace("/seller/onboarding");
    }
  }, [hydrated, sessionUser, sellerSessionVerified, pathname, router]);

  if (!hydrated) {
    return (
      <div className="mx-auto w-full max-w-5xl p-6">
        <LoadingState message="Memuat sesi penjual..." />
      </div>
    );
  }

  if (hydrated && sessionUser && sessionUser.role === "buyer") {
    const appStatus = sessionUser.sellerApprovalStatus ?? "none";
    if (appStatus === "pending") {
      return (
        <main lang="id" className="mx-auto my-12 w-full max-w-lg px-4">
          <section className="space-y-4 rounded-[28px] border border-[#d4be74] bg-white p-7 shadow-[0_18px_45px_-20px_rgba(36,35,29,0.12)]">
            <Badge tone="warning">Menunggu Persetujuan Admin</Badge>
            <h1 className="font-[family-name:var(--font-montserrat)] text-xl font-bold text-[#24231d]">
              Pengajuan Penjual sedang ditinjau oleh Admin SABER
            </h1>
            <p className="text-sm leading-relaxed text-[#5c5a52]">
              Data UMKM <strong className="text-[#24231d]">{sessionUser.businessName || "Anda"}</strong> ({sessionUser.email})
              sudah kami terima dan sedang diperiksa kelengkapannya oleh admin. Area Penjual akan
              terbuka otomatis setelah admin menyetujui pengajuan Anda.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href="/register/seller"
                className="inline-flex min-h-11 items-center rounded-xl bg-[#807d4a] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
              >
                Lihat Status Pengajuan
              </Link>
              <Link
                href="/buyer/marketplace"
                className="inline-flex min-h-11 items-center rounded-xl border border-[#c9c7bf] bg-white px-5 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
              >
                Kembali ke Area Pembeli
              </Link>
            </div>
          </section>
        </main>
      );
    }

    if (appStatus === "rejected") {
      return (
        <main lang="id" className="mx-auto my-12 w-full max-w-lg px-4">
          <section className="space-y-4 rounded-[28px] border border-[#d9a69b] bg-white p-7 shadow-[0_18px_45px_-20px_rgba(36,35,29,0.12)]">
            <Badge tone="danger">Pengajuan Penjual Ditolak</Badge>
            <h1 className="font-[family-name:var(--font-montserrat)] text-xl font-bold text-[#24231d]">
              Pengajuan toko UMKM perlu diperbaiki sebelum disetujui
            </h1>
            {sessionUser.sellerVerificationNote && (
              <p className="rounded-xl border border-[#d9a69b] bg-[#fdf2f0] p-3.5 text-sm text-[#713d2f]">
                <strong>Catatan Admin:</strong> {sessionUser.sellerVerificationNote}
              </p>
            )}
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href="/register/seller"
                className="inline-flex min-h-11 items-center rounded-xl bg-[#807d4a] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
              >
                Perbaiki &amp; Ajukan Ulang
              </Link>
              <Link
                href="/buyer/marketplace"
                className="inline-flex min-h-11 items-center rounded-xl border border-[#c9c7bf] bg-white px-5 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
              >
                Kembali ke Area Pembeli
              </Link>
            </div>
          </section>
        </main>
      );
    }

    return (
      <main lang="id" className="mx-auto my-12 w-full max-w-lg px-4">
        <section className="space-y-4 rounded-[28px] border border-[#e5e2d7] bg-white p-7 shadow-[0_18px_45px_-20px_rgba(36,35,29,0.12)]">
          <Badge tone="warning">Perlu Verifikasi Toko Penjual</Badge>
          <h1 className="font-[family-name:var(--font-montserrat)] text-xl font-bold text-[#24231d]">
            Akun Pembeli belum terdaftar sebagai Penjual
          </h1>
          <p className="text-sm leading-relaxed text-[#5c5a52]">
            Anda saat ini masuk sebagai Pembeli ({sessionUser.email}). Untuk mengakses area Penjual, silakan lengkapi data UMKM Anda dan ajukan verifikasi untuk ditinjau oleh admin SABER.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              href="/register/seller"
              className="inline-flex min-h-11 items-center rounded-xl bg-[#807d4a] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
            >
              Ajukan Verifikasi Penjual
            </Link>
            <Link
              href="/buyer/marketplace"
              className="inline-flex min-h-11 items-center rounded-xl border border-[#c9c7bf] bg-white px-5 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
            >
              Kembali ke Area Pembeli
            </Link>
          </div>
        </section>
      </main>
    );
  }

  if (hydrated && sessionUser && sessionUser.role !== "seller") {
    return (
      <AuthGuardState
        kind="forbidden"
        loginHref="/login"
        expectedRoleLabel="Penjual (UMKM)"
        currentRoleLabel={roleLabels[sessionUser.role]}
      />
    );
  }

  if (hydrated && sessionUser && sessionUser.role === "seller" && !sellerSessionVerified) {
    return (
      <main lang="id" className="mx-auto my-12 w-full max-w-lg px-4">
        <section className="space-y-4 rounded-[28px] border border-[#e5e2d7] bg-white p-7 shadow-[0_18px_45px_-20px_rgba(36,35,29,0.12)]">
          <Badge tone="info">Verifikasi Login Ulang Penjual</Badge>
          <h1 className="font-[family-name:var(--font-montserrat)] text-xl font-bold text-[#24231d]">
            Konfirmasi akun Pembeli sebelum masuk mode Penjual
          </h1>
          <p className="text-sm leading-relaxed text-[#5c5a52]">
            Akun <strong className="text-[#24231d]">{sessionUser.name}</strong> ({sessionUser.email}) sudah terdaftar memiliki toko{" "}
            <strong className="text-[#24231d]">{sessionUser.businessName || "UMKM"}</strong>. Verifikasi ulang kata sandi akun Pembeli Anda untuk membuka area Penjual pada sesi ini.
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link
              href="/register/seller"
              className="inline-flex min-h-11 items-center rounded-xl bg-[#807d4a] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
            >
              Verifikasi &amp; Masuk Penjual
            </Link>
            <Link
              href="/buyer/marketplace"
              className="inline-flex min-h-11 items-center rounded-xl border border-[#c9c7bf] bg-white px-5 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
            >
              Kembali ke Area Pembeli
            </Link>
          </div>
        </section>
      </main>
    );
  }

  if (hydrated && !sessionUser) {
    return (
      <AuthGuardState
        kind="unauthenticated"
        loginHref="/login"
        registerHref="/register/buyer"
        expectedRoleLabel="Pembeli lalu Verifikasi Penjual"
        backHref="/buyer/marketplace"
        backLabel="Lihat Katalog Publik"
      />
    );
  }

  async function handleLogout() {
    await api.auth.signOut();
    router.push("/login");
  }

  return (
    <div lang="id" className="mx-auto flex w-full max-w-7xl flex-1 flex-col bg-[#fbf7e8] text-[#24231d] lg:flex-row">
      <aside className="border-b border-[#e5e2d7] bg-white p-4 lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <Link
              href={sessionUser ? "/seller/dashboard" : "/login"}
              className="inline-flex items-center"
            >
              <SaberBrand variant="color" size="sm" subtitle="Sisa Bermanfaat" />
            </Link>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Badge tone="neutral">Area Penjual</Badge>
              {isMock && <Badge tone="warning">Mode Demo</Badge>}
            </div>
          </div>
          <button
            type="button"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="inline-flex min-h-11 items-center rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-xs font-semibold text-[#24231d] hover:bg-[#f1f0ea] lg:hidden"
          >
            {menuOpen ? "Tutup Menu" : "Menu"}
          </button>
        </div>

        <nav
          aria-label="Navigasi Penjual"
          className={`mt-4 space-y-4 ${menuOpen ? "block" : "hidden lg:block"}`}
        >
          <Suspense fallback={null}>
            <NavLinks items={sellerNavItems} onNavigate={() => setMenuOpen(false)} accent="olive" />
          </Suspense>
          <div className="border-t border-[#e5e2d7] pt-3">
            {sessionUser ? (
              <div className="space-y-2 text-xs">
                <p className="truncate font-semibold text-[#24231d]">
                  {sessionUser.businessName || sessionUser.name}
                </p>
                <Link
                  href="/buyer/marketplace"
                  onClick={() => setMenuOpen(false)}
                  className="block w-full rounded-xl border border-[#807d4a] bg-[#fbf7e8] px-3 py-2 text-left font-semibold text-[#24231d] transition-colors hover:bg-[#e9e8d9]"
                >
                  Kembali ke Mode Pembeli
                </Link>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="w-full rounded-xl border border-[#c9c7bf] bg-white px-3 py-2 text-left font-semibold text-[#5c5a52] transition-colors hover:bg-[#f1f0ea] hover:text-[#24231d]"
                >
                  Keluar
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="block w-full rounded-xl border border-[#c9c7bf] px-3 py-2 text-center text-xs font-semibold text-[#24231d]"
              >
                Login Pembeli
              </Link>
            )}
          </div>
        </nav>
      </aside>

      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}

export function SellerShell({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div className="min-w-0 flex-1 p-4 sm:p-6">{children}</div>}>
      <SellerShellContent>{children}</SellerShellContent>
    </Suspense>
  );
}

function BuyerShellContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { hydrated, sessionUser, sellerSessionVerified, api, isMock, revision } = useApp();
  const [cartCount, setCartCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileWrapRef = useRef<HTMLDivElement | null>(null);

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

  const queryString = searchParams.toString();
  const currentPath = queryString ? `${pathname}?${queryString}` : pathname;
  const isPublicCatalog = isPublicCatalogPath(pathname);
  const isAiRoute = isAiUpcyclingPath(pathname);

  const isBuyerCapable =
    sessionUser?.role === "buyer" || sessionUser?.role === "seller";
  const buyerProfileDone = sessionUser
    ? (sessionUser.buyerProfileCompleted ??
      (sessionUser.role === "seller" ? true : sessionUser.profileCompleted))
    : false;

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
        // Ignore badge count errors in real mode before backend auth exists.
      }
    })();
    return () => {
      active = false;
    };
  }, [hydrated, sessionUser, isBuyerCapable, api, revision]);

  useEffect(() => {
    if (
      hydrated &&
      sessionUser &&
      isBuyerCapable &&
      !buyerProfileDone &&
      pathname !== "/buyer/onboarding"
    ) {
      const safeNext = sanitizeNextPath(currentPath);
      router.replace(
        safeNext
          ? `/buyer/onboarding?next=${encodeURIComponent(safeNext)}`
          : "/buyer/onboarding",
      );
    }
  }, [hydrated, sessionUser, isBuyerCapable, buyerProfileDone, pathname, currentPath, router]);

  if (!hydrated) {
    return (
      <div className="mx-auto w-full max-w-5xl p-6">
        <LoadingState
          message={isPublicCatalog ? "Memuat katalog bahan sisa..." : "Memuat sesi pembeli..."}
        />
      </div>
    );
  }

  if (!sessionUser && !isPublicCatalog) {
    const reason: AuthPromptReason = isAiRoute ? "ai" : "account";
    return (
      <AuthGuardState
        kind="unauthenticated"
        loginHref={buildAuthHref("/login", currentPath, reason)}
        registerHref={buildAuthHref("/register/buyer", currentPath, reason)}
        expectedRoleLabel="Pembeli"
        title={
          isAiRoute
            ? "Masuk atau Daftar untuk Memakai AI Upcycling"
            : "Masuk atau Daftar sebagai Pembeli"
        }
        description={
          isAiRoute
            ? "Fitur AI Upcycling, konsultasi ide usaha, dan simulasi ekonomi hanya tersedia setelah Anda masuk atau membuat akun."
            : "Masuk atau buat akun Pembeli untuk mengakses keranjang, favorit, pesanan, dan pengaturan akun."
        }
        backHref="/buyer/marketplace"
        backLabel="Kembali ke Katalog"
      />
    );
  }

  if (!sessionUser && isPublicCatalog) {
    return (
      <div lang="id" className="flex min-h-full flex-1 flex-col bg-white text-[#24231d]">
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    );
  }

  if (!sessionUser) {
    return null;
  }

  if (!isBuyerCapable) {
    return (
      <AuthGuardState
        kind="forbidden"
        loginHref="/login"
        expectedRoleLabel="Pembeli"
        currentRoleLabel={roleLabels[sessionUser.role]}
      />
    );
  }

  const navLinks: NavItem[] = [
    { href: "/buyer/marketplace", label: "Marketplace" },
    { href: "/upcycling", label: "AI Upcycling" },
    { href: "/buyer/cart", label: "Keranjang", badge: cartCount > 0 ? String(cartCount) : undefined },
    { href: "/buyer/orders", label: "Pesanan" },
  ];

  const firstName = sessionUser.name.trim().split(/\s+/)[0] || "Akun";
  const nameParts = sessionUser.name.trim().split(/\s+/).filter(Boolean);
  const initials =
    nameParts.length >= 2
      ? `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase()
      : (nameParts[0]?.slice(0, 2) || "U").toUpperCase();

  const sellerHref =
    sessionUser.role === "seller" && sellerSessionVerified
      ? "/seller/dashboard"
      : "/register/seller";
  const sellerLabel =
    sessionUser.role === "seller"
      ? sellerSessionVerified
        ? "Area Penjual"
        : "Masuk Mode Penjual"
      : "Jadi Penjual";

  async function handleLogout() {
    setProfileOpen(false);
    await api.auth.signOut();
    router.push("/login");
  }

  const isHiFiCanvas = isHiFiBuyerRoute(pathname);

  return (
    <div lang="id" className="flex min-h-full flex-1 flex-col bg-[#fbf7e8] text-[#24231d]">
      <header className="sticky top-0 z-30 border-b border-[#e5e2d7] bg-[#fbf7e8]/95 text-[#24231d] backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2.5 sm:flex-nowrap sm:px-8 sm:py-3 lg:px-20">
          <div className="order-1 flex items-center gap-2.5">
            <Link href="/buyer/marketplace" className="inline-flex min-h-10 items-center">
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
            aria-label="Navigasi Pembeli"
            className="order-3 flex w-full items-center gap-1 overflow-x-auto pb-0.5 text-xs sm:order-2 sm:ml-auto sm:w-auto sm:overflow-visible sm:pb-0 sm:text-sm"
          >
            {navLinks.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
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
                        active
                          ? "bg-white text-[#807d4a]"
                          : "bg-[#807d4a] text-white"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div ref={profileWrapRef} className="relative order-2 sm:order-3">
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
                </div>

                <div className="space-y-0.5 border-t border-[#e5e2d7] pt-1.5">
                  <Link
                    href={sellerHref}
                    role="menuitem"
                    onClick={() => setProfileOpen(false)}
                    className="flex min-h-9 items-center rounded-xl px-3 py-1.5 font-semibold text-[#807d4a] hover:bg-[#fbf7e8]"
                  >
                    {sellerLabel}
                  </Link>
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
        </div>
      </header>

      <main
        className={
          isHiFiCanvas
            ? "min-w-0 flex-1 bg-white text-[#24231d]"
            : "mx-auto w-full max-w-7xl min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8"
        }
      >
        {!isMock && sessionUser.emailVerified === false && (
          <div
            className={
              isHiFiCanvas
                ? "mx-auto max-w-[1440px] px-4 pt-4 sm:px-8 lg:px-20"
                : ""
            }
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#d4be74] bg-[#fbf7e8] px-4 py-3 text-xs text-[#80651f]">
              <span>
                Alamat email <strong>{sessionUser.email}</strong> belum diverifikasi. Masukkan kode OTP 6 digit dari kotak masuk Anda.
              </span>
              <Link
                href="/verifikasi-email"
                className="inline-flex min-h-9 items-center rounded-xl bg-[#80651f] px-3.5 py-1.5 font-semibold text-white transition-colors hover:bg-[#6a5318]"
              >
                Verifikasi Email
              </Link>
            </div>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}

export function BuyerShell({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-5xl p-6">
          <LoadingState message="Memuat area pembeli…" />
        </div>
      }
    >
      <BuyerShellContent>{children}</BuyerShellContent>
    </Suspense>
  );
}

function AdminShellContent({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { hydrated, sessionUser, api, isMock } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);

  if (!hydrated) {
    return (
      <div className="mx-auto w-full max-w-5xl p-6">
        <LoadingState message="Memuat sesi admin…" />
      </div>
    );
  }

  if (!sessionUser) {
    return (
      <AuthGuardState
        kind="unauthenticated"
        loginHref="/admin/login"
        expectedRoleLabel="Admin / Moderator"
      />
    );
  }

  if (sessionUser.role !== "admin") {
    return (
      <AuthGuardState
        kind="forbidden"
        loginHref="/admin/login"
        expectedRoleLabel="Admin / Moderator"
        currentRoleLabel={roleLabels[sessionUser.role]}
      />
    );
  }

  async function handleLogout() {
    await api.auth.signOut();
    router.push("/admin/login");
  }

  return (
    <div lang="id" className="mx-auto flex w-full max-w-7xl flex-1 flex-col bg-[#fbf7e8] text-[#24231d] lg:flex-row">
      <aside className="border-b border-[#e5e2d7] bg-white p-4 lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-2">
          <div>
            <Link href="/admin/dashboard" className="inline-flex items-center">
              <SaberBrand variant="color" size="sm" subtitle="Admin" />
            </Link>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Badge tone="danger">Moderator</Badge>
              {isMock && <Badge tone="warning">Mode Demo</Badge>}
            </div>
          </div>
          <button
            type="button"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="inline-flex min-h-11 items-center rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-xs font-semibold text-[#24231d] hover:bg-[#f1f0ea] lg:hidden"
          >
            {menuOpen ? "Tutup Menu" : "Menu"}
          </button>
        </div>

        <nav
          aria-label="Navigasi Admin"
          className={`mt-4 space-y-4 ${menuOpen ? "block" : "hidden lg:block"}`}
        >
          <Suspense fallback={null}>
            <NavLinks items={adminNavItems} onNavigate={() => setMenuOpen(false)} accent="ink" />
          </Suspense>
          <div className="border-t border-[#e5e2d7] pt-3">
            <p className="mb-2 truncate text-xs font-semibold text-[#24231d]">{sessionUser.name}</p>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full rounded-xl border border-[#c9c7bf] bg-white px-3 py-2 text-left text-xs font-semibold text-[#5c5a52] transition-colors hover:bg-[#f1f0ea] hover:text-[#24231d]"
            >
              Keluar
            </button>
          </div>
        </nav>
      </aside>

      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto w-full max-w-5xl p-6">
          <LoadingState message="Memuat area admin…" />
        </div>
      }
    >
      <AdminShellContent>{children}</AdminShellContent>
    </Suspense>
  );
}
