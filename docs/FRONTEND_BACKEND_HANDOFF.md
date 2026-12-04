# SisaJadi — Frontend–Backend Handoff & Integration Matrix

Dokumen ini merangkum struktur kerangka frontend (FE skeleton), pemisahan mode **Mock Demo** vs **Real Convex**, pemetaan operasi ke `convex/` saat ini, serta daftar kontrak backend dan UI/UX yang masih perlu disepakati atau dilengkapi.

## 1. Perintah Menjalankan Proyek

```powershell
pnpm install
pnpm dev:backend   # Terminal 1: menjalankan Convex lokal & mengisi NEXT_PUBLIC_CONVEX_URL (jawab 'n' jika diminta link akun cloud)
pnpm dev           # Terminal 2: menjalankan Next.js di http://127.0.0.1:3000
```

> **Catatan `convex dev` lokal:** Deployment lokal memakai `anonymous:anonymous-SISAJADI`. Pilih `n` (`No`) bila CLI menanyakan tautan ke akun Convex Cloud agar konfigurasi pengujian lokal di `.env.local` tetap utuh hingga tim backend menyiapkan project cloud resmi.

Perintah verifikasi:

```powershell
pnpm test          # Unit test AI (Phase 8-10) + FE skeleton mock flows
pnpm lint          # ESLint
pnpm typecheck     # next typegen && tsc --noEmit
pnpm build         # Production build (asset model dev-only & /ai-test tetap terkunci 404)
```

## 2. Pemisahan Mode Mock vs Real

- **Pengembangan (`NODE_ENV === "development"`)**:
  - `AppProvider` (`src/providers/app-provider.tsx`) mengaktifkan mode **Mock Demo** secara default dengan bilah kontrol `DEMO / MOCK DATA`, tombol ganti ke `Mode Real`, dan `Reset Data Demo`.
  - Seluruh fixture dan state sementara berada di `src/mocks/fixtures.ts` & `src/mocks/store.ts` (in-memory + `sessionStorage` per tab; **tidak** menyimpan password ke `UserVM` atau `sessionStorage`).
  - Kontrak AI deterministik dan classifier browser tetap menggunakan modul nyata (`@/lib/ai` dan `@/lib/ai/browser`).
- **Produksi (`NODE_ENV !== "development"`)**:
  - Tombol fixture demo, banner demo, `MockAdapter`, `/ai-test`, dan rute aset model (`/models/material-classifier-phase210-v1/...`) tidak aktif.
  - Tidak ada fallback diam-diam dari kegagalan backend nyata ke data mock; operasi yang belum tersedia mengembalikan `ServiceError` (`UNAVAILABLE` atau `UNAUTHENTICATED`).

## 3. Daftar Rute Terimplementasi

### Public & Auth
- `/` — redirect ke `/login`
- `/login` — login Seller/Buyer, toggle konteks UI, show/hide password, tautan `/register/buyer`, `/forgot-password`, `/admin/login`, serta fixture quick-login dev-only
- `/register/buyer` — pendaftaran buyer baru lalu menuju `/buyer/onboarding`
- `/forgot-password` — placeholder reset password (simulasi demo / pesan belum tersedia di real mode)
- `/admin/login` — halaman login admin terpisah (di luar layout terproteksi admin)

### Seller (`/seller/*`)
- `/seller/dashboard` — ringkasan listing aktif, pending, revisi/ditolak, pesanan, mendekati kedaluwarsa, pendapatan simulasi
- `/seller/materials` — daftar material penjual, pencarian, filter status, urutkan, Detail, Edit, Hapus Draft, Nonaktifkan, Ajukan Ulang
- `/seller/materials/new` — **mempertahankan 100% alur Phase 6/10** (foto, AI browser ONNX dev-only, konfirmasi/koreksi kategori ke `unknown`, fallback manual) + form terstruktur `MaterialReport`, risiko, tujuan penggunaan, `Periksa Kelayakan` Phase 8, `Simpan Draft`, dan `Ajukan Verifikasi`
- `/seller/materials/[id]` — detail lengkap material, kategori AI vs final, penilaian guardrail/kecocokan, catatan admin
- `/seller/materials/[id]/edit` — edit listing (mengunci kategori jika moderator sudah mencatat observasi; peninjauan ulang bila listing sudah tayang)
- `/seller/orders` & `/seller/orders/[id]` — daftar & detail pesanan masuk dengan status pembayaran dari server dan transisi `Terima`, `Tolak`, `Siapkan`, `Siap Diambil`, `Konfirmasi Penyerahan`
- `/seller/profile`, `/seller/transactions`, `/seller/notifications`, `/seller/settings` (P1)

### Buyer (`/buyer/*`)
- `/buyer/onboarding` — lengkapi profil pembeli (prefill nama/HP, upload/hapus foto, jenis pembeli, kota, alamat, minat material)
- `/buyer/marketplace` — filter kategori, kota, kondisi, harga maks, stok min, metode kirim, urutkan, Reset Filter, Load More, Favorit
- `/buyer/marketplace/[id]` — galeri, detail lot, provenance bukti, profil penjual ringkas, qty +/-, Tambah Keranjang, Beli Sekarang, AI Upcycling, Favorit, Bagikan, Laporkan (menonaktifkan pembelian jika expired/sold_out)
- `/buyer/upcycling/[id]` — preferensi upcycling, rekomendasi Phase 9 (`ordinary`, `review_only`, `blocked`), konsultasi terstruktur (`consultUpcycling`), dan simulator ekonomi batch (`estimateEconomics` dengan disclaimer simulasi)
- `/buyer/cart` — keranjang dikelompokkan per penjual, validasi minimum/stok, checkout satu penjual
- `/buyer/checkout` — ubah alamat, pilih pickup vs kurir lokal satu kota, metode pembayaran simulasi demo (tanpa QRIS palsu), buat pesanan idempoten, simulasi pembayaran demo, cek status
- `/buyer/orders` & `/buyer/orders/[id]` — riwayat & tracking status pesanan, simulasi pembayaran, `Konfirmasi Diterima`, `Batalkan Pesanan`, `Laporkan Masalah`
- `/buyer/profile`, `/buyer/favorites`, `/buyer/notifications`, `/buyer/settings` (P0/P1)

### Admin (`/admin/(protected)/*`)
- `/admin/dashboard` — ringkasan pengguna, antrean, listing tayang/ditolak, laporan
- `/admin/verification` & `/admin/verification/[id]` — antrean & detail review dengan form observasi `human_review` (`observed` / `not_observed` / `unknown` / `not_observable`), `Simpan Observasi`, `Minta Perbaikan`, `Tolak`, `Setujui & Publikasikan` (memblokir listing `blocked` dan `needs_review`), dan riwayat audit
- `/admin/materials` — kelola seluruh listing dan penonaktifan dengan alasan wajib
- `/admin/users` & `/admin/users/[id]` — daftar pengguna dan suspend/reactivate dengan alasan
- `/admin/orders` — pemantauan pesanan
- `/admin/reports` — antrean dan resolusi laporan pengguna
- `/admin/policies` — tampilan baca-saja versi ruleset & status aktivasi kebijakan server
- `/admin/audit-logs` — riwayat tindakan (read-only)
- `/admin/settings` — placeholder P2 + logout

## 4. Pemetaan Operasi Kontrak vs Convex Saat Ini

| Domain | Operasi Usulan FE (`src/lib/api/contracts.ts`) | Status di `convex/` Saat Ini | Catatan untuk Tim BE |
|---|---|---|---|
| Auth & Profile | `auth.signIn`, `auth.signUpBuyer`, `auth.signOut`, `auth.requestPasswordReset`, `users.me`, `profiles.*` | **Belum ada** (hanya `materials:viewer` yang membaca `ctx.auth.getUserIdentity()`) | Pilih dan sambungkan penyedia auth Convex (role wajib dari server, bukan form/localStorage). |
| Seller Dashboard & Transaksi | `seller.getDashboard`, `transactions.listSeller` | **Belum ada** | Agregasi listing/pesanan milik seller + entri transaksi. |
| Materials (Seller & Public) | `materials.createAndSubmit` | **Ada:** `api.materials.submit` | Sudah menyimpan foto (`_storage`), `analysis`, `sellerReport`, `requestId` idempoten, `pending_review`. |
| Materials (Seller list/detail/edit/draft) | `materials.listMine`, `getMine`, `update`, `saveDraft`, `removeDraft`, `deactivate`, `submitForReview` | **Sebagian:** `listMine`, `getMine`, `updateCategory` | Perlu ekstensi field `minimumOrder`, `city`, `availableHours`, `expiresAt`, status `draft`/`revision_required`/`inactive`, serta edit/re-review listing. |
| Marketplace Public | `materials.listPublished`, `getPublished` | **Ada:** `api.materials.listPublic` | `listPublic` bergantung pada `SISAJADI_ACTIVE_SAFETY_POLICY`; perlu filter cursor/kota/harga/stok/expiry. |
| AI Upcycling & Consultation | `ai.getRecommendations`, `ai.consult`, `ai.estimateBatchEconomics` | **Sebagian:** `api.materials.recommendForListing` | `recommendForListing` sudah tersedia untuk listing publik; tambahkan query/endpoint `consult` berbasis bukti server bila diperlukan. |
| Admin Verification & Moderation | `admin.listPendingMaterials`, `saveReviewEvidence`, `approveMaterial`, `rejectMaterial`, `requestRevision` | **Sebagian:** `listPending`, `recordReview`, `moderate` | `recordReview` saat ini hanya mengizinkan satu laporan moderator; tambahkan `revision_required`, alasan penolakan/revisi, dan daftar semua listing/nonaktif. |
| Admin Management & Audit | `admin.getDashboard`, `listUsers`, `updateUserStatus`, `listOrders`, `listReports`, `resolveReport`, `getPolicies`, `listAuditLogs` | **Belum ada** | Membutuhkan tabel `users`, `orders`, `reports`, `auditLogs` dan pengecekan otorisasi moderator server. |
| Cart, Checkout, Orders, Payments | `cart.*`, `checkout.*`, `orders.*`, `payments.*`, `favorites.*`, `notifications.*`, `reports.create` | **Belum ada** | Backend wajib memvalidasi stok, harga, masa aktif, kesamaan kota untuk kurir lokal, dan menerima webhook pembayaran nyata. |

## 5. Arsitektur Modul AI & Rule Engine Aktif

- **ML Aktif (Browser ONNX, dev-only):** `analyzeMaterial` (`YOLO26n-cls` via WebGPU/WASM) hanya memberikan saran kategori (`organic`, `plastic`, `textile`, `wood`). Seller dan admin tetap menentukan kategori final (termasuk `unknown` untuk OOD).
- **ML Kondisi Visual (Nonaktif):** Status `unavailable` (`src/lib/ai/material-condition.ts`); bukti kondisi diambil dari laporan terstruktur seller dan observasi moderator (`MaterialReport`) dengan provenance masing-masing.
- **Rule & Knowledge Engine Deterministik (`src/lib/ai`):**
  - `material-safety.ts` (`sisa-safety-v1`): guardrail `blocked` / `needs_review` / `no_known_policy_trigger`.
  - `material-suitability.ts` (`sisa-suitability-v1`): skor kecocokan per tujuan pakai (`null` jika bukti kurang).
  - `upcycling/`: 25 resep (`sisa-upcycling-v1`), konsultasi terstruktur (`consultUpcycling` — bukan chatbot generatif), dan simulator ekonomi batch (`estimateEconomics`).

## 6. Catatan Handoff UI/UX & Keputusan Tertunda

- Seluruh halaman menggunakan komponen fungsional netral Tailwind CSS tanpa desain branding final agar tim UI/UX dapat mengganti token warna, tipografi, dan komponen visual di tahap Figma tanpa mengubah kontrak `AppApi` (`src/lib/api/contracts.ts`) maupun `src/types/domain.ts`.
- Keputusan yang masih menunggu konfirmasi BE/Produk: penyedia autentikasi & pendaftaran seller publik, kebijakan pembatalan/refund pesanan, ongkos kurir lokal satu kota, penyedia payment gateway, serta aktivasi `SISAJADI_ACTIVE_SAFETY_POLICY` dan hak distribusi aset model ONNX.
