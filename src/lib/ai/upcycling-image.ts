import type { MaterialCategory } from "../materials";
import { cleanAnalyzeText } from "./upcycling-analyze";

export const DEFAULT_UPCYCLING_IMAGE_API_URL =
  "https://image-api.rayyanahmad260108.workers.dev";

const CATEGORY_MATERIAL_PHRASES: Record<MaterialCategory, string> = {
  wood: "reclaimed wood offcuts",
  textile: "upcycled fabric scraps",
  plastic: "clean recycled plastic",
  paper: "recycled cardboard and kraft paper",
  organic: "natural organic craft byproducts",
};

const STUDIO_FRAMING_SUFFIX =
  "Indonesian artisan upcycled product photography, warm natural daylight, clean cream minimalist tabletop, sharp focus, photorealistic, no text, no watermark";

const MAX_PROMPT_CHARS = 420;

export function resolveUpcyclingImageApiUrl(): string {
  const configured = process.env.UPCYCLING_IMAGE_API_URL?.trim();
  if (!configured || /\s/.test(configured)) {
    return DEFAULT_UPCYCLING_IMAGE_API_URL;
  }
  try {
    const parsed = new URL(configured);
    if (parsed.protocol !== "https:") {
      return DEFAULT_UPCYCLING_IMAGE_API_URL;
    }
    return configured.replace(/\/+$/, "");
  } catch {
    return DEFAULT_UPCYCLING_IMAGE_API_URL;
  }
}

export function buildUpcyclingImagePrompt(input: {
  title?: string;
  description?: string;
  materialName?: string;
  category?: MaterialCategory;
  imagePrompt?: string;
}): string {
  const explicitPrompt = cleanAnalyzeText(input.imagePrompt ?? "", 200);
  const title = cleanAnalyzeText(input.title ?? "", 80);
  const description = cleanAnalyzeText(input.description ?? "", 120);
  const materialName = cleanAnalyzeText(input.materialName ?? "", 70);
  const categoryPhrase = input.category ? CATEGORY_MATERIAL_PHRASES[input.category] : "";

  let subject = "";
  if (explicitPrompt) {
    subject = explicitPrompt;
  } else {
    const parts: string[] = [];
    if (title) {
      parts.push(`Handmade upcycled craft product: ${title}`);
    }
    if (materialName && categoryPhrase) {
      parts.push(`made from ${materialName} (${categoryPhrase})`);
    } else if (materialName) {
      parts.push(`made from ${materialName}`);
    } else if (categoryPhrase) {
      parts.push(`made from ${categoryPhrase}`);
    }
    if (description) {
      parts.push(description);
    }
    subject = parts.join(", ") || "Handmade Indonesian upcycled craft product";
  }

  const maxSubjectChars = Math.max(40, MAX_PROMPT_CHARS - STUDIO_FRAMING_SUFFIX.length - 2);
  const trimmedSubject = subject.slice(0, maxSubjectChars).replace(/[,\s.;:-]+$/, "");
  return `${trimmedSubject}, ${STUDIO_FRAMING_SUFFIX}`.slice(0, MAX_PROMPT_CHARS);
}
