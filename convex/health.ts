import { query } from "./_generated/server";
import {
  CATEGORY_RULES,
  MANDATORY_SELLER_DECLARATION,
  PROHIBITED_MATERIALS,
  SABER_POLICY_VERSION,
} from "./lib/rules";

export const check = query({
  args: {},
  handler: () => ({
    status: "ok",
    project: "saber",
    legacyProject: "sisajadi",
    policyVersion: SABER_POLICY_VERSION,
    timestamp: Date.now(),
  }),
});

export const getPlatformRules = query({
  args: {},
  handler: () => ({
    policyVersion: SABER_POLICY_VERSION,
    scope: "Seluruh Indonesia (Organik lokal satu kota; Kering & Plastik mendukung lokal dan antarkota)",
    paymentMode: "demo",
    paymentNotice:
      "Pembayaran dan pengiriman pada versi ini menggunakan Mode Demo / Simulasi — tidak ada transfer uang sungguhan.",
    mandatorySellerDeclaration: MANDATORY_SELLER_DECLARATION,
    categories: Object.values(CATEGORY_RULES),
    prohibitedMaterials: PROHIBITED_MATERIALS,
  }),
});
