"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ImpactSummarySection } from "@/components/shared/impact-cards";
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import {
  categoryLabels,
  formatDate,
  formatIdr,
  listingStatusLabels,
  orderStatusLabels,
} from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type ImpactPeriod,
  type SellerDashboardVM,
  type ServiceError,
} from "@/types/domain";

export default function SellerDashboardPage() {
  const { api, hydrated, isMock, revision } = useApp();
  const [period, setPeriod] = useState<ImpactPeriod>("all");
  const [data, setData] = useState<SellerDashboardVM | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.seller.getDashboard(period);
      setData(res);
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
  }, [hydrated, load, revision]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard Penjual"
        description={
          isMock
            ? "Ringkasan material, pesanan masuk, dan masa aktif listing (data simulasi demo)."
            : "Ringkasan operasional penjual."
        }
        actions={
          <>
            <Link
              href="/seller/materials/new"
              className="inline-flex min-h-10 items-center rounded-xl bg-[#807d4a] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
            >
              Tambah Material
            </Link>
            <Link
              href="/seller/materials"
              className="inline-flex min-h-10 items-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-sm font-semibold text-[#24231d] hover:bg-[#f1f0ea]"
            >
              Lihat Material
            </Link>
            <Link
              href="/seller/orders"
              className="inline-flex min-h-10 items-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-sm font-semibold text-[#24231d] hover:bg-[#f1f0ea]"
            >
              Lihat Pesanan
            </Link>
            <Link
              href="/seller/transactions"
              className="inline-flex min-h-10 items-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-sm font-semibold text-[#24231d] hover:bg-[#f1f0ea]"
            >
              Lihat Transaksi
            </Link>
          </>
        }
      />

      {loading && <LoadingState message="Memuat ringkasan penjual…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}

      {!loading && !error && data && (
        <>
          <ImpactSummarySection
            title="Indikator Dampak Penyaluran Anda"
            impact={data.impact}
            period={period}
            onPeriodChange={setPeriod}
            completedOrdersHref="/seller/orders?status=completed"
          />

          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <StatCard label="Material Tayang" value={String(data.activeCount)} />
            <StatCard label="Menunggu Review" value={String(data.pendingCount)} />
            <StatCard label="Perlu Revisi / Ditolak" value={String(data.revisionOrRejectedCount)} />
            <StatCard label="Pesanan Perlu Diproses" value={String(data.newOrdersCount)} />
            <StatCard label="Mendekati Kedaluwarsa (≤3 hari)" value={String(data.expiringSoonCount)} />
            <StatCard
              label={isMock ? "Pendapatan Selesai (Simulasi)" : "Pendapatan Selesai"}
              value={formatIdr(data.settledRevenueIdr)}
            />
          </section>

          <section className="grid gap-6 lg:grid-cols-2">
            <div className="min-w-0 space-y-3 rounded-2xl border border-[#e5e2d7] bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Material Terbaru</h2>
                <Link href="/seller/materials" className="text-xs underline underline-offset-4">
                  Semua material
                </Link>
              </div>
              {data.recentMaterials.length === 0 ? (
                <EmptyState
                  title="Belum ada material"
                  description="Mulai unggah bahan sisa produksi untuk ditinjau admin."
                  actionLabel="Tambah Material"
                  actionHref="/seller/materials/new"
                />
              ) : (
                <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {data.recentMaterials.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <Link
                          href={`/seller/materials/${item.id}`}
                          className="block truncate font-medium underline-offset-4 hover:underline"
                        >
                          {item.name}
                        </Link>
                        <p className="text-xs text-zinc-600 dark:text-zinc-400">
                          {categoryLabels[item.category]} · {item.quantity} {item.unit} · Batas{" "}
                          {formatDate(item.expiresAt)}
                        </p>
                      </div>
                      <Badge
                        tone={
                          item.status === "published"
                            ? "success"
                            : item.status === "rejected"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {listingStatusLabels[item.status]}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="min-w-0 space-y-3 rounded-2xl border border-[#e5e2d7] bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">Pesanan Terbaru</h2>
                <Link href="/seller/orders" className="text-xs underline underline-offset-4">
                  Semua pesanan
                </Link>
              </div>
              {data.recentOrders.length === 0 ? (
                <EmptyState
                  title="Belum ada pesanan"
                  description="Pesanan pembeli akan tampil di sini setelah checkout."
                />
              ) : (
                <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {data.recentOrders.map((order) => (
                    <li key={order.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <Link
                          href={`/seller/orders/${order.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {order.id}
                        </Link>
                        <p className="truncate text-xs text-zinc-600 dark:text-zinc-400">
                          {order.buyerName} · {formatIdr(order.total)}
                        </p>
                      </div>
                      <Badge tone={order.status === "completed" ? "success" : "info"}>
                        {orderStatusLabels[order.status]}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[#e5e2d7] bg-white p-4 shadow-[0_6px_24px_-14px_rgba(36,35,29,0.08)]">
      <p className="text-xs font-medium text-[#5c5a52]">{label}</p>
      <p className="mt-1 font-[family-name:var(--font-montserrat)] text-2xl font-bold tracking-tight text-[#24231d]">
        {value}
      </p>
    </div>
  );
}
