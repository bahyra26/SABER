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

  return (
    <section
      aria-labelledby="impact-section-title"
      className="space-y-4 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="impact-section-title" className="text-base font-semibold">
              {title}
            </h2>
            <Badge tone="warning">
              {isSimulated ? "SIMULASI — bukan dampak nyata" : "Data Nyata Backend"}
            </Badge>
          </div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Periode:{" "}
            {impact.periodStart
              ? `${formatDate(impact.periodStart)} – ${formatDate(impact.periodEnd)}`
              : `Semua waktu s.d. ${formatDate(impact.periodEnd)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-xs font-medium">
            <span>Ubah Periode</span>
            <select
              aria-label="Ubah Periode"
              value={period}
              onChange={(event) => onPeriodChange(event.target.value as ImpactPeriod)}
              className="rounded-lg border border-zinc-400 bg-background px-2.5 py-1.5 text-xs"
            >
              <option value="all">Semua waktu</option>
              <option value="7d">7 hari terakhir</option>
              <option value="30d">30 hari terakhir</option>
            </select>
          </label>
          <Link
            href={completedOrdersHref}
            className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            Lihat Pesanan Selesai
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <article className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Berat bahan sisa tersalurkan</p>
          <p className="mt-1 text-xl font-semibold">
            {impact.transferredKnownWeightKg !== null
              ? `${impact.transferredKnownWeightKg.toLocaleString("id-ID")} kg`
              : "Belum ada data berat (kg)"}
          </p>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            Cakupan terukur: {impact.ordersWithKnownWeight} dari {impact.completedOrderCount} transaksi selesai.{" "}
            {impact.itemsWithUnknownWeight > 0
              ? `${impact.itemsWithUnknownWeight} item satuan non-kg (pcs/lainnya) tidak dikonversi menjadi kg.`
              : "Hanya unit kg/gram yang dihitung."}
          </p>
        </article>

        <article className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Jumlah transaksi selesai</p>
          <p className="mt-1 text-xl font-semibold">{impact.completedOrderCount} transaksi</p>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            Menghitung ID transaksi selesai unik; pesanan pending/dibatalkan tidak dihitung.
          </p>
        </article>

        <article className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Estimasi tambahan pendapatan seller
          </p>
          <p className="mt-1 text-xl font-semibold">
            {impact.estimatedSellerRevenueIdr !== null
              ? formatIdr(impact.estimatedSellerRevenueIdr)
              : "-"}
          </p>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            Estimasi bruto nilai material (di luar ongkir/biaya dan bukan laba bersih).
          </p>
        </article>
      </div>
    </section>
  );
}
