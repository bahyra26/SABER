import type { MaterialCategory } from "../../materials";
import type { ConditionLabel } from "../material-condition";
import type { Evidence } from "../material-safety";
import type { MaterialSuitabilityInput, UpcyclingAssessmentInput } from "../material-suitability";

export const skills = ["beginner", "intermediate", "advanced"] as const;
export type Skill = (typeof skills)[number];
export const processes = ["cutting", "sewing", "sanding", "gluing", "sorting", "composting", "vermicomposting"] as const;
export type Process = (typeof processes)[number];
export type Range = { min: number; max: number };
export type EstimateInput = Range & (
  | { source: "user" | "provisional"; basis: string }
  | { source: "sourced"; basis: string; reference: string }
);

export type RecipeEconomics = {
  additionalMaterialsIdr?: EstimateInput;
  processingIdr?: EstimateInput;
  packagingIdr?: EstimateInput;
  laborIdr?: EstimateInput;
  saleableYield?: EstimateInput;
  sellingPriceIdrPerUnit?: EstimateInput;
};

export type UpcyclingInput = {
  material: Omit<MaterialSuitabilityInput, "intendedUse">;
  quantity: UpcyclingAssessmentInput["availableQuantity"];
  materialPriceIdr?: EstimateInput;
  buyer?: {
    intendedUse?: string;
    goalRecipeId?: string;
    tools?: readonly string[];
    skill?: Skill;
    availableMinutes?: number;
    budgetIdr?: number;
    excludedProcesses?: readonly Process[];
  };
  recipeEvidence?: Readonly<Record<string, readonly Evidence<boolean>[]>>;
  economics?: Readonly<Record<string, RecipeEconomics>>;
  maxResults?: number;
};

export type Recipe = {
  id: string;
  productName: string;
  description: string;
  category: MaterialCategory;
  subtypes: readonly string[] | null;
  intendedUse: string;
  minimum: { value: number; unit: "kg" | "pcs" };
  stockRequirement: string;
  disqualifyingConditions: readonly ConditionLabel[];
  tools: readonly string[];
  processes: readonly Process[];
  additionalMaterials: readonly string[];
  difficulty: Skill;
  activeMinutes: Range | null;
  steps: readonly string[];
  constraints: readonly string[];
  safety: readonly string[];
  yieldUnit: "pcs" | "kg";
  provenance: { basis: string; references: readonly string[] };
  verification: "provisional";
  version: string;
};
