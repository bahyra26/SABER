"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import { SABER_INPUT, SABER_TABLE_HEAD, SABER_TABLE_WRAP } from "@/lib/ui/saber-ui";
import { formatDateTime } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type AuditLogVM, type ServiceError } from "@/types/domain";

export default function AdminAuditLogsPage() {
  const { api, hydrated, revision } = useApp();
  const [logs, setLogs] = useState<AuditLogVM[]>([]);
  const [filterId, setFilterId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.admin.listAuditLogs(filterId.trim() || undefined);
      setLogs(page.items);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api, filterId]);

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
        title="Audit Log Tindakan (Read-only)"
        description="Riwayat moderasi material, status pengguna, dan resolusi laporan."
      />

      <label className="block max-w-sm space-y-1 text-xs font-medium">
        <span>Filter ID Entitas (opsional)</span>
        <input
          type="search"
          value={filterId}
          onChange={(e) => setFilterId(e.target.value)}
          placeholder="Contoh: mat-textile-1"
          className={SABER_INPUT}
        />
      </label>

      {loading && <LoadingState message="Memuat audit log…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}
      {!loading && !error && logs.length === 0 && (
        <EmptyState title="Belum ada catatan audit" description="Tindakan moderasi akan terekam di sini." />
      )}

      {!loading && !error && logs.length > 0 && (
        <div className={SABER_TABLE_WRAP}>
          <table className="w-full min-w-[660px] text-left text-sm">
            <thead className={SABER_TABLE_HEAD}>
              <tr>
                <th className="p-3">Waktu</th>
                <th className="p-3">Aktor</th>
                <th className="p-3">Tindakan</th>
                <th className="p-3">Entitas</th>
                <th className="p-3">Alasan / Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5e2d7]">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="p-3 text-xs">{formatDateTime(log.createdAt)}</td>
                  <td className="p-3">{log.actorName}</td>
                  <td className="p-3">
                    <Badge tone="neutral">{log.action}</Badge>
                  </td>
                  <td className="p-3 font-mono text-xs">
                    {log.entityType}:{log.entityId}
                  </td>
                  <td className="p-3 text-xs">{log.reason || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
