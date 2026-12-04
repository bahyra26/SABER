export const materialCategories = ["organic", "plastic", "textile", "wood"] as const;
export type MaterialCategory = (typeof materialCategories)[number];
export type SellerCategory = MaterialCategory | "unknown";

export const categoryNames: Record<SellerCategory, string> = {
  organic: "Organik",
  plastic: "Plastik",
  textile: "Tekstil",
  wood: "Kayu",
  unknown: "Lainnya / belum diketahui",
};

export const materialModelVersion = "material-classifier-phase210-v1";
export const experimentalConfidenceThreshold = 0.7;
export const maxMaterialPhotoBytes = 5 * 1024 * 1024;
export const materialPhotoTypes = ["image/jpeg", "image/png", "image/webp"] as const;
