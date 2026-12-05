"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { AuthGuardState, Badge, LoadingState } from "@/components/shared/ui-states";
import { roleLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";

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
  { href: "/admin/verification", label: "Antrean Verifikasi" },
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
  const { hydrated, sessionUser, api, isMock } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);

  const isGuestNewMaterial = pathname === "/seller/materials/new";

  useEffect(() => {
    if (
      hydrated &&
      sessionUser?.role === "seller" &&
      !sessionUser.profileCompleted &&
      pathname !== "/seller/onboarding"
    ) {
      router.replace("/seller/onboarding");
    }
  }, [hydrated, sessionUser, pathname, router]);

  if (!hydrated && !isGuestNewMaterial) {
    return (
      <div className="mx-auto w-full max-w-5xl p-6">
        <LoadingState message="Memuat sesi penjual…" />
      </div>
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

  if (hydrated && !sessionUser && !isGuestNewMaterial) {
    return (
      <AuthGuardState
        kind="unauthenticated"
        loginHref="/login"
        expectedRoleLabel="Penjual (UMKM)"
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
            <Link href={sessionUser ? "/seller/dashboard" : "/login"} className="text-lg font-bold tracking-tight">
              SisaJadi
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
                Masuk Penjual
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
  const router = useRouter();
  const { hydrated, sessionUser, api, isMock, revision } = useApp();
  const [cartCount, setCartCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;
    if (!hydrated || !sessionUser || sessionUser.role !== "buyer") return;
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
  }, [hydrated, sessionUser, api, revision]);

  useEffect(() => {
    if (
      hydrated &&
      sessionUser?.role === "buyer" &&
      !sessionUser.profileCompleted &&
      pathname !== "/buyer/onboarding"
    ) {
      router.replace("/buyer/onboarding");
    }
  }, [hydrated, sessionUser, pathname, router]);

  if (!hydrated) {
    return (
      <div className="mx-auto w-full max-w-5xl p-6">
        <LoadingState message="Memuat sesi pembeli…" />
      </div>
    );
  }

  if (!sessionUser) {
    return (
      <AuthGuardState
        kind="unauthenticated"
        loginHref="/login"
        expectedRoleLabel="Pembeli"
      />
    );
  }

  if (sessionUser.role !== "buyer") {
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

  return (
    <div lang="id" className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-zinc-200 bg-background dark:border-zinc-800">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/buyer/marketplace" className="text-lg font-bold tracking-tight">
              SisaJadi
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
                  className={`rounded-lg px-2.5 py-1.5 ${
                    active
                      ? "bg-zinc-900 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  {item.label}
                  {item.badge ? ` (${item.badge})` : ""}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="rounded-lg border border-zinc-400 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Keluar
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl min-w-0 flex-1 p-4 sm:p-6">{children}</main>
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
              SisaJadi Admin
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
