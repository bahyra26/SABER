"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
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

type NavItem = { href: string; label: string; badge?: string };

function NavLinks({
  items,
  onNavigate,
}: {
  items: NavItem[];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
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
              className={`flex items-center justify-between rounded-lg px-3 py-2 transition-colors ${
                active
                  ? "bg-zinc-900 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
                  : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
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
          <section className="space-y-4 rounded-xl border border-amber-300 bg-amber-50/40 p-6 dark:border-amber-800 dark:bg-amber-950/20">
            <Badge tone="warning">Menunggu Persetujuan Admin</Badge>
            <h1 className="text-xl font-semibold">
              Pengajuan Penjual sedang ditinjau oleh Admin SABER
            </h1>
            <p className="text-sm text-zinc-700 dark:text-zinc-300">
              Data UMKM <strong>{sessionUser.businessName || "Anda"}</strong> ({sessionUser.email})
              sudah kami terima dan sedang diperiksa kelengkapannya oleh admin. Area Penjual akan
              terbuka otomatis setelah admin menyetujui pengajuan Anda.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/register/seller"
                className="inline-flex min-h-11 items-center rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background"
              >
                Lihat Status Pengajuan
              </Link>
              <Link
                href="/buyer/marketplace"
                className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium dark:border-zinc-400"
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
          <section className="space-y-4 rounded-xl border border-red-300 bg-red-50/40 p-6 dark:border-red-800 dark:bg-red-950/20">
            <Badge tone="danger">Pengajuan Penjual Ditolak</Badge>
            <h1 className="text-xl font-semibold">
              Pengajuan toko UMKM perlu diperbaiki sebelum disetujui
            </h1>
            {sessionUser.sellerVerificationNote && (
              <p className="rounded-lg border border-red-200 bg-background p-3 text-sm text-red-900 dark:border-red-900 dark:text-red-200">
                <strong>Catatan Admin:</strong> {sessionUser.sellerVerificationNote}
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <Link
                href="/register/seller"
                className="inline-flex min-h-11 items-center rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background"
              >
                Perbaiki &amp; Ajukan Ulang
              </Link>
              <Link
                href="/buyer/marketplace"
                className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium dark:border-zinc-400"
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
        <section className="space-y-4 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
          <Badge tone="warning">Perlu Verifikasi Toko Penjual</Badge>
          <h1 className="text-xl font-semibold">Akun Pembeli belum terdaftar sebagai Penjual</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Anda saat ini masuk sebagai Pembeli ({sessionUser.email}). Untuk mengakses area Penjual, silakan lengkapi data UMKM Anda dan ajukan verifikasi untuk ditinjau oleh admin SABER.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/register/seller"
              className="inline-flex min-h-11 items-center rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background"
            >
              Ajukan Verifikasi Penjual
            </Link>
            <Link
              href="/buyer/marketplace"
              className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium dark:border-zinc-400"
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
        <section className="space-y-4 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
          <Badge tone="info">Verifikasi Login Ulang Penjual</Badge>
          <h1 className="text-xl font-semibold">Konfirmasi akun Pembeli sebelum masuk mode Penjual</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Akun <strong>{sessionUser.name}</strong> ({sessionUser.email}) sudah terdaftar memiliki toko{" "}
            <strong>{sessionUser.businessName || "UMKM"}</strong>. Verifikasi ulang kata sandi akun Pembeli Anda untuk membuka area Penjual pada sesi ini.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/register/seller"
              className="inline-flex min-h-11 items-center rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background"
            >
              Verifikasi & Masuk Penjual
            </Link>
            <Link
              href="/buyer/marketplace"
              className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium dark:border-zinc-400"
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
    <div lang="id" className="mx-auto flex w-full max-w-7xl flex-1 flex-col lg:flex-row">
      <aside className="border-b border-zinc-200 p-4 dark:border-zinc-800 lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <Link href={sessionUser ? "/seller/dashboard" : "/login"} className="inline-flex items-baseline gap-1.5 text-lg font-bold tracking-tight">
              <span>SABER</span>
              <span className="text-xs font-normal text-zinc-600 dark:text-zinc-400">Sisa Bermanfaat</span>
            </Link>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Badge tone="info">Area Penjual</Badge>
              {isMock && <Badge tone="warning">DEMO / MOCK DATA</Badge>}
            </div>
          </div>
          <button
            type="button"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium lg:hidden"
          >
            {menuOpen ? "Tutup Menu" : "Menu"}
          </button>
        </div>

        <nav
          aria-label="Navigasi Penjual"
          className={`mt-4 space-y-4 ${menuOpen ? "block" : "hidden lg:block"}`}
        >
          <Suspense fallback={null}>
            <NavLinks items={sellerNavItems} onNavigate={() => setMenuOpen(false)} />
          </Suspense>
          <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
            {sessionUser ? (
              <div className="space-y-2 text-xs">
                <p className="truncate font-medium">{sessionUser.businessName || sessionUser.name}</p>
                <Link
                  href="/buyer/marketplace"
                  onClick={() => setMenuOpen(false)}
                  className="block w-full rounded-lg border border-zinc-500 px-3 py-2 text-left font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
                >
                  Kembali ke Mode Pembeli
                </Link>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="w-full rounded-lg border border-zinc-400 px-3 py-2 text-left font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  Keluar
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="block w-full rounded-lg border border-zinc-400 px-3 py-2 text-center text-xs font-medium"
              >
                Login Pembeli
              </Link>
            )}
          </div>
        </nav>
      </aside>

      <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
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
    const isCatalogGrid = pathname === "/buyer/marketplace";
    if (isCatalogGrid) {
      return (
        <div lang="id" className="flex min-h-full flex-1 flex-col bg-white text-[#24231d]">
          <main className="min-w-0 flex-1">{children}</main>
        </div>
      );
    }

    const loginHref = buildAuthHref("/login", currentPath);
    const registerHref = buildAuthHref("/register/buyer", currentPath);
    return (
      <div lang="id" className="flex min-h-full flex-1 flex-col">
        <header className="border-b border-zinc-200 bg-background dark:border-zinc-800">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/"
                className="inline-flex min-h-11 items-center gap-1.5 text-lg font-bold tracking-tight"
              >
                <span>SABER</span>
                <span className="text-xs font-normal text-zinc-600 dark:text-zinc-400">
                  Sisa Bermanfaat
                </span>
              </Link>
              <Badge tone="neutral">Katalog Publik</Badge>
              {isMock && <Badge tone="warning">DEMO / MOCK DATA</Badge>}
            </div>

            <nav aria-label="Navigasi Katalog Publik" className="flex flex-wrap items-center gap-2 text-sm">
              <Link
                href="/"
                className="inline-flex min-h-11 items-center rounded-lg px-3 py-1.5 text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Beranda
              </Link>
              <Link
                href="/buyer/marketplace"
                className="inline-flex min-h-11 items-center rounded-lg bg-zinc-900 px-3 py-1.5 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
              >
                Katalog
              </Link>
              <Link
                href={registerHref}
                className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-3 py-1.5 font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
              >
                Daftar
              </Link>
              <Link
                href={loginHref}
                className="inline-flex min-h-11 items-center rounded-lg bg-foreground px-3.5 py-1.5 font-medium text-background hover:opacity-90"
              >
                Masuk
              </Link>
            </nav>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl min-w-0 flex-1 p-4 sm:p-6">
          {children}
        </main>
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
    { href: "/buyer/favorites", label: "Favorit" },
    { href: "/buyer/cart", label: "Keranjang", badge: cartCount > 0 ? String(cartCount) : undefined },
    { href: "/buyer/orders", label: "Pesanan" },
    { href: "/buyer/profile", label: "Profil" },
    {
      href: "/buyer/notifications",
      label: "Notifikasi",
      badge: unreadCount > 0 ? String(unreadCount) : undefined,
    },
    { href: "/buyer/settings", label: "Pengaturan" },
  ];

  async function handleLogout() {
    await api.auth.signOut();
    router.push("/login");
  }

  const isCatalogGrid = pathname === "/buyer/marketplace";

  return (
    <div lang="id" className="flex min-h-full flex-1 flex-col">
      <header
        className={
          isCatalogGrid
            ? "border-b border-[#e9e8d9] bg-[#fbf7e8]/90 text-[#24231d] backdrop-blur-sm"
            : "border-b border-zinc-200 bg-background dark:border-zinc-800"
        }
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8 lg:px-20">
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/buyer/marketplace" className="inline-flex items-baseline gap-1.5 text-lg font-bold tracking-tight">
              <span>SABER</span>
              <span
                className={
                  isCatalogGrid
                    ? "text-xs font-normal text-[#73716a]"
                    : "text-xs font-normal text-zinc-600 dark:text-zinc-400"
                }
              >
                Sisa Bermanfaat
              </span>
            </Link>
            <Badge tone="info">Pembeli</Badge>
            {isMock && <Badge tone="warning">DEMO / MOCK DATA</Badge>}
          </div>

          <nav aria-label="Navigasi Pembeli" className="flex flex-wrap items-center gap-2 text-sm">
            {navLinks.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                    isCatalogGrid
                      ? active
                        ? "bg-[#807d4a] font-medium text-white"
                        : "text-[#24231d] hover:bg-[#e9e8d9]"
                      : active
                        ? "bg-zinc-900 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
                        : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  {item.label}
                  {item.badge ? ` (${item.badge})` : ""}
                </Link>
              );
            })}
            <Link
              href={
                sessionUser.role === "seller" && sellerSessionVerified
                  ? "/seller/dashboard"
                  : "/register/seller"
              }
              className={
                isCatalogGrid
                  ? "rounded-lg bg-[#24231d] px-3 py-1.5 text-sm font-medium text-white hover:bg-[#3a382f]"
                  : "rounded-lg bg-foreground px-3 py-1.5 text-sm font-medium text-background hover:opacity-90"
              }
            >
              {sessionUser.role === "seller"
                ? sellerSessionVerified
                  ? "Area Penjual"
                  : "Masuk Penjual"
                : "Jadi Penjual"}
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className={
                isCatalogGrid
                  ? "rounded-lg border border-[#807d4a] px-3 py-1.5 text-sm font-medium text-[#24231d] hover:bg-[#e9e8d9]"
                  : "rounded-lg border border-zinc-500 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
              }
            >
              Keluar
            </button>
          </nav>
        </div>
      </header>

      <main
        className={
          isCatalogGrid
            ? "min-w-0 flex-1 bg-white text-[#24231d]"
            : "mx-auto w-full max-w-7xl min-w-0 flex-1 p-4 sm:p-6"
        }
      >
        {!isMock && sessionUser.emailVerified === false && (
          <div
            className={
              isCatalogGrid
                ? "mx-auto max-w-[1440px] px-4 pt-4 sm:px-8 lg:px-20"
                : ""
            }
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <span>
                Alamat email <strong>{sessionUser.email}</strong> belum diverifikasi. Masukkan kode OTP 6 digit dari kotak masuk Anda.
              </span>
              <Link
                href="/verifikasi-email"
                className="inline-flex min-h-9 items-center rounded-md bg-amber-900 px-3 py-1.5 font-semibold text-white hover:bg-amber-800 dark:bg-amber-300 dark:text-zinc-950"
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
    <div lang="id" className="mx-auto flex w-full max-w-7xl flex-1 flex-col lg:flex-row">
      <aside className="border-b border-zinc-200 p-4 dark:border-zinc-800 lg:w-64 lg:shrink-0 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-2">
          <div>
            <Link href="/admin/dashboard" className="text-lg font-bold tracking-tight">
              SABER Admin
            </Link>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Badge tone="danger">Moderator</Badge>
              {isMock && <Badge tone="warning">DEMO / MOCK DATA</Badge>}
            </div>
          </div>
          <button
            type="button"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium lg:hidden"
          >
            {menuOpen ? "Tutup Menu" : "Menu"}
          </button>
        </div>

        <nav
          aria-label="Navigasi Admin"
          className={`mt-4 space-y-4 ${menuOpen ? "block" : "hidden lg:block"}`}
        >
          <Suspense fallback={null}>
            <NavLinks items={adminNavItems} onNavigate={() => setMenuOpen(false)} />
          </Suspense>
          <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <p className="mb-2 truncate text-xs font-medium">{sessionUser.name}</p>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="w-full rounded-lg border border-zinc-400 px-3 py-2 text-left text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Keluar
            </button>
          </div>
        </nav>
      </aside>

      <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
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
