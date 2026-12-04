# SISAJADI

Marketplace bahan sisa produksi UMKM (tekstil, kayu, plastik, organik) dengan verifikasi admin, guardrail keselamatan material, rekomendasi upcycling, dan pengiriman pickup atau kurir lokal satu kota.

Stack: **Next.js 16 App Router**, **TypeScript**, **Tailwind CSS v4**, **pnpm**, **Convex**, dan **ONNX Runtime Web** (dev-only).

## Menjalankan Proyek Secara Lokal

```powershell
pnpm install
pnpm dev:backend   # Terminal 1: jalankan Convex lokal
pnpm dev           # Terminal 2: jalankan Next.js di http://127.0.0.1:3000
```

> **Catatan `convex dev` lokal:** Jika muncul pertanyaan `Would you like to link it now?`, jawab **`n` (`No`)** agar tetap memakai deployment lokal `anonymous-SISAJADI` dan tidak menimpa `.env.local` dengan project cloud.

Buka http://127.0.0.1:3000 (diarahkan ke `/login`).

## Alur Aplikasi & Peran

Pada mode pengembangan (`pnpm dev`), kerangka frontend memakai adapter **Mock Demo** lintas peran secara default (dengan tombol pindah ke **Mode Real** dan **Reset Data Demo** di bar atas). Pada mode produksi (`next build` / `next start`), seluruh akun/data demo dan rute model AI otomatis nonaktif (fail-closed).

1. **Public & Auth (`/login`, `/register/buyer`, `/forgot-password`, `/admin/login`)**:
   - Login utama berorientasi penjual (`Masuk Seller`) dengan opsi konteks `Masuk sebagai Buyer`. Peran akun selalu ditentukan oleh data backend/mock, bukan dari form login.
   - Pembeli baru mendaftar di `/register/buyer` lalu melengkapi profil & kota di `/buyer/onboarding`.
   - Admin masuk lewat rute terpisah `/admin/login`.
2. **Seller (`/seller/*`)**:
   - Mengelola dashboard, daftar material (`/seller/materials`), unggah/edit material (`/seller/materials/new`, `/seller/materials/[id]/edit`), serta memproses pesanan masuk (`/seller/orders`: `Terima` -> `Siapkan` -> `Siap Diambil` -> `Konfirmasi Penyerahan`).
   - Form unggah mempertahankan penuh alur Phase 6/10: preview foto, saran AI lokal, koreksi manual ke `unknown`, laporan kondisi & risiko (`MaterialReport`), pratinjau kelayakan (`Periksa Kelayakan`), `Simpan Draft`, dan `Kirim untuk ditinjau`.
3. **Admin (`/admin/(protected)/*`)**:
   - Meninjau antrean verifikasi (`/admin/verification/[id]`), mencatat observasi moderator (`observed` / `not_observed` / `unknown` / `not_observable`), lalu memilih `Minta Perbaikan`, `Tolak`, atau `Setujui & Publikasikan`.
   - Guardrail secara keras menahan persetujuan jika material `blocked` atau masih memiliki bukti kurang / konflik (`needs_review`).
   - Tersedia manajemen listing, pengguna, pesanan, laporan, status kebijakan (read-only), dan audit log.
4. **Buyer (`/buyer/*`)**:
   - Menjelajah listing layak di `/buyer/marketplace` (hanya `published`, lolos guardrail, belum kedaluwarsa, stok > 0), melihat detail lot, menyimpan favorit, dan mengecek ide upcycling di `/buyer/upcycling/[id]`.
   - Checkout dilakukan **satu penjual per transaksi** via `Pickup` atau `Kurir lokal satu kota` (memvalidasi kesamaan kota pembeli & penjual), dengan simulasi pembayaran demo tanpa transfer nyata.

## Fungsi Modul AI & Rule Engine Saat Ini

| Modul | Teknologi / Sifat | Fungsi di Aplikasi |
|---|---|---|
| Klasifikasi Kategori Foto (`src/lib/ai/material-classifier.ts`) | ML `YOLO26n-cls` ONNX WebGPU/WASM di browser (dev-only) | Menyarankan 4 kategori (`organic`, `plastic`, `textile`, `wood`) dari foto. Hanya saran; keputusan kategori tetap di seller/admin. |
| Deteksi Kondisi Visual (`src/lib/ai/material-condition.ts`) | ML nonaktif (`unavailable`) | Model riset Phase 7 belum lulus ambang uji, sehingga digantikan bukti laporan terstruktur seller & reviewer ber-provenance. |
| Guardrail Keselamatan (`src/lib/ai/material-safety.ts`) | Rule engine `sisa-safety-v1` | Menilai 7 indikator risiko (limbah medis, benda tajam, residu kimia, kontaminasi, dll.) dan riwayat kayu/plastik menjadi `blocked`, `needs_review`, atau `no_known_policy_trigger`. |
| Skor Kecocokan Tujuan (`src/lib/ai/material-suitability.ts`) | Rule engine `sisa-suitability-v1` | Menghitung skor `0–100` spesifik per tujuan pakai (bobot 40/25/20/15); mengembalikan `null` (`Belum cukup informasi`) bila bukti wajib kosong. |
| Rekomendasi & Konsultasi Upcycling (`src/lib/ai/upcycling/`) | Rule & knowledge base `sisa-upcycling-v1` (25 resep) | Memfilter/meranking ide berdasarkan alat, skill, waktu, anggaran, dan syarat stok (`ordinary` / `review_only` / `blocked`) serta menjawab topik konsultasi terstruktur. |
| Simulator Ekonomi Batch (`economic-estimator.ts`) | Kalkulasi deterministik | Menghitung rentang biaya, pendapatan, surplus kotor, dan margin dari asumsi input pengguna (`Belum cukup asumsi` bila tidak lengkap). |

## Verifikasi

```powershell
pnpm test          # 63 unit test: Phase 8-10 AI + FE skeleton mock flows
pnpm lint          # ESLint
pnpm typecheck     # next typegen && tsc --noEmit
pnpm build         # Production build (asset model dev-only & /ai-test terkunci 404)
pnpm exec convex run health:check
```

## Dokumentasi Lanjutan

- [Panduan Integrasi & Handoff Frontend–Backend](docs/FRONTEND_BACKEND_HANDOFF.md) — daftar lengkap rute, pemetaan operasi mock vs `convex/`, dan keputusan yang masih menunggu backend/UIUX.
- [Panduan Integrasi AI (Developer)](ai/docs/AI_INTEGRATION_GUIDE.md) — kontrak TypeScript AI, batasan aset model, dan skrip pengujian Playwright/Convex Phase 6 & 10.
- [Laporan Akhir Integrasi Phase 10](ai/docs/PHASE10_FINAL_INTEGRATION_REPORT.md) — benchmark historis model dan batasan validasi.
