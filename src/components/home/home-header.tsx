"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const sectionLinks = [
  { href: "#tentang", label: "Cara Kerja" },
  { href: "#kategori", label: "5 Kategori" },
  { href: "#akses", label: "Peran & Akses" },
];

export function HomeHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [menuOpen]);

  return (
    <header className="border-b border-zinc-300 bg-background dark:border-zinc-700">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-11 items-baseline gap-2 rounded-md px-1 py-2 text-foreground hover:opacity-80 active:opacity-70"
        >
          <span className="text-lg font-semibold tracking-tight">SABER</span>
          <span className="text-xs text-zinc-600 dark:text-zinc-400">
            Sisa Bermanfaat
          </span>
        </Link>

        <nav
          aria-label="Navigasi Utama"
          className="hidden items-center gap-2 md:flex"
        >
          {sectionLinks.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="inline-flex min-h-11 items-center rounded-md px-3 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-foreground active:bg-zinc-200 motion-reduce:transition-none dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-foreground dark:active:bg-zinc-700"
            >
              {item.label}
            </a>
          ))}
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center rounded-md border border-zinc-500 px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-zinc-100 active:bg-zinc-200 motion-reduce:transition-none dark:border-zinc-400 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
          >
            Login
          </Link>
          <Link
            href="/register/buyer"
            className="inline-flex min-h-11 items-center rounded-md bg-foreground px-3.5 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 active:opacity-80 motion-reduce:transition-none"
          >
            Sign Up
          </Link>
        </nav>

        <button
          ref={triggerRef}
          type="button"
          aria-expanded={menuOpen}
          aria-controls="home-mobile-nav"
          onClick={() => setMenuOpen((prev) => !prev)}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-zinc-500 px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-zinc-100 active:bg-zinc-200 motion-reduce:transition-none md:hidden dark:border-zinc-400 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
        >
          {menuOpen ? "Tutup" : "Menu"}
        </button>
      </div>

      {menuOpen && (
        <nav
          id="home-mobile-nav"
          aria-label="Navigasi Utama Mobile"
          className="border-t border-zinc-300 bg-background px-4 py-3 md:hidden dark:border-zinc-700"
        >
          <div className="mx-auto flex max-w-5xl flex-col gap-2">
            {sectionLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 items-center rounded-md px-3 py-2 text-sm text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-foreground active:bg-zinc-200 motion-reduce:transition-none dark:text-zinc-300 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
              >
                {item.label}
              </a>
            ))}
            <div className="mt-1 flex flex-col gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
              <Link
                href="/login"
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 items-center justify-center rounded-md border border-zinc-500 px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-zinc-100 active:bg-zinc-200 motion-reduce:transition-none dark:border-zinc-400 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
              >
                Login
              </Link>
              <Link
                href="/register/buyer"
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-11 items-center justify-center rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90 active:opacity-80 motion-reduce:transition-none"
              >
                Sign Up
              </Link>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
