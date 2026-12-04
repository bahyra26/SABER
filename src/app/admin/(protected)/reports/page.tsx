"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import { formatDateTime } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ReportVM, type ServiceError } from "@/types/domain";

export default function AdminReportsPage() {
  const { api, hydrated, revision } = useApp();
  const [reports, setReports] = useState<ReportVM[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "resolved" | "dismissed">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);
  const [target, setTarget] = useState<{ report: ReportVM; next: "resolved" | "dismissed" } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.admin.listReports(statusFilter);
      setReports(page.items);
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

  async function handleResolve(note: string) {
    if (!target || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.admin.resolveReport(target.report.id, target.next, note);
      setTarget(null);
      await load();
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Laporan Pengguna" description="Antrean laporan masalah material, pesanan, atau akun." />

      <label className="block text-sm font-medium">
        Filter status:{" "}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="ml-2 rounded-lg border border-zinc-400 bg-background px-3 py-1.5 text-sm"
        >
          <option value="all">Semua</option>
          <option value="open">Terbuka</option>
          <option value="resolved">Diselesaikan</option>
          <option value="dismissed">Ditolak / Diabaikan</option>
        </select>
      </label>

      {loading && <LoadingState message="Memuat laporan…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}
      {!loading && !error && reports.length === 0 && (
        <EmptyState title="Tidak ada laporan" description="Belum ada laporan pengguna pada filter ini." />
      )}

      {!loading && !error && reports.length > 0 && (
        <ul className="space-y-3">
          {reports.map((rep) => (
            <li key={rep.id} className="space-y-2 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={rep.status === "open" ? "warning" : "success"}>{rep.status}</Badge>
                  <span className="font-semibold">{rep.targetLabel}</span>
                </div>
                <span className="text-xs text-zinc-500">{formatDateTime(rep.createdAt)}</span>
              </div>
              <p>
                <strong>Pelapor:</strong> {rep.reporterName} · <strong>Alasan:</strong> {rep.reason}
              </p>
              {rep.resolutionNote && (
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Resolusi: {rep.resolutionNote}
                </p>
              )}
              {rep.status === "open" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setTarget({ report: rep, next: "resolved" })}
                    className="rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background"
                  >
                    Tandai Selesai
                  </button>
                  <button
                    type="button"
                    onClick={() => setTarget({ report: rep, next: "dismissed" })}
                    className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium"
                  >
                    Tutup Laporan
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(target)}
        title={target?.next === "resolved" ? "Selesaikan laporan" : "Tutup laporan"}
        description={`Catat hasil penanganan untuk laporan "${target?.report.targetLabel}".`}
        confirmLabel="Simpan Resolusi"
        requireReason
        reasonLabel="Catatan resolusi (wajib)"
        busy={busy}
        onCancel={() => setTarget(null)}
        onConfirm={(note) => void handleResolve(note)}
      />
    </div>
  );
}
