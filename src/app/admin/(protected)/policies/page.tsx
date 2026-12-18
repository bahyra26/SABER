"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import { materialCapabilities, materialSafetyPolicy } from "@/lib/ai";
import {
  MOCK_REVISED_POLICY_CONFIG,
  REVISED_BLACKLIST_ITEMS,
} from "@/lib/policy/mock-revised-policy";
import { SABER_CARD_COMPACT } from "@/lib/ui/saber-ui";
import { riskIndicatorLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type PolicyStatusVM, type ServiceError } from "@/types/domain";

export default function AdminPoliciesPage() {
  const { api, hydrated } = useApp();
  const [policy, setPolicy] = useState<PolicyStatusVM | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPolicy(await api.admin.getPolicies());
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api]);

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

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Kebijakan Keselamatan & Status Aktivasi"
        description="Status aturan keselamatan bahan sisa, masa tayang otomatis, dan daftar larangan B3 SABER."
      />

      {loading && <LoadingState message="Memuat status kebijakan…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}

      {!loading && !error && policy && (
        <>
          <section className={`space-y-3 text-sm ${SABER_CARD_COMPACT}`}>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={policy.activationEnabled ? "success" : "warning"}>
                Aktivasi Server:{" "}
                {policy.activationEnabled
                  ? `Aktif (${policy.activeServerPolicyVersion ?? "Convex Cloud"})`
                  : "Nonaktif (Read-only Mock)"}
              </Badge>
              <Badge tone="neutral">Versi Safety: {policy.safetyPolicyVersion}</Badge>
            </div>
            <p className="text-[#45433b]">{policy.notes}</p>
            <dl className="grid gap-3 pt-2 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-[#5c5a52]">Ruleset Kelayakan</dt>
                <dd className="font-mono text-xs">{policy.suitabilityRulesetVersion}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#5c5a52]">Ruleset Upcycling</dt>
                <dd className="font-mono text-xs">{policy.upcyclingRulesetVersion}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#5c5a52]">Basis Pengetahuan Resep</dt>
                <dd className="font-mono text-xs">{policy.knowledgeBaseVersion}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#5c5a52]">Model Kondisi Visual</dt>
                <dd className="font-mono text-xs">{materialCapabilities.visualConditionClassification.status}</dd>
              </div>
            </dl>
          </section>

          <section className={`space-y-3 text-sm ${SABER_CARD_COMPACT}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">
                {policy.activationEnabled
                  ? `Aturan Keselamatan Aktif Convex (${policy.activeServerPolicyVersion ?? "saber-policy-2026-v1"})`
                  : `Overlay Kebijakan Revisi Demo (${MOCK_REVISED_POLICY_CONFIG.policyVersion})`}
              </h2>
              <Badge tone={policy.activationEnabled ? "success" : "warning"}>
                {policy.activationEnabled ? "Aktif di Backend Convex" : "Provisional Mock Only"}
              </Badge>
            </div>
            {policy.activationEnabled ? (
              <ul className="list-disc space-y-1 pl-5 text-xs text-[#45433b]">
                <li>Masa tayang otomatis aktif via scheduled job &amp; cron: bahan organik 24 jam, bahan kering/tahan lama (kain, kayu, kardus, plastik) 7 hari sejak diterbitkan.</li>
                <li>Pengiriman bahan organik dibatasi khusus satu kota (pickup atau kurir lokal maksimal 15 km); ekspedisi antarkota ditolak otomatis di server.</li>
                <li>Moderasi manusia wajib: pendaftaran akun penjual UMKM baru dan setiap unggahan bahan sisa wajib ditinjau admin sebelum aktif di katalog.</li>
                <li>Skrining foto memakai Gemini Vision AI (fail-closed untuk 6 kategori B3) dengan keputusan akhir tetap di tangan admin.</li>
              </ul>
            ) : (
              <>
                <p className="text-xs text-[#5c5a52]">
                  Mode demo lokal memakai overlay kebijakan revisi terisolasi:
                </p>
                <ul className="list-disc space-y-1 pl-5 text-xs">
                  <li>Masa tayang mock: cepat rusak 24 jam, kering/tahan lama 7 hari sejak upload pertama.</li>
                  <li>Radius pengantaran cepat rusak: usulan ~{MOCK_REVISED_POLICY_CONFIG.perishableMaxRadiusKm} km satu kota ({MOCK_REVISED_POLICY_CONFIG.demoCityPlaceholder} sebagai kota demo).</li>
                  <li>Status model visual lokal: {materialCapabilities.visualConditionClassification.status}.</li>
                </ul>
              </>
            )}
            <h3 className="pt-2 text-xs font-semibold uppercase tracking-wide text-[#5c5a52]">
              6 Daftar Hitam Bahan Terlarang SABER
            </h3>
            <ul className="divide-y divide-[#e5e2d7] text-xs">
              {REVISED_BLACKLIST_ITEMS.map((entry) => (
                <li key={entry.key} className="py-2">
                  <p className="font-medium">{entry.title}</p>
                  <p className="text-[#5c5a52]">{entry.examples}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className={`space-y-3 text-sm ${SABER_CARD_COMPACT}`}>
            <h2 className="text-base font-semibold">Indikator Kebijakan ({materialSafetyPolicy.version})</h2>
            <ul className="divide-y divide-[#e5e2d7]">
              {Object.entries(materialSafetyPolicy.indicators).map(([key, cfg]) => (
                <li key={key} className="flex items-center justify-between gap-2 py-2">
                  <span>{riskIndicatorLabels[key as keyof typeof riskIndicatorLabels]}</span>
                  <Badge tone={cfg.status === "blocked" ? "danger" : "warning"}>{cfg.status}</Badge>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
