import { conditionLabels, materialFromReports, riskIndicators,
  type EstimateInput, type MaterialReport, type UpcyclingInput } from "../../lib/ai";
import type { SellerCategory } from "../../lib/materials";

export const demos = {
  paper: { name: "Paper and cardboard leftovers", use: "paper_reuse", recipe: null, tools: [] },
  textile: { name: "Fabric offcuts", use: "textile_craft", recipe: "fabric-ties", tools: ["gunting kain"] },
  wood: { name: "Wood offcuts", use: "wood_furniture", recipe: "wood-mosaic", tools: ["amplas"] },
  plastic: { name: "Crushed PET", use: "plastic_shredding", recipe: "recycle-pet", tools: [] },
  organic: { name: "Vegetable leftovers", use: "composting", recipe: "produce-compost", tools: ["komposter aerobik"] },
} as const;
export type DemoScenario = keyof typeof demos;
export type DemoRisk = "none" | "medical_waste" | "hazardous_chemical_residue" | "potential_contamination" | "unknown" | "conflicting";

export function demoInput(options: {
  scenario: DemoScenario;
  category: SellerCategory;
  damage: "observed" | "not_observed" | "unknown";
  risk: DemoRisk;
  missingStorage: boolean;
  missingOrigin: boolean;
  showEconomics: boolean;
}): UpcyclingInput {
  const { scenario, category, damage, risk, missingStorage, missingOrigin, showEconomics } = options;
  const { recipe, tools, name } = demos[scenario];
  const provenance = { source: "seller", reportId: "synthetic-demo", reportedAt: "2026-12-04T09:00:00+07:00" } as const;
  const reviewer = { source: "human_review", reviewId: "synthetic-demo", reviewerId: "synthetic-reviewer",
    reviewedAt: "2026-12-04T09:15:00+07:00" } as const;
  const report: MaterialReport = {
    origin: missingOrigin ? null : "Synthetic workshop origin", moisture: scenario === "organic" ? "damp" : "dry",
    storageDays: missingStorage ? null : 2, storageConditions: "protected",
    observations: { ...Object.fromEntries(conditionLabels.map((label) => [label, "not_observed"])),
      physical_damage: damage },
    risks: { ...Object.fromEntries(riskIndicators.map((key) => [key, false])),
      ...(risk === "unknown" && { potential_contamination: null }),
      ...(risk !== "none" && risk !== "unknown" && risk !== "conflicting" && { [risk]: true }),
    },
    ...(scenario === "wood" && { chemicalTreatment: false }),
    ...(scenario === "plastic" && { materialSubtype: "PET", previousPlasticUse: "ordinary" }),
    ...(scenario === "organic" && { materialSubtype: "produce_scraps" }),
  };
  const amount = (min: number, max = min): EstimateInput => ({
    min, max, source: "provisional", basis: "Synthetic demo assumption for one batch",
  });
  return {
    material: materialFromReports({ materialCategory: category, materialName: name, materialProvenance: provenance }, [
      { report, provenance },
      ...(risk === "conflicting" ? [{ report: { risks: { potential_contamination: true } }, provenance: reviewer }] : []),
    ]),
    quantity: { value: 2, unit: scenario === "wood" ? "pcs" : "kg" },
    buyer: { tools, skill: "intermediate" },
    ...(recipe && { recipeEvidence: { [recipe]: [{ state: "known", value: true, provenance }] } }),
    ...(showEconomics && recipe && { materialPriceIdr: amount(10_000), economics: { [recipe]: {
      additionalMaterialsIdr: amount(2_000), processingIdr: amount(3_000, 4_000), packagingIdr: amount(0),
      laborIdr: amount(5_000), saleableYield: amount(1, 2), sellingPriceIdrPerUnit: amount(15_000, 25_000),
    } } }),
  };
}
