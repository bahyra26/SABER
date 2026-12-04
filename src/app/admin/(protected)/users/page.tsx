"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import { roleLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type Role, type ServiceError, type UserVM } from "@/types/domain";

export default function AdminUsersPage() {
  const { api, hydrated, revision } = useApp();
  const [users, setUsers] = useState<UserVM[]>([]);
  const [roleFilter, setRoleFilter] = useState<Role | "all">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.admin.listUsers(roleFilter);
      setUsers(page.items);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api, roleFilter]);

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
      <PageHeader title="Kelola Pengguna" description="Daftar akun penjual, pembeli, dan admin." />

      <label className="block text-sm font-medium">
        Filter peran:{" "}
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as Role | "all")}
          className="ml-2 rounded-lg border border-zinc-400 bg-background px-3 py-1.5 text-sm"
        >
          <option value="all">Semua peran</option>
          <option value="seller">Penjual</option>
          <option value="buyer">Pembeli</option>
          <option value="admin">Admin</option>
        </select>
      </label>

      {loading && <LoadingState message="Memuat pengguna…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}
      {!loading && !error && users.length === 0 && (
        <EmptyState title="Tidak ada pengguna" description="Belum ada pengguna pada filter ini." />
      )}

      {!loading && !error && users.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-zinc-300 dark:border-zinc-700">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="border-b border-zinc-300 bg-zinc-50 text-xs uppercase dark:border-zinc-700 dark:bg-zinc-900">
              <tr>
                <th className="p-3">Nama</th>
                <th className="p-3">Peran</th>
                <th className="p-3">Kota</th>
                <th className="p-3">Status</th>
                <th className="p-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="p-3">
                    <p className="font-medium">{u.businessName || u.name}</p>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">{u.email}</p>
                  </td>
                  <td className="p-3">{roleLabels[u.role]}</td>
                  <td className="p-3">{u.city || "-"}</td>
                  <td className="p-3">
                    <Badge tone={u.status === "active" ? "success" : "danger"}>
                      {u.status === "active" ? "Aktif" : "Ditangguhkan"}
                    </Badge>
                  </td>
                  <td className="p-3">
                    <Link
                      href={`/admin/users/${u.id}`}
                      className="rounded border border-zinc-400 px-2.5 py-1 text-xs font-medium"
                    >
                      Detail
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
