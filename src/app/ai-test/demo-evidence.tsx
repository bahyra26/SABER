"use client";

import { useState } from "react";
import { createAiAnalysis, type MaterialAnalysis } from "@/lib/ai";
import { categoryNames, type SellerCategory } from "@/lib/materials";
import { demoInput, demos, type DemoRisk, type DemoScenario } from "./demo-input";

const field = "block w-full rounded border border-zinc-500 bg-background p-2 text-foreground";
const riskLabels: Record<DemoRisk, string> = {
  none: "None reported", unknown: "Unknown contamination history", conflicting: "Conflicting seller and reviewer reports",
  medical_waste: "Declared medical waste", hazardous_chemical_residue: "Declared hazardous residue",
  potential_contamination: "Reported potential contamination",
};
const idr = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });

export function DemoEvidence({ classification }: { classification?: MaterialAnalysis }) {
  const [scenario, setScenario] = useState<DemoScenario>("textile");
  const [category, setCategory] = useState<SellerCategory>("unknown");
  const [damage, setDamage] = useState<Parameters<typeof demoInput>[0]["damage"]>("not_observed");
  const [risk, setRisk] = useState<DemoRisk>("none");
  const [missingStorage, setMissingStorage] = useState(false);
  const [missingOrigin, setMissingOrigin] = useState(false);
  const [showEconomics, setShowEconomics] = useState(false);
  const [showPayload, setShowPayload] = useState(false);
  const input = demoInput({ scenario, category, damage, risk, missingStorage, missingOrigin, showEconomics });
  const payload = createAiAnalysis({ analysisId: "synthetic-local-demo", materialInput: input,
    classification, intendedUse: demos[scenario].use });
  const assessed = payload.legacy;
  const recommendations = payload.upcycling;

  return (
    <section aria-labelledby="evidence-title" className="mt-8 space-y-4 border-t border-zinc-500 pt-6 text-sm">
      <h2 id="evidence-title" className="text-xl font-semibold">Manual evidence and recommendations</h2>
      <p>These controls use a synthetic lot, seller report, and reviewer report. Changing them does not change the photo prediction or save a listing.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Demo lot
          <select className={field} value={scenario} onChange={(event) => {
            const value = event.target.value as DemoScenario;
            setScenario(value);
            setCategory("unknown");
            setDamage(value === "wood" || value === "plastic" ? "observed" : "not_observed");
          }}>
            {Object.entries(demos).map(([key, { name }]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </label>
        <label>Confirmed category
          <select className={field} value={category} onChange={(event) => setCategory(event.target.value as SellerCategory)}>
            {Object.entries(categoryNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </label>
        <label>Physical damage (seller)
          <select className={field} value={damage} onChange={(event) => setDamage(event.target.value as typeof damage)}>
            <option value="not_observed">Not observed</option><option value="observed">Observed</option><option value="unknown">Unknown</option>
          </select>
        </label>
        <label>Risk evidence
          <select className={field} value={risk} onChange={(event) => setRisk(event.target.value as DemoRisk)}>
            {Object.entries(riskLabels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        <label><input type="checkbox" checked={missingStorage} onChange={(event) => setMissingStorage(event.target.checked)} /> Storage duration unknown</label>
        <label><input type="checkbox" checked={missingOrigin} onChange={(event) => setMissingOrigin(event.target.checked)} /> Origin unknown</label>
        <label><input type="checkbox" checked={showEconomics} onChange={(event) => setShowEconomics(event.target.checked)} /> Use synthetic batch costs and yield</label>
      </div>
      <dl aria-live="polite" className="space-y-1">
        <div><dt className="inline font-medium">Photo category decision </dt>
          <dd className="inline">{assessed.sellerCorrected === null ? "Awaiting comparison" :
            assessed.sellerCorrected ? "Corrected, original retained above" : "Matches photo suggestion"}</dd></div>
        <div><dt className="inline font-medium">Condition model </dt><dd className="inline">{assessed.conditionModelStatus}</dd></div>
        <div><dt className="inline font-medium">Safety </dt><dd className="inline">{assessed.safety.status}</dd></div>
        <div><dt className="inline font-medium">Suitability for {demos[scenario].use} </dt>
          <dd className="inline">{assessed.suitability?.status} · {assessed.suitability?.score ?? "No score"}</dd></div>
        <div><dt className="inline font-medium">Recommendation mode </dt><dd className="inline">{recommendations.recommendationMode}</dd></div>
      </dl>
      {recommendations.nextAction && <p>{recommendations.nextAction}</p>}
      {payload.coverage.suitability === "unavailable" && <p>Suitability and upcycling coverage unavailable for this category.</p>}
      <details onToggle={(event) => setShowPayload(event.currentTarget.open)}>
        <summary className="cursor-pointer font-medium">Complete AI result payload</summary>
        {showPayload && <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all p-2" data-testid="ai-result-payload">{JSON.stringify(payload, null, 2)}</pre>}
      </details>
      {[...recommendations.safetyConcerns, ...recommendations.requiredInformation].length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium">Safety reasons and missing evidence</summary>
          <ul className="list-disc pl-5">
            {[...recommendations.safetyConcerns, ...recommendations.requiredInformation].map(({ field, message }, index) =>
              <li key={`${field}-${index}`}>{message}</li>)}
          </ul>
        </details>
      )}
      {recommendations.recommendations.map((option) => (
        <details key={option.id}>
          <summary className="cursor-pointer font-medium">{option.productName} · {option.eligibility}</summary>
          <p>{option.description}</p>
          {option.processingOverview.length > 0 && (
            <ol className="list-decimal pl-5">{option.processingOverview.map((step) => <li key={step}>{step}</li>)}</ol>
          )}
          <p>Batch cost {option.economics.cost ? `${idr.format(option.economics.cost.min)} to ${idr.format(option.economics.cost.max)}` : "unavailable"}</p>
          {option.economics.grossSurplus && <p>Synthetic gross surplus {idr.format(option.economics.grossSurplus.min)} to {idr.format(option.economics.grossSurplus.max)}</p>}
          {option.requiredInformation.map(({ field, message }) => <p key={field}>{message}</p>)}
        </details>
      ))}
    </section>
  );
}
