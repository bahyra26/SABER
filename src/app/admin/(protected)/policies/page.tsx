"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import { materialCapabilities, materialSafetyPolicy } from "@/lib/ai";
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
        description="Tampilan baca-saja untuk versi aturan guardrail dan status aktivasi kebijakan server (Phase 10)."
      />

      {loading && <LoadingState message="Memuat status kebijakan…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}

      {!loading && !error && policy && (
        <>
          <section className="space-y-3 rounded-xl border border-zinc-300 p-5 text-sm dark:border-zinc-700">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="warning">
                Aktivasi Server: {policy.activationEnabled ? "Aktif" : "Nonaktif (Read-only)"}
              </Badge>
              <Badge tone="neutral">Versi Safety: {policy.safetyPolicyVersion}</Badge>
            </div>
            <p className="text-zinc-700 dark:text-zinc-300">{policy.notes}</p>
            <dl className="grid gap-3 pt-2 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-zinc-600 dark:text-zinc-400">Ruleset Kelayakan</dt>
                <dd className="font-mono text-xs">{policy.suitabilityRulesetVersion}</dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-600 dark:text-zinc-400">Ruleset Upcycling</dt>
                <dd className="font-mono text-xs">{policy.upcyclingRulesetVersion}</dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-600 dark:text-zinc-400">Basis Pengetahuan Resep</dt>
                <dd className="font-mono text-xs">{policy.knowledgeBaseVersion}</dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-600 dark:text-zinc-400">Model Kondisi Visual</dt>
                <dd className="font-mono text-xs">{materialCapabilities.visualConditionClassification.status}</dd>
              </div>
            </dl>
          </section>

          <section className="space-y-3 rounded-xl border border-zinc-300 p-5 text-sm dark:border-zinc-700">
            <h2 className="text-base font-semibold">Indikator Kebijakan ({materialSafetyPolicy.version})</h2>
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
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
