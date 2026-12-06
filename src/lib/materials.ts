export const materialCategories = ["textile", "wood", "plastic", "paper", "organic"] as const;
export type MaterialCategory = (typeof materialCategories)[number];
export type SellerCategory = MaterialCategory | "unknown";

export const categoryNames: Record<SellerCategory, string> = {
  textile: "Kain & Tekstil",
  wood: "Kayu & Mebel",
  plastic: "Plastik",
  paper: "Kardus & Kertas",
  organic: "Organik",
  unknown: "Lainnya / belum diketahui",
};

export const materialModelVersion = "material-classifier-five-v2";
export const materialModelCategories = {
  "material-classifier-phase210-v1": ["organic", "plastic", "textile", "wood"],
  "material-classifier-five-v1": ["organic", "paper", "plastic", "textile", "wood"],
  "material-classifier-five-v2": ["organic", "paper", "plastic", "textile", "wood"],
} as const;
export type MaterialModelVersion = keyof typeof materialModelCategories;
export const experimentalConfidenceThreshold = 0.7;
export const maxMaterialPhotoBytes = 5 * 1024 * 1024;
export const materialPhotoTypes = ["image/jpeg", "image/png", "image/webp"] as const;
