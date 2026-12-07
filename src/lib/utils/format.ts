import type { ConditionLabel, Process, RiskIndicator, Skill } from "../ai";
import { categoryNames, type SellerCategory } from "../materials";
import type {
  BlacklistKey,
  BlacklistSignalState,
  BuyerType,
  DeliveryMethod,
  ListingStatus,
  MaterialCharacteristics,
  MaterialVM,
  OrderStatus,
  PaymentStatus,
  Role,
} from "../../types/domain";

const idrFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const dateFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});

const dateTimeFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

export function formatIdr(amount: number): string {
  return idrFormatter.format(amount);
}

export function formatDate(ms: number | null | undefined): string {
  if (!ms) return "Tanpa batas waktu";
  return dateFormatter.format(new Date(ms));
}

export function formatDateTime(ms: number | null | undefined): string {
  if (!ms) return "-";
  return `${dateTimeFormatter.format(new Date(ms))} WIB`;
}

export function formatExpiryCountdown(expiresAt: number | null | undefined, nowMs: number): string {
  if (!expiresAt) return "Belum ditetapkan";
  const diff = expiresAt - nowMs;
  if (diff <= 0) return "Sudah kedaluwarsa";
  const totalMinutes = Math.floor(diff / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `Sisa ${days} hari ${hours} jam`;
  if (hours > 0) return `Sisa ${hours} jam ${minutes} menit`;
  return `Sisa ${Math.max(1, minutes)} menit`;
}

export const roleLabels: Record<Role, string> = {
  seller: "Pembeli & Penjual (UMKM)",
  buyer: "Pembeli",
  admin: "Admin / Moderator",
};

export const categoryLabels: Record<SellerCategory, string> = categoryNames;

export const listingStatusLabels: Record<ListingStatus, string> = {
  draft: "Draf",
  pending_review: "Menunggu peninjauan",
  revision_required: "Perlu perbaikan",
  published: "Tayang",
  rejected: "Ditolak",
  inactive: "Nonaktif",
  sold_out: "Stok habis",
  expired: "Kedaluwarsa",
};

export const orderStatusLabels: Record<OrderStatus, string> = {
  pending_payment: "Menunggu pembayaran",
  paid: "Dibayar",
  accepted: "Diterima penjual",
  preparing: "Disiapkan",
  ready: "Siap diambil / dikirim",
  handed_over: "Diserahkan",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  rejected: "Ditolak penjual",
};

export const paymentStatusLabels: Record<PaymentStatus, string> = {
  pending: "Menunggu pembayaran",
  paid: "Terbayar (Simulasi Demo)",
  failed: "Gagal",
  expired: "Kedaluwarsa",
  refund_pending: "Menunggu pengembalian dana",
  refunded: "Dana dikembalikan",
};

export const buyerTypeLabels: Record<BuyerType, string> = {
  individu: "Individu",
  umkm: "UMKM",
  perajin: "Perajin",
  industri: "Industri",
  komunitas: "Komunitas",
};

export const deliveryMethodLabels: Record<DeliveryMethod, string> = {
  pickup: "Ambil di lokasi (Pickup)",
  local_courier: "Kurir lokal satu kota",
  instant_local: "Kurir instan lokal (satu kota)",
  same_day_local: "Kurir same-day lokal (satu kota)",
};

export const materialCharacteristicsLabels: Record<MaterialCharacteristics, string> = {
  perishable: "Cepat rusak / busuk (24 jam simulasi)",
  dry_durable: "Kering / tahan lama (7 hari simulasi)",
  prohibited: "Berisiko / terkontaminasi (dilarang)",
  unknown: "Belum diketahui / perlu review manual",
};

export const blacklistKeyLabels: Record<BlacklistKey, string> = {
  hazardous_chemical_b3: "Bahan kimia berbahaya / B3",
  medical_waste: "Limbah medis",
  severe_decay_or_mold: "Bahan busuk berat atau berjamur",
  unseparated_sharps_or_hazardous_metal: "Benda tajam / logam berbahaya belum dipisah",
  hazardous_packaging: "Bekas kemasan bahan berbahaya",
  illegal_goods: "Dilarang hukum Indonesia",
};

export const blacklistSignalLabels: Record<BlacklistSignalState, string> = {
  absent: "Tidak ditemukan indikasi",
  present: "Terkonfirmasi ada (Blokir)",
  suspected_or_unknown: "Dugaan / belum diketahui (Review)",
};

export const conditionLabelNames: Record<ConditionLabel, string> = {
  visible_stains: "Noda terlihat",
  visible_dirt: "Kotoran terlihat",
  wet_appearance: "Tampak basah",
  suspected_mold: "Dugaan jamur",
  discoloration: "Perubahan warna",
  visible_decay: "Pelapukan / pembusukan",
  physical_damage: "Kerusakan fisik (retak/sobek/remuk)",
};

export const riskIndicatorLabels: Record<RiskIndicator, string> = {
  medical_waste: "Limbah medis",
  sharps: "Benda tajam berbahaya",
  hazardous_chemical_residue: "Residu bahan kimia berbahaya",
  unknown_chemical_container: "Wadah kimia tidak jelas riwayatnya",
  potential_contamination: "Potensi kontaminasi",
  prohibited_material: "Material terlarang",
  other_safety_concern: "Kekhawatiran keselamatan lainnya",
};

export const suitabilityProfileLabels: Record<string, string> = {
  textile_craft: "Kerajinan tekstil",
  textile_recycling: "Daur ulang serat tekstil",
  wood_furniture: "Komponen furnitur kayu (nonstruktural)",
  wood_non_structural_craft: "Kerajinan kayu nonstruktural",
  plastic_shredding: "Pencacahan / feedstock plastik",
  plastic_cold_craft: "Kerajinan plastik proses dingin",
  composting: "Pengomposan",
  organic_non_food: "Penggunaan organik nonpangan",
};

export const skillLabels: Record<Skill, string> = {
  beginner: "Pemula",
  intermediate: "Menengah",
  advanced: "Mahir",
};

export const processLabels: Record<Process, string> = {
  cutting: "Pemotongan",
  sewing: "Penjahitan",
  sanding: "Pengamplasan",
  gluing: "Perekatan",
  sorting: "Penyortiran",
  composting: "Pengomposan",
  vermicomposting: "Vermikompos",
};

export const safetyStatusLabels = {
  no_known_policy_trigger: "Tidak ada pemicu kebijakan tercatat (bukan jaminan aman)",
  needs_review: "Perlu peninjauan / informasi kurang",
  blocked: "Diblokir oleh kebijakan keselamatan",
} as const;

export const suitabilityStatusLabels = {
  suitable_candidate: "Kandidat sesuai tujuan",
  needs_review: "Perlu peninjauan",
  not_recommended_for_intended_use: "Tidak direkomendasikan untuk tujuan ini",
  insufficient_information: "Belum cukup informasi",
  blocked: "Diblokir",
} as const;

export const recommendationModeLabels = {
  ordinary: "Rekomendasi tersedia",
  review_only: "Perlu klarifikasi / peninjauan sebelum proses",
  blocked: "Diblokir (0 rekomendasi biasa)",
} as const;

export function isMaterialExpired(material: Pick<MaterialVM, "expiresAt" | "status">, nowMs: number): boolean {
  if (material.status === "expired") return true;
  return material.expiresAt !== null && material.expiresAt <= nowMs;
}

export function isMaterialEligibleForPublic(material: MaterialVM, nowMs: number): boolean {
  return (
    material.status === "published" &&
    !isMaterialExpired(material, nowMs) &&
    material.quantity > 0 &&
    material.declaredFreeOfProhibitedMaterials &&
    Boolean(material.approvedPolicyVersion) &&
    material.deliveryMethods.length > 0 &&
    material.intelligence.safety.status === "no_known_policy_trigger" &&
    material.policyOverlay.status === "eligible"
  );
}
