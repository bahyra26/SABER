"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { SaberBrand } from "@/components/shared/saber-brand";
import { Badge, ErrorState, LoadingState } from "@/components/shared/ui-states";
import { categoryLabels, formatDate, formatIdr } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type ImpactPeriod,
  type ImpactSummary,
  type ServiceError,
} from "@/types/domain";

const PERIOD_OPTIONS: ReadonlyArray<{ value: ImpactPeriod; label: string }> = [
  { value: "all", label: "Semua waktu" },
  { value: "30d", label: "30 hari terakhir" },
  { value: "7d", label: "7 hari terakhir" },
];

const CO2_FACTORS: ReadonlyArray<{ category: string; factor: string }> = [
  { category: "Organik", factor: "0,9 kg CO2e/kg" },
  { category: "Kardus & Kertas", factor: "1,2 kg CO2e/kg" },
  { category: "Kayu & Mebel", factor: "1,6 kg CO2e/kg" },
  { category: "Plastik", factor: "2,0 kg CO2e/kg" },
  { category: "Kain & Tekstil", factor: "3,6 kg CO2e/kg" },
];

export default function ImpactPage() {
  const { api, hydrated, sessionUser } = useApp();
  const [period, setPeriod] = useState<ImpactPeriod>("all");
  const [impact, setImpact] = useState<ImpactSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.impact.getPlatformImpact(period);
      setImpact(data);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api, period]);

  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [hydrated, load]);

  const categories = impact?.byCategory ?? [];
  const maxActiveListings = Math.max(1, ...categories.map((item) => item.activeListings ?? 0));

  const accountHref =
    hydrated && sessionUser
      ? sessionUser.role === "admin"
        ? "/admin/dashboard"
        : "/buyer/marketplace"
      : "/login";
  const accountLabel =
    hydrated && sessionUser
      ? sessionUser.role === "admin"
        ? "Area Admin"
        : "Katalog"
      : "Masuk";

  return (
    <div
      lang="id"
      className="relative flex min-h-full flex-1 flex-col overflow-x-clip bg-white font-[family-name:var(--font-montserrat)] text-[#24231d]"
    >
      {/* Subtle Figma warm butter-yellow ambient wash at top */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[440px] overflow-hidden select-none">
        <div className="mx-auto relative h-full w-full max-w-[1440px]">
          <Image
            src="/images/catalog/glow-top.svg"
            alt=""
            width={2077}
            height={1486}
            unoptimized
            className="absolute left-[10%] top-[-420px] w-[1100px] max-w-none opacity-80"
          />
        </div>
      </div>

      {/* Header */}
      <header className="relative z-20 border-b border-[#e5e2d7] bg-[#fbf7e8]/90 backdrop-blur-xs">
        <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <Link href="/" className="inline-flex min-h-11 items-center">
            <SaberBrand variant="color" size="sm" subtitle="Sisa Bermanfaat" />
          </Link>

          <nav aria-label="Navigasi Halaman Dampak" className="flex flex-wrap items-center gap-2 text-sm">
            <Link
              href="/"
              className="inline-flex min-h-10 items-center rounded-full px-3.5 py-1.5 font-medium text-[#45433b] transition-colors hover:bg-[#e9e8d9] hover:text-[#24231d]"
            >
              Beranda
            </Link>
            <Link
              href="/buyer/marketplace"
              className="inline-flex min-h-10 items-center rounded-full px-3.5 py-1.5 font-medium text-[#45433b] transition-colors hover:bg-[#e9e8d9] hover:text-[#24231d]"
            >
              Katalog
            </Link>
            <Link
              href="/upcycling"
              className="inline-flex min-h-10 items-center rounded-full px-3.5 py-1.5 font-medium text-[#45433b] transition-colors hover:bg-[#e9e8d9] hover:text-[#24231d]"
            >
              AI Upcycling
            </Link>
            <Link
              href={accountHref}
              className="inline-flex min-h-10 items-center justify-center rounded-full bg-[#807d4a] px-5 py-1.5 font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
            >
              {accountLabel}
            </Link>
          </nav>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-[1280px] flex-1 space-y-10 px-4 py-10 sm:px-8 sm:py-14">
        {/* Heading + Period Controls */}
        <section className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={impact?.mode === "simulated" ? "warning" : "success"}>
                {impact?.mode === "simulated" ? "Mode Simulasi Demo" : "Data Langsung SABER"}
              </Badge>
              {impact && (
                <span className="text-xs font-medium text-[#5c5a52]">
                  Diperbarui {formatDate(impact.periodEnd)}
                </span>
              )}
            </div>
            <h1 className="text-3xl font-medium leading-tight tracking-[-0.015em] text-[#24231d] sm:text-5xl">
              Jejak <span className="font-bold text-[#807d4a]">Dampak Sirkular</span> UMKM
            </h1>
            <p className="text-base leading-relaxed text-[#5c5a52] sm:text-lg">
              Ringkasan terbuka bahan sisa produksi yang siap diolah ulang, jaringan UMKM terverifikasi, serta estimasi penghematan emisi CO2e dari transaksi selesai.
            </p>
          </div>

          <div
            role="group"
            aria-label="Filter periode dampak"
            className="inline-flex flex-wrap gap-2 rounded-2xl border border-[#e5e2d7] bg-[#fbf7e8] p-1.5"
          >
            {PERIOD_OPTIONS.map((opt) => {
              const active = period === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPeriod(opt.value)}
                  className={`min-h-10 rounded-xl px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                    active
                      ? "bg-[#807d4a] text-white"
                      : "text-[#45433b] hover:bg-[#e9e8d9] hover:text-[#24231d]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        {loading && <LoadingState message="Memuat ringkasan dampak lingkungan SABER..." />}
        {error && <ErrorState error={error} onRetry={() => void load()} />}

        {!loading && !error && impact && (
          <>
            {/* Asymmetric Primary Metrics */}
            <section aria-label="Ringkasan utama dampak" className="grid gap-6 lg:grid-cols-12">
              <article className="flex flex-col justify-between gap-6 rounded-[28px] border border-[#e5e2d7] bg-[#fbf7e8] p-7 lg:col-span-7">
                <div className="space-y-2">
                  <p className="text-xs font-semibold tracking-wide text-[#807d4a] uppercase">
                    Kapasitas Katalog Aktif
                  </p>
                  <div className="flex flex-wrap items-baseline gap-3">
                    <p className="text-4xl font-bold tracking-tight text-[#24231d] sm:text-5xl">
                      {(impact.totalAvailableStockKg ?? 0).toLocaleString("id-ID")} kg
                    </p>
                    <span className="text-sm font-medium text-[#5c5a52]">
                      bahan siap olah terdata satuan berat
                    </span>
                  </div>
                </div>

                <div className="grid gap-4 border-t border-[#e5e2d7] pt-5 sm:grid-cols-3">
                  <div>
                    <p className="text-xs font-medium text-[#5c5a52]">Listing Terverifikasi</p>
                    <p className="mt-1 text-2xl font-bold text-[#24231d]">
                      {(impact.activeListingsCount ?? 0).toLocaleString("id-ID")}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#5c5a52]">UMKM Aktif</p>
                    <p className="mt-1 text-2xl font-bold text-[#24231d]">
                      {(impact.activeSellersCount ?? 0).toLocaleString("id-ID")}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-[#5c5a52]">Kota Terjangkau</p>
                    <p className="mt-1 text-2xl font-bold text-[#24231d]">
                      {(impact.activeCitiesCount ?? 0).toLocaleString("id-ID")}
                    </p>
                  </div>
                </div>
              </article>

              <article className="flex flex-col justify-between gap-6 rounded-[28px] bg-[#24231d] p-7 text-white lg:col-span-5">
                <div className="space-y-2">
                  <p className="text-xs font-semibold tracking-wide text-[#ebd67b] uppercase">
                    Realisasi Transaksi Selesai
                  </p>
                  <p className="text-4xl font-bold tracking-tight sm:text-5xl">
                    {(impact.estimatedCo2SavedKg ?? 0).toLocaleString("id-ID")}{" "}
                    <span className="text-xl font-semibold text-[#ebd67b]">kg CO2e</span>
                  </p>
                  <p className="text-sm text-[#e9e8d9]">
                    Estimasi emisi dicegah dari{" "}
                    <strong className="text-white">
                      {(impact.transferredKnownWeightKg ?? 0).toLocaleString("id-ID")} kg
                    </strong>{" "}
                    bahan terselamatkan.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4 border-t border-white/15 pt-5">
                  <div>
                    <p className="text-xs text-[#c9c7bf]">Pesanan Selesai</p>
                    <p className="mt-1 text-2xl font-bold text-white">
                      {impact.completedOrderCount.toLocaleString("id-ID")}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#c9c7bf]">Nilai Ekonomi UMKM</p>
                    <p className="mt-1 text-lg font-bold text-[#ebd67b] sm:text-xl">
                      {impact.estimatedSellerRevenueIdr !== null
                        ? formatIdr(impact.estimatedSellerRevenueIdr)
                        : "Rp0"}
                    </p>
                  </div>
                </div>
              </article>
            </section>

            {/* Category Breakdown */}
            <section
              aria-labelledby="kategori-dampak-heading"
              className="rounded-[28px] border border-[#e5e2d7] bg-white p-6 sm:p-8"
            >
              <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h2
                    id="kategori-dampak-heading"
                    className="text-xl font-bold text-[#24231d] sm:text-2xl"
                  >
                    Distribusi per Kategori Material
                  </h2>
                  <p className="mt-1 text-sm text-[#5c5a52]">
                    Klik kategori untuk langsung melihat listing bahan sisa terverifikasi di katalog.
                  </p>
                </div>
                <Link
                  href="/buyer/marketplace"
                  className="text-sm font-semibold text-[#807d4a] underline underline-offset-4 hover:text-[#6e6b3e]"
                >
                  Lihat seluruh katalog
                </Link>
              </div>

              <div className="divide-y divide-[#e5e2d7]">
                {categories.map((row) => {
                  const activeCount = row.activeListings ?? 0;
                  const kgDiverted = row.kgDiverted ?? 0;
                  const co2Saved = row.estimatedCo2SavedKg ?? 0;
                  const pct = Math.max(
                    4,
                    Math.round((activeCount / maxActiveListings) * 100),
                  );
                  return (
                    <div
                      key={row.category}
                      className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Link
                            href={`/buyer/marketplace?category=${row.category}`}
                            className="text-base font-bold text-[#24231d] transition-colors hover:text-[#807d4a]"
                          >
                            {categoryLabels[row.category] ?? row.label}
                          </Link>
                          <span className="text-sm font-semibold text-[#807d4a]">
                            {activeCount} listing aktif
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#f1f0ea]">
                          <div
                            className="h-full rounded-full bg-[#807d4a] transition-[width] duration-300"
                            style={{ width: `${activeCount > 0 ? pct : 0}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-4 text-xs text-[#5c5a52] sm:min-w-[260px] sm:justify-end">
                        <span>
                          Terselamatkan:{" "}
                          <strong className="text-[#24231d]">
                            {kgDiverted.toLocaleString("id-ID")} kg
                          </strong>
                        </span>
                        <span>
                          CO2e:{" "}
                          <strong className="text-[#24231d]">
                            {co2Saved.toLocaleString("id-ID")} kg
                          </strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Top Cities + Methodology */}
            <section className="grid gap-6 lg:grid-cols-12">
              <article className="space-y-4 rounded-[28px] border border-[#e5e2d7] bg-white p-6 sm:p-7 lg:col-span-5">
                <h2 className="text-lg font-bold text-[#24231d]">Aktivitas Kota</h2>
                {impact.topCities && impact.topCities.length > 0 ? (
                  <ul className="divide-y divide-[#e5e2d7] text-sm">
                    {impact.topCities.map((entry) => (
                      <li
                        key={`${entry.city}-${entry.province}`}
                        className="flex items-center justify-between gap-3 py-2.5"
                      >
                        <div>
                          <p className="font-semibold text-[#24231d]">{entry.city}</p>
                          <p className="text-xs text-[#5c5a52]">{entry.province}</p>
                        </div>
                        <Badge tone="neutral">{entry.orders} transaksi</Badge>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm leading-relaxed text-[#5c5a52]">
                    Saat ini katalog aktif menjangkau{" "}
                    <strong className="text-[#24231d]">
                      {impact.activeCitiesCount ?? 0} kota
                    </strong>{" "}
                    di Indonesia. Peringkat kota transaksi akan terisi otomatis seiring pesanan selesai terkonfirmasi.
                  </p>
                )}
              </article>

              <article className="space-y-4 rounded-[28px] border border-[#e9e8d9] bg-[#fbf7e8] p-6 sm:p-7 lg:col-span-7">
                <h2 className="text-lg font-bold text-[#24231d]">Transparansi Metodologi</h2>
                <p className="text-sm leading-relaxed text-[#45433b]">
                  {impact.methodologyNote ??
                    "Total berat hanya menghitung pesanan selesai bersatuan berat (kg, gram, ton, kwintal) tanpa menaksir satuan non-berat seperti pcs atau lembar. Pendapatan merupakan nilai material di luar ongkir."}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {CO2_FACTORS.map((item) => (
                    <span
                      key={item.category}
                      className="rounded-full border border-[#d4d0c3] bg-white px-3 py-1 text-xs font-medium text-[#45433b]"
                    >
                      {item.category}: <strong className="text-[#24231d]">{item.factor}</strong>
                    </span>
                  ))}
                </div>
              </article>
            </section>

            {/* Action Strip */}
            <section className="flex flex-col items-start justify-between gap-6 rounded-[28px] bg-[#807d4a] px-6 py-8 text-white sm:px-10 lg:flex-row lg:items-center">
              <div className="max-w-xl space-y-1.5">
                <h2 className="text-2xl font-bold">Mulai Olah Bahan Sisa Hari Ini</h2>
                <p className="text-sm text-[#f1f0ea] sm:text-base">
                  Cari material sisa terverifikasi di kotamu atau konsultasikan ide produk olahan ulang bersama AI Upcycling.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link
                  href="/buyer/marketplace"
                  className="inline-flex min-h-12 items-center justify-center rounded-2xl bg-[#fbf7e8] px-6 py-3 text-sm font-bold text-[#24231d] transition-colors hover:bg-white"
                >
                  Jelajahi Bahan Sisa
                </Link>
                <Link
                  href="/upcycling"
                  className="inline-flex min-h-12 items-center justify-center rounded-2xl border border-[#e9e8d9]/80 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/10"
                >
                  Coba AI Upcycling
                </Link>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
