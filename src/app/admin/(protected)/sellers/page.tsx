"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import { formatDateTime } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type SellerApplicationVM,
  type ServiceError,
} from "@/types/domain";

type FilterStatus = "pending" | "approved" | "rejected" | "all";

const statusMeta: Record<
  SellerApplicationVM["status"],
  { label: string; tone: "warning" | "success" | "danger" }
> = {
  pending: { label: "Menunggu Tinjauan", tone: "warning" },
  approved: { label: "Disetujui", tone: "success" },
  rejected: { label: "Ditolak", tone: "danger" },
};

export default function AdminSellerVerificationPage() {
  const { api, hydrated, revision } = useApp();
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("pending");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<SellerApplicationVM[]>([]);
  const [notesByUser, setNotesByUser] = useState<Record<string, string>>({});
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<ServiceError | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.admin.listSellerApplications(statusFilter);
      setItems(page.items);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api, statusFilter]);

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

  async function handleApprove(app: SellerApplicationVM) {
    if (busyUserId) return;
    setBusyUserId(app.userId);
    setActionError(null);
    setActionSuccess(null);
    try {
      const note = notesByUser[app.userId]?.trim();
      await api.admin.approveSellerApplication(app.userId, note || undefined);
      setActionSuccess(`Penjual "${app.businessName}" (${app.userEmail}) berhasil disetujui.`);
      setNotesByUser((prev) => ({ ...prev, [app.userId]: "" }));
      await load();
    } catch (err) {
      setActionError(toServiceError(err));
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleReject(app: SellerApplicationVM) {
    if (busyUserId) return;
    const reason = (notesByUser[app.userId] ?? "").trim();
    if (reason.length < 5) {
      setActionError({
        code: "VALIDATION",
        message: "Isi alasan penolakan minimal 5 karakter pada kolom catatan sebelum menolak pengajuan.",
      });
      return;
    }
    setBusyUserId(app.userId);
    setActionError(null);
    setActionSuccess(null);
    try {
      await api.admin.rejectSellerApplication(app.userId, reason);
      setActionSuccess(`Pengajuan penjual "${app.businessName}" telah ditolak dengan alasan tercatat.`);
      setNotesByUser((prev) => ({ ...prev, [app.userId]: "" }));
      await load();
    } catch (err) {
      setActionError(toServiceError(err));
    } finally {
      setBusyUserId(null);
    }
  }

  const q = search.trim().toLowerCase();
  const filtered = q
    ? items.filter((item) =>
        `${item.businessName} ${item.businessType} ${item.userName} ${item.userEmail} ${item.city} ${item.province} ${item.picName}`
          .toLowerCase()
          .includes(q),
      )
    : items;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Verifikasi Penjual (UMKM Baru)"
        description="Periksa identitas akun, status verifikasi email, alamat usaha, titik pickup, dan deskripsi UMKM sebelum menyetujui akses Penjual."
      />

      <div className="grid gap-3 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700 sm:grid-cols-2">
        <label className="block space-y-1 text-xs font-medium">
          <span>Cari nama UMKM / pemilik / email / kota</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari pengajuan penjual…"
            className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
          />
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Status verifikasi</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as FilterStatus)}
            className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
          >
            <option value="pending">Menunggu tinjauan</option>
            <option value="approved">Disetujui</option>
            <option value="rejected">Ditolak</option>
            <option value="all">Semua pengajuan</option>
          </select>
        </label>
      </div>

      {actionSuccess && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
        >
          {actionSuccess}
        </div>
      )}
      {actionError && <ErrorState error={actionError} />}

      {loading && <LoadingState message="Memuat antrean verifikasi penjual…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}
      {!loading && !error && filtered.length === 0 && (
        <EmptyState
          title="Tidak ada pengajuan penjual pada filter ini"
          description="Semua pengajuan UMKM pada status yang dipilih sudah selesai ditinjau atau belum ada pendaftar baru."
        />
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="space-y-4">
          {filtered.map((app) => {
            const meta = statusMeta[app.status];
            const isBusy = busyUserId === app.userId;
            return (
              <article
                key={app.userId}
                className="space-y-4 rounded-2xl border border-[#e5e2d7] bg-white p-5 shadow-[0_6px_24px_-14px_rgba(36,35,29,0.08)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold">{app.businessName}</h2>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                      <Badge tone={app.emailVerified ? "success" : "danger"}>
                        {app.emailVerified ? "Email Terverifikasi" : "Email Belum Verifikasi"}
                      </Badge>
                      {app.userStatus === "suspended" && (
                        <Badge tone="danger">Akun Ditangguhkan</Badge>
                      )}
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      Diajukan: {formatDateTime(app.submittedAt)}
                      {app.reviewedAt ? ` • Ditinjau: ${formatDateTime(app.reviewedAt)}` : ""}
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 rounded-lg bg-zinc-50 p-4 text-sm dark:bg-zinc-900 sm:grid-cols-2 lg:grid-cols-3">
                  <div>
                    <p className="text-xs font-medium text-zinc-500">Pemilik Akun</p>
                    <p className="font-medium">{app.userName}</p>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">{app.userEmail}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-zinc-500">Penanggung Jawab (PIC) & WA</p>
                    <p className="font-medium">{app.picName}</p>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">{app.phone || "-"}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-zinc-500">Jenis Usaha & Domisili</p>
                    <p className="font-medium">{app.businessType}</p>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      {app.city}
                      {app.province ? `, ${app.province}` : ""}
                    </p>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-2">
                    <p className="text-xs font-medium text-zinc-500">Alamat Usaha & Titik Pickup</p>
                    {app.address && <p className="text-xs text-zinc-700 dark:text-zinc-300">Usaha: {app.address}</p>}
                    <p className="text-xs text-zinc-700 dark:text-zinc-300">Pickup: {app.pickupAddress}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium text-zinc-500">Jam Operasional</p>
                    <p className="text-xs text-zinc-700 dark:text-zinc-300">{app.operationalHours}</p>
                  </div>
                  {app.description && (
                    <div className="sm:col-span-2 lg:col-span-3">
                      <p className="text-xs font-medium text-zinc-500">Deskripsi Usaha & Bahan Sisa</p>
                      <p className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                        {app.description}
                      </p>
                    </div>
                  )}
                </div>

                {app.verificationNote && (
                  <p className="rounded-lg border border-zinc-200 bg-background px-3 py-2 text-xs text-zinc-700 dark:border-zinc-700 dark:text-zinc-300">
                    <strong>Catatan tinjauan terakhir:</strong> {app.verificationNote}
                  </p>
                )}

                <div className="space-y-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                  <label className="block space-y-1 text-xs font-medium">
                    <span>
                      Catatan verifikasi admin (opsional untuk setujui, wajib min. 5 karakter untuk tolak)
                    </span>
                    <textarea
                      rows={2}
                      value={notesByUser[app.userId] ?? ""}
                      onChange={(e) =>
                        setNotesByUser((prev) => ({ ...prev, [app.userId]: e.target.value }))
                      }
                      placeholder="Contoh: Alamat pickup jelas & kontak WA aktif / Mohon lengkapi detail lokasi gudang pickup."
                      className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
                    />
                  </label>

                  <div className="flex flex-wrap gap-2">
                    {app.status !== "approved" && (
                      <button
                        type="button"
                        disabled={isBusy || app.userStatus === "suspended"}
                        onClick={() => void handleApprove(app)}
                        className="inline-flex min-h-10 items-center rounded-xl bg-[#807d4a] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#6e6b3e] disabled:opacity-50"
                      >
                        {isBusy ? "Memproses…" : "Setujui Sebagai Penjual"}
                      </button>
                    )}
                    {app.status !== "rejected" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReject(app)}
                        className="rounded-lg border border-red-400 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-700 dark:text-red-300 dark:hover:bg-red-950/40"
                      >
                        {isBusy
                          ? "Memproses…"
                          : app.status === "approved"
                            ? "Cabut & Tolak Status Penjual"
                            : "Tolak Pengajuan"}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
