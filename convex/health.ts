import { v } from "convex/values";
import { query } from "./_generated/server";
import {
  CATEGORY_RULES,
  MANDATORY_SELLER_DECLARATION,
  PROHIBITED_MATERIALS,
  SABER_POLICY_VERSION,
} from "./lib/rules";
import {
  isDemoAuthEnabled,
  isDemoOtpPreviewEnabled,
  isDemoPaymentEnabled,
  isDemoSeedEnabled,
  requireRole,
} from "./lib/security";

export const check = query({
  args: {},
  handler: () => ({
    status: "ok",
    project: "saber",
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
      "Pembayaran pada versi ini menggunakan Mode Demo Pembayaran tanpa transfer uang sungguhan.",
    mandatorySellerDeclaration: MANDATORY_SELLER_DECLARATION,
    categories: Object.values(CATEGORY_RULES),
    prohibitedMaterials: PROHIBITED_MATERIALS,
  }),
});

export const checkEnvReadiness = query({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    await requireRole(ctx, args.sessionToken, ["admin"]);

    const resendApiKeyConfigured = Boolean(process.env.RESEND_API_KEY?.trim());
    const emailFromConfigured = Boolean(process.env.EMAIL_FROM?.trim());
    const appBaseUrl = process.env.APP_BASE_URL?.trim() ?? "";
    const appBaseUrlHttps = appBaseUrl.startsWith("https://");
    const geminiApiKeyConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const aiMode = process.env.AI_MODE?.trim() ?? "unset";

    const demoFlags = {
      allowDemoAuth: isDemoAuthEnabled(),
      allowDemoOtpPreview: isDemoOtpPreviewEnabled(),
      allowDemoSeed: isDemoSeedEnabled(),
      enableDemoPayment: isDemoPaymentEnabled(),
    };

    const warnings: string[] = [];
    if (!resendApiKeyConfigured) warnings.push("RESEND_API_KEY belum terpasang di Convex.");
    if (!emailFromConfigured) warnings.push("EMAIL_FROM belum terpasang di Convex.");
    if (!appBaseUrlHttps) warnings.push("APP_BASE_URL belum memakai tautan https produksi.");
    if (!geminiApiKeyConfigured) warnings.push("GEMINI_API_KEY belum terpasang di Convex.");
    if (demoFlags.allowDemoAuth) warnings.push("ALLOW_DEMO_AUTH masih aktif.");
    if (demoFlags.allowDemoOtpPreview) warnings.push("ALLOW_DEMO_OTP_PREVIEW masih aktif.");
    if (demoFlags.allowDemoSeed) warnings.push("ALLOW_DEMO_SEED masih aktif.");

    return {
      ok: true,
      productionReady:
        resendApiKeyConfigured &&
        emailFromConfigured &&
        appBaseUrlHttps &&
        !demoFlags.allowDemoAuth &&
        !demoFlags.allowDemoOtpPreview &&
        !demoFlags.allowDemoSeed,
      env: {
        resendApiKeyConfigured,
        emailFromConfigured,
        appBaseUrlHttps,
        geminiApiKeyConfigured,
        aiMode,
        demoFlags,
      },
      warnings,
    };
  },
});
