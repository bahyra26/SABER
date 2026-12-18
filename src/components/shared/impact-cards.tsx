"use client";

import Link from "next/link";
import { Badge } from "@/components/shared/ui-states";
import { formatDate, formatIdr } from "@/lib/utils/format";
import type { ImpactPeriod, ImpactSummary } from "@/types/domain";

export function ImpactSummarySection({
  title,
  impact,
  period,
  onPeriodChange,
  completedOrdersHref,
}: {
  title: string;
  impact: ImpactSummary;
  period: ImpactPeriod;
  onPeriodChange: (next: ImpactPeriod) => void;
  completedOrdersHref: string;
}) {
  const isSimulated = impact.mode === "simulated";
  const hasCo2 =
    impact.estimatedCo2SavedKg !== undefined && impact.estimatedCo2SavedKg !== null;

  return (
    <section
      aria-labelledby="impact-section-title"
      className="space-y-4 rounded-2xl border border-[#e5e2d7] bg-white p-5 shadow-[0_8px_28px_-14px_rgba(36,35,29,0.1)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="impact-section-title"
              className="font-[family-name:var(--font-montserrat)] text-base font-bold text-[#24231d]"
            >
              {title}
            </h2>
            <Badge tone={isSimulated ? "warning" : "success"}>
              {isSimulated ? "Mode Simulasi Demo" : "Data Terverifikasi SABER"}
            </Badge>
          </div>
          <p className="text-xs text-[#5c5a52]">
            Periode:{" "}
            {impact.periodStart
              ? `${formatDate(impact.periodStart)} s.d. ${formatDate(impact.periodEnd)}`
              : `Semua waktu s.d. ${formatDate(impact.periodEnd)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs font-medium text-[#24231d]">
            <span>Ubah Periode</span>
            <select
              aria-label="Ubah Periode"
              value={period}
              onChange={(event) => onPeriodChange(event.target.value as ImpactPeriod)}
              className="min-h-9 rounded-xl border border-[#c9c7bf] bg-white px-3 py-1.5 text-xs text-[#24231d] focus:border-[#807d4a] focus:outline-none"
            >
              <option value="all">Semua waktu</option>
              <option value="7d">7 hari terakhir</option>
              <option value="30d">30 hari terakhir</option>
            </select>
          </label>
          <Link
            href={completedOrdersHref}
            className="inline-flex min-h-9 items-center rounded-xl border border-[#c9c7bf] bg-[#fbf7e8] px-3 py-1.5 text-xs font-semibold text-[#24231d] transition-colors hover:bg-[#e9e8d9]"
          >
            Lihat Pesanan Selesai
          </Link>
        </div>
      </div>

      <div className={`grid gap-4 ${hasCo2 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}>
        <article className="rounded-xl border border-[#e9e8d9] bg-[#fbf7e8] p-4">
          <p className="text-xs font-medium text-[#5c5a52]">Berat bahan sisa tersalurkan</p>
          <p className="mt-1.5 font-[family-name:var(--font-montserrat)] text-xl font-bold text-[#24231d]">
            {impact.transferredKnownWeightKg !== null
              ? `${impact.transferredKnownWeightKg.toLocaleString("id-ID")} kg`
              : "Belum ada data berat (kg)"}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-[#5c5a52]">
            Cakupan terukur: {impact.ordersWithKnownWeight} dari {impact.completedOrderCount} transaksi selesai.{" "}
            {impact.itemsWithUnknownWeight > 0
              ? `${impact.itemsWithUnknownWeight} item satuan non-kg (pcs/lainnya) tidak dikonversi menjadi kg.`
              : "Hanya unit kg/gram yang dihitung."}
          </p>
        </article>

        {hasCo2 && (
          <article className="rounded-xl border border-[#e9e8d9] bg-[#fbf7e8] p-4">
            <p className="text-xs font-medium text-[#5c5a52]">Estimasi CO2e dicegah</p>
            <p className="mt-1.5 font-[family-name:var(--font-montserrat)] text-xl font-bold text-[#807d4a]">
              {`${(impact.estimatedCo2SavedKg ?? 0).toLocaleString("id-ID")} kg CO2e`}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#5c5a52]">
              Dihitung dari berat material tersalurkan dengan faktor emisi konservatif tiap kategori.
            </p>
          </article>
        )}

        <article className="rounded-xl border border-[#e9e8d9] bg-[#fbf7e8] p-4">
          <p className="text-xs font-medium text-[#5c5a52]">Jumlah transaksi selesai</p>
          <p className="mt-1.5 font-[family-name:var(--font-montserrat)] text-xl font-bold text-[#24231d]">
            {impact.completedOrderCount} transaksi
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-[#5c5a52]">
            Menghitung ID transaksi selesai unik; pesanan pending atau dibatalkan tidak dihitung.
          </p>
        </article>

        <article className="rounded-xl border border-[#e9e8d9] bg-[#fbf7e8] p-4">
          <p className="text-xs font-medium text-[#5c5a52]">
            Estimasi tambahan pendapatan seller
          </p>
          <p className="mt-1.5 font-[family-name:var(--font-montserrat)] text-xl font-bold text-[#24231d]">
            {impact.estimatedSellerRevenueIdr !== null
              ? formatIdr(impact.estimatedSellerRevenueIdr)
              : "-"}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-[#5c5a52]">
            Estimasi bruto nilai material di luar ongkir/biaya dan bukan laba bersih.
          </p>
        </article>
      </div>
    </section>
  );
}
