import type { SellerCategory } from "../materials";

function escapeSvgXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function makeSvgPlaceholder(label: string, bg: string, fg: string): string {
  const safeLabel = escapeSvgXml(label);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="${bg}"/><rect x="24" y="24" width="592" height="352" rx="16" fill="none" stroke="${fg}" stroke-width="2" stroke-dasharray="8 8"/><text x="320" y="195" text-anchor="middle" font-family="sans-serif" font-size="24" font-weight="600" fill="${fg}">${safeLabel}</text><text x="320" y="230" text-anchor="middle" font-family="sans-serif" font-size="14" fill="${fg}">Foto Ilustrasi Kategori SABER</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const categoryPlaceholderImages: Record<SellerCategory, string> = {
  textile: "/images/home/cat-textile.jpg",
  wood: "/images/home/cat-wood.jpg",
  plastic: "/images/home/cat-plastic.jpg",
  paper: "/images/home/cat-paper.jpg",
  organic: "/images/home/cat-organic.jpg",
  unknown: makeSvgPlaceholder("Material Manual / Lainnya", "#fbf7e8", "#807d4a"),
};
