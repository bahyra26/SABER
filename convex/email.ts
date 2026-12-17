import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { escapeHtml, isDemoOtpPreviewEnabled } from "./lib/security";

export const sendVerificationEmail = internalAction({
  args: {
    to: v.string(),
    name: v.string(),
    code: v.string(),
    token: v.string(),
    expiresInMinutes: v.number(),
  },
  handler: async (_ctx, args): Promise<{ delivered: boolean; provider: "resend" | "demo_log" }> => {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM || "SABER <no-reply@saber.web.id>";
    const appBaseUrl = (process.env.APP_BASE_URL || "https://saber.web.id").replace(/\/$/, "");
    const verifyLink = `${appBaseUrl}/verifikasi-email?token=${encodeURIComponent(args.token)}`;

    if (!apiKey) {
      if (isDemoOtpPreviewEnabled()) {
        console.info(
          `[SABER Email Verification - MODE DEMO] To: ${args.to} | OTP: ${args.code} | Link: ${verifyLink}`,
        );
      } else {
        console.warn(
          "[SABER Email Verification] RESEND_API_KEY belum dikonfigurasi; email verifikasi tidak dikirim.",
        );
      }
      return { delivered: false, provider: "demo_log" };
    }

    const safeName = escapeHtml(args.name);
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #24231d;">
        <h2 style="color: #807d4a;">Verifikasi Email Akun SABER</h2>
        <p>Halo ${safeName},</p>
        <p>Gunakan kode OTP berikut untuk memverifikasi alamat email akun SABER Anda:</p>
        <div style="font-size: 32px; font-weight: bold; letter-spacing: 6px; padding: 16px 24px; background: #fbf7e8; border-radius: 12px; display: inline-block; color: #24231d;">
          ${args.code}
        </div>
        <p style="margin-top: 16px;">Atau klik tautan berikut:</p>
        <p><a href="${verifyLink}" style="color: #807d4a; font-weight: bold;">Verifikasi Email Sekarang</a></p>
        <p style="font-size: 12px; color: #89877f;">Kode dan tautan ini berlaku selama ${args.expiresInMinutes} menit. Abaikan email ini jika Anda tidak mendaftar di SABER.</p>
      </div>
    `;

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [args.to],
          subject: `[SABER] Kode Verifikasi Email: ${args.code}`,
          html,
        }),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        console.error(`[SABER Email] Resend gagal (${response.status}): ${text}`);
        return { delivered: false, provider: "resend" };
      }
      return { delivered: true, provider: "resend" };
    } catch (error) {
      console.error("[SABER Email] Gagal menghubungi Resend:", error);
      return { delivered: false, provider: "resend" };
    }
  },
});

export const sendPasswordResetEmail = internalAction({
  args: {
    to: v.string(),
    name: v.string(),
    code: v.string(),
    token: v.string(),
    expiresInMinutes: v.number(),
  },
  handler: async (_ctx, args): Promise<{ delivered: boolean; provider: "resend" | "demo_log" }> => {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.EMAIL_FROM || "SABER <no-reply@saber.web.id>";
    const appBaseUrl = (process.env.APP_BASE_URL || "https://saber.web.id").replace(/\/$/, "");
    const resetLink = `${appBaseUrl}/reset-password?token=${encodeURIComponent(args.token)}`;

    if (!apiKey) {
      if (isDemoOtpPreviewEnabled()) {
        console.info(
          `[SABER Password Reset - MODE DEMO] To: ${args.to} | OTP: ${args.code} | Link: ${resetLink}`,
        );
      } else {
        console.warn(
          "[SABER Password Reset] RESEND_API_KEY belum dikonfigurasi; email reset tidak dikirim.",
        );
      }
      return { delivered: false, provider: "demo_log" };
    }

    const safeName = escapeHtml(args.name);
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #24231d;">
        <h2 style="color: #807d4a;">Atur Ulang Kata Sandi Akun SABER</h2>
        <p>Halo ${safeName},</p>
        <p>Kami menerima permintaan pengaturan ulang kata sandi untuk akun SABER Anda. Gunakan kode OTP berikut:</p>
        <div style="font-size: 32px; font-weight: bold; letter-spacing: 6px; padding: 16px 24px; background: #fbf7e8; border-radius: 12px; display: inline-block; color: #24231d;">
          ${args.code}
        </div>
        <p style="margin-top: 16px;">Atau klik tautan berikut untuk langsung membuat kata sandi baru:</p>
        <p><a href="${resetLink}" style="color: #807d4a; font-weight: bold;">Atur Ulang Kata Sandi</a></p>
        <p style="font-size: 12px; color: #89877f;">Kode dan tautan ini berlaku selama ${args.expiresInMinutes} menit. Abaikan email ini jika Anda tidak meminta pengaturan ulang kata sandi.</p>
      </div>
    `;

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [args.to],
          subject: `[SABER] Kode Reset Kata Sandi: ${args.code}`,
          html,
        }),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        console.error(`[SABER Email] Resend reset gagal (${response.status}): ${text}`);
        return { delivered: false, provider: "resend" };
      }
      return { delivered: true, provider: "resend" };
    } catch (error) {
      console.error("[SABER Email] Gagal menghubungi Resend untuk reset:", error);
      return { delivered: false, provider: "resend" };
    }
  },
});
