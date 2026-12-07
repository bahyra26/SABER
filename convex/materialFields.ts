import { v } from "convex/values";
import { materialModelCategories, type MaterialModelVersion } from "../src/lib/materials";

const organic = v.literal("organic");
const plastic = v.literal("plastic");
const textile = v.literal("textile");
const wood = v.literal("wood");
const paper = v.literal("paper");
const category = v.union(organic, plastic, textile, wood, paper);
export const sellerCategory = v.union(organic, plastic, textile, wood, paper, v.literal("unknown"));
const modelVersion = v.union(...(Object.keys(materialModelCategories) as MaterialModelVersion[])
  .map((version) => v.literal(version)));
export const listingStatus = v.union(v.literal("pending_review"), v.literal("approved"), v.literal("rejected"));

export const analysis = v.union(
  v.object({
    status: v.union(v.literal("completed"), v.literal("needs_review")),
    modelVersion,
    predictedCategory: category,
    confidence: v.number(),
    scores: v.array(v.object({ category, confidence: v.number() })),
    provider: v.union(v.literal("wasm"), v.literal("webgpu"), v.literal("gemini")),
    inferenceMs: v.number(),
    analyzedAt: v.number(),
  }),
  v.object({
    status: v.literal("error"),
    modelVersion,
    code: v.union(v.literal("invalid_image"), v.literal("model_unavailable"), v.literal("inference_failed")),
    analyzedAt: v.number(),
  }),
);

export const materialFields = {
  title: v.string(),
  description: v.string(),
  category: sellerCategory,
  materialName: v.string(),
  condition: v.string(),
  quantity: v.number(),
  unit: v.string(),
  price: v.number(),
  location: v.string(),
  pickup: v.boolean(),
  localDelivery: v.boolean(),
  analysis: v.optional(analysis),
};
