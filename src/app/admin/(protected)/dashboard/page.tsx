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
import { categoryLabels, formatDateTime, safetyStatusLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type AdminDashboardVM,
  type ImpactPeriod,
  type ServiceError,
} from "@/types/domain";

export default function AdminDashboardPage() {
  const { api, hydrated, isMock, revision } = useApp();
  const [period, setPeriod] = useState<ImpactPeriod>("all");
  const [data, setData] = useState<AdminDashboardVM | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.admin.getDashboard(period));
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
        title="Dashboard Admin & Moderator"
        description={
          isMock
            ? "Ringkasan antrean verifikasi, listing aktif, pengguna, dan laporan (simulasi demo)."
            : "Ringkasan moderasi marketplace."
        }
        actions={
          <>
            <Link
              href="/admin/sellers"
              className="inline-flex min-h-10 items-center rounded-xl bg-[#807d4a] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
            >
              Verifikasi Penjual
              {typeof data?.pendingSellerApplicationsCount === "number" &&
              data.pendingSellerApplicationsCount > 0
                ? ` (${data.pendingSellerApplicationsCount})`
                : ""}
            </Link>
            <Link
              href="/admin/verification"
              className="inline-flex min-h-10 items-center rounded-xl bg-[#24231d] px-4 py-2 text-sm font-semibold text-[#fbf7e8] transition-colors hover:bg-[#3a382f]"
            >
              Verifikasi Material
            </Link>
            <Link
              href="/admin/materials"
              className="inline-flex min-h-10 items-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-sm font-semibold text-[#24231d] hover:bg-[#f1f0ea]"
            >
              Lihat Material
            </Link>
            <Link
              href="/admin/users"
              className="inline-flex min-h-10 items-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-sm font-semibold text-[#24231d] hover:bg-[#f1f0ea]"
            >
              Lihat Pengguna
            </Link>
          </>
        }
      />

      {loading && <LoadingState message="Memuat dashboard admin…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}

      {!loading && !error && data && (
        <>
          <ImpactSummarySection
            title="Indikator Dampak Platform (Agregat)"
            impact={data.impact}
            period={period}
            onPeriodChange={setPeriod}
            completedOrdersHref="/admin/orders?status=completed"
          />

          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat
              label="Penjual Menunggu Approval"
              value={String(data.pendingSellerApplicationsCount ?? 0)}
            />
            <Stat label="Material Menunggu Verifikasi" value={String(data.pendingCount)} />
            <Stat label="Total Penjual Aktif" value={String(data.sellerCount)} />
            <Stat label="Total Pembeli" value={String(data.buyerCount)} />
            <Stat label="Listing Tayang" value={String(data.publishedCount)} />
            <Stat label="Listing Ditolak" value={String(data.rejectedCount)} />
            <Stat label="Laporan Terbuka" value={String(data.openReportsCount)} />
          </section>

          <section className="space-y-3 rounded-2xl border border-[#e5e2d7] bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Antrean Verifikasi Terbaru</h2>
              <Link href="/admin/verification" className="text-xs underline underline-offset-4">
                Semua antrean
              </Link>
            </div>
            {data.latestQueue.length === 0 ? (
              <EmptyState
                title="Antrean verifikasi kosong"
                description="Belum ada pengajuan material baru yang menunggu peninjauan."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-sm">
                  <thead className="border-b border-[#e5e2d7] bg-[#f4f1e4] text-xs font-semibold uppercase tracking-wide text-[#5c5a52]">
                    <tr>
                      <th className="py-2 pr-3">Material</th>
                      <th className="py-2 pr-3">Penjual</th>
                      <th className="py-2 pr-3">Kategori</th>
                      <th className="py-2 pr-3">Guardrail</th>
                      <th className="py-2 pr-3">Waktu</th>
                      <th className="py-2">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e5e2d7]">
                    {data.latestQueue.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2.5 pr-3 font-medium">{item.name}</td>
                        <td className="py-2.5 pr-3">{item.sellerName}</td>
                        <td className="py-2.5 pr-3">{categoryLabels[item.category]}</td>
                        <td className="py-2.5 pr-3">
                          <Badge
                            tone={
                              item.intelligence.safety.status === "blocked"
                                ? "danger"
                                : item.intelligence.safety.status === "needs_review"
                                  ? "warning"
                                  : "success"
                            }
                          >
                            {safetyStatusLabels[item.intelligence.safety.status]}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-3 text-xs">{formatDateTime(item.createdAt)}</td>
                        <td className="py-2.5">
                          <Link
                            href={`/admin/verification/${item.id}`}
                            className="inline-flex min-h-8 items-center rounded-full border border-[#d4d0c3] bg-white px-3 py-1 text-xs font-semibold text-[#24231d] transition-colors hover:border-[#807d4a] hover:bg-[#f1f0ea]"
                          >
                            Review Detail
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[#e5e2d7] bg-white p-4 shadow-[0_6px_24px_-14px_rgba(36,35,29,0.08)]">
      <p className="text-xs font-medium text-[#5c5a52]">{label}</p>
      <p className="mt-1 font-[family-name:var(--font-montserrat)] text-2xl font-bold tracking-tight text-[#24231d]">
        {value}
      </p>
    </div>
  );
}
