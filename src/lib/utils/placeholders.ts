import type { SellerCategory } from "../materials";

function makeSvgPlaceholder(label: string, bg: string, fg: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="${bg}"/><rect x="24" y="24" width="592" height="352" rx="16" fill="none" stroke="${fg}" stroke-width="2" stroke-dasharray="8 8"/><text x="320" y="195" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="600" fill="${fg}">${label}</text><text x="320" y="230" text-anchor="middle" font-family="sans-serif" font-size="14" fill="${fg}">Foto Simulasi Lokal SABER</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const categoryPlaceholderImages: Record<SellerCategory, string> = {
  textile: makeSvgPlaceholder("Tekstil Sisa Produksi", "#f4f4f5", "#27272a"),
  wood: makeSvgPlaceholder("Kayu Sisa Produksi", "#f5f5f4", "#44403c"),
  plastic: makeSvgPlaceholder("Plastik Sisa Produksi", "#f1f5f9", "#334155"),
  paper: makeSvgPlaceholder("Kardus & Kertas", "#f5f5f4", "#44403c"),
  organic: makeSvgPlaceholder("Bahan Organik Sisa", "#f4f4f5", "#3f3f46"),
  unknown: makeSvgPlaceholder("Material Manual / Lainnya", "#e4e4e7", "#18181b"),
};
