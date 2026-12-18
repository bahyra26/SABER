"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import { evaluateAdminSafetyVerdict } from "@/lib/policy/mock-revised-policy";
import {
  categoryLabels,
  formatDate,
  formatDateTime,
  formatExpiryCountdown,
  isMaterialExpired,
  listingStatusLabels,
  materialCharacteristicsLabels,
} from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type Category,
  type ListingStatus,
  type MaterialVM,
  type ServiceError,
} from "@/types/domain";

export default function AdminVerificationQueuePage() {
  const { api, hydrated, revision } = useApp();
  const [items, setItems] = useState<MaterialVM[]>([]);
  const [checkedAt, setCheckedAt] = useState(0);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category | "all">("all");
  const [status, setStatus] = useState<ListingStatus | "all">("pending_review");
  const [submittedWithinDays, setSubmittedWithinDays] = useState<string>("all");
  const [safetyStatus, setSafetyStatus] = useState<
    "all" | "no_known_policy_trigger" | "needs_review" | "blocked"
  >("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.admin.listPendingMaterials({
        search,
        category,
        status,
        safetyStatus,
        submittedWithinDays:
          submittedWithinDays === "all" ? undefined : Number(submittedWithinDays),
        limit: 50,
      });
      setItems(page.items);
      setCheckedAt(Date.now());
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api, search, category, status, safetyStatus, submittedWithinDays]);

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
        title="Antrean Verifikasi Material"
        description="Prioritas peninjauan berdasarkan kelengkapan bukti dan indikator risiko, bukan tingkat keyakinan AI."
      />

      <div className="grid gap-3 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700 sm:grid-cols-2 lg:grid-cols-5">
        <label className="block space-y-1 text-xs font-medium">
          <span>Cari material / penjual</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari…"
            className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
          />
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Kategori</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as Category | "all")}
            className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
          >
            <option value="all">Semua kategori</option>
            {Object.entries(categoryLabels).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Status listing</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ListingStatus | "all")}
            className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
          >
            <option value="pending_review">Menunggu peninjauan</option>
            <option value="revision_required">Perlu perbaikan</option>
            <option value="rejected">Ditolak</option>
            <option value="published">Tayang</option>
            <option value="all">Semua status</option>
          </select>
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Indikasi guardrail</span>
          <select
            value={safetyStatus}
            onChange={(e) => setSafetyStatus(e.target.value as typeof safetyStatus)}
            className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
          >
            <option value="all">Semua guardrail</option>
            <option value="blocked">Diblokir</option>
            <option value="needs_review">Perlu tinjauan / bukti kurang</option>
            <option value="no_known_policy_trigger">Tidak ada pemicu tercatat</option>
          </select>
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Waktu pengajuan</span>
          <select
            value={submittedWithinDays}
            onChange={(e) => setSubmittedWithinDays(e.target.value)}
            className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
          >
            <option value="all">Semua tanggal</option>
            <option value="1">24 jam terakhir</option>
            <option value="7">7 hari terakhir</option>
            <option value="30">30 hari terakhir</option>
          </select>
        </label>
      </div>

      {loading && <LoadingState message="Memuat antrean verifikasi…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}
      {!loading && !error && items.length === 0 && (
        <EmptyState
          title="Tidak ada pengajuan sesuai filter"
          description="Coba ubah filter status atau kategori."
        />
      )}

      {!loading && !error && items.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-[#e5e2d7] bg-white">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead className="border-b border-zinc-300 bg-zinc-50 text-xs uppercase dark:border-zinc-700 dark:bg-zinc-900">
              <tr>
                <th className="p-3">Material</th>
                <th className="p-3">Penjual</th>
                <th className="p-3">Kategori AI / Final</th>
                <th className="p-3">Status &amp; Guardrail</th>
                <th className="p-3">Upload &amp; Masa Tayang</th>
                <th className="p-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {items.map((item) => {
                const verdict = evaluateAdminSafetyVerdict(item, checkedAt || item.createdAt);
                return (
                <tr key={item.id}>
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      {item.imageUrls[0] && (
                        <Image
                          src={item.imageUrls[0]}
                          alt={item.name}
                          unoptimized
                          width={48}
                          height={48}
                          className="h-12 w-12 shrink-0 rounded-lg object-cover"
                        />
                      )}
                      <div>
                        <p className="font-medium">{item.name}</p>
                        <p className="text-xs text-zinc-600 dark:text-zinc-400">
                          {item.quantity} {item.unit} · {item.city} ·{" "}
                          {materialCharacteristicsLabels[item.characteristics]} ·{" "}
                          {item.imageUrls.length} foto
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="p-3">{item.sellerName}</td>
                  <td className="p-3 text-xs">
                    <p>Final: {categoryLabels[item.category]}</p>
                    <p className="text-zinc-600 dark:text-zinc-400">
                      AI:{" "}
                      {item.analysis && item.analysis.status !== "error"
                        ? `${categoryLabels[item.analysis.predictedCategory]} (${(item.analysis.confidence * 100).toFixed(0)}%)`
                        : "Manual"}
                    </p>
                    <p
                      className={
                        item.sellerCorrected === true
                          ? "font-medium text-amber-800 dark:text-amber-200"
                          : "text-zinc-600 dark:text-zinc-400"
                      }
                    >
                      Edit dari AI:{" "}
                      {item.sellerCorrected === true
                        ? "Ya (Cek ulang)"
                        : item.sellerCorrected === false
                          ? "Tidak"
                          : "Manual"}
                    </p>
                  </td>
                  <td className="p-3">
                    <div className="flex flex-col gap-1">
                      <Badge tone={item.status === "published" ? "success" : "warning"}>
                        {listingStatusLabels[item.status]}
                      </Badge>
                      <Badge tone={verdict.level}>
                        {verdict.badgeLabel}
                      </Badge>
                      {item.analysis &&
                        "consistency" in item.analysis &&
                        item.analysis.consistency === "inconsistent" && (
                          <Badge tone="warning">Foto AI tidak konsisten</Badge>
                        )}
                    </div>
                  </td>
                  <td className="p-3 text-xs">
                    <p>Upload: {formatDateTime(item.uploadedAt ?? item.createdAt)}</p>
                    <p
                      className={
                        isMaterialExpired(item, checkedAt || item.createdAt)
                          ? "font-medium text-red-700 dark:text-red-300"
                          : "text-zinc-600 dark:text-zinc-400"
                      }
                    >
                      Tayang s.d. {formatDate(item.expiresAt)} (
                      {formatExpiryCountdown(item.expiresAt, checkedAt || item.createdAt)})
                    </p>
                  </td>
                  <td className="p-3">
                    <Link
                      href={`/admin/verification/${item.id}`}
                      className="inline-flex min-h-9 items-center rounded-xl bg-[#807d4a] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#6e6b3e]"
                    >
                      Review Detail
                    </Link>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
