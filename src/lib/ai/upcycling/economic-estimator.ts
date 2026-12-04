import { invalid, textValue } from "../material-safety";
import type { EstimateInput, Range, RecipeEconomics } from "./types";

export const costFields = [
  "materialPriceIdr", "additionalMaterialsIdr", "processingIdr", "packagingIdr", "laborIdr",
] as const;
const revenueFields = ["saleableYield", "sellingPriceIdrPerUnit"] as const;

export function estimateEconomics(
  inputs: RecipeEconomics & { materialPriceIdr?: EstimateInput },
  yieldUnit: "pcs" | "kg",
) {
  if (!inputs || typeof inputs !== "object" || Array.isArray(inputs)) invalid("asumsi ekonomi");
  if (yieldUnit !== "pcs" && yieldUnit !== "kg") invalid("satuan hasil produksi");
  const fields = [...costFields, ...revenueFields] as const;
  const assumptions = fields.map((field) => {
    const input = inputs[field];
    if (input === undefined) return { field, source: "unknown" } as const;
    if (!input || !["user", "sourced", "provisional"].includes(input.source) || !textValue(input.basis) ||
        (input.source === "sourced" && !textValue(input.reference)) ||
        !Number.isFinite(input.min) || !Number.isFinite(input.max) || input.min < 0 || input.max < input.min ||
        (field === "saleableYield" && yieldUnit === "pcs" &&
          (!Number.isSafeInteger(input.min) || !Number.isSafeInteger(input.max)))) invalid(field);
    return { field, min: input.min, max: input.max, source: input.source, basis: input.basis,
      ...(input.source === "sourced" && { reference: input.reference }) };
  });
  const missing = assumptions.flatMap((assumption) => assumption.source === "unknown" ? [assumption.field] : []);
  const cost = costFields.reduce<Range | null>((total, field) => {
    const input = inputs[field];
    return total && input ? { min: total.min + input.min, max: total.max + input.max } : null;
  }, { min: 0, max: 0 });
  const { saleableYield, sellingPriceIdrPerUnit } = inputs;
  const revenue = saleableYield && sellingPriceIdrPerUnit ?
    { min: saleableYield.min * sellingPriceIdrPerUnit.min, max: saleableYield.max * sellingPriceIdrPerUnit.max } : null;
  const grossSurplus = cost && revenue ? { min: revenue.min - cost.max, max: revenue.max - cost.min } : null;
  const marginPercent = cost && revenue && revenue.min > 0 ?
    { min: 100 * (1 - cost.max / revenue.min), max: 100 * (1 - cost.min / revenue.max) } : null;

  for (const range of [cost, revenue, grossSurplus, marginPercent]) {
    if (range && (!Number.isFinite(range.min) || !Number.isFinite(range.max))) invalid("hasil asumsi ekonomi");
  }
  return {
    currency: "IDR" as const, status: missing.length ? "incomplete" as const : "complete" as const,
    yieldUnit, assumptions, missing, cost, revenue, grossSurplus, marginPercent,
    limitations: "Skenario untuk satu batch berdasarkan asumsi. Harga transaksi, penjualan, dan laba belum terjamin.",
  };
}

export type EconomicEstimate = ReturnType<typeof estimateEconomics>;
