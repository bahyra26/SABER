# SABER — Backend & API Reference (Convex + HTTP REST)

Dokumentasi kontrak backend **SABER (Sisa Bermanfaat)** untuk Techcomfest 2027.  
Backend mendukung **5 kategori** (`organik`, `kain`, `kayu`, `kardus`, `plastik`), cakupan **seluruh Indonesia** (dengan aturan pengiriman pintar: organik hanya pickup/kurir lokal satu kota, sedangkan bahan kering & plastik mendukung lokal maupun antarkota), **Hybrid AI** (Gemini Vision + passthrough ONNX lokal + fallback rule engine 25+ resep), **checkout transaksional mode demo**, dan **cron kedaluwarsa otomatis**.

---

## 1. Menjalankan Backend & Seed Data Simulasi

```powershell
# 1. Jalankan Convex lokal (atau deploy ke Convex Cloud)
pnpm dev:backend

# 2. Isi data simulasi idempoten (aman dijalankan berkali-kali)
pnpm exec convex run seed:seedDemoData

# 3. Cek kesehatan backend
pnpm exec convex run health:check
```

### Environment Variables (Convex Dashboard / `.env.local`)
| Variabel | Wajib? | Keterangan |
|---|---|---|
| `NEXT_PUBLIC_CONVEX_URL` | Ya | URL deployment Convex (terisi otomatis oleh `convex dev`). |
| `AI_MODE` | Opsional | `live` (default jika key ada), `cache`, atau `off`. |
| `GEMINI_API_KEY` | Opsional | Kunci API Google AI Studio (disimpan di env Convex, **jangan commit ke Git**). Jika kosong, AI otomatis memakai fallback ONNX/rule engine. |
| `GEMINI_MODEL` | Opsional | Default `gemini-2.5-flash`. |
| `RESEND_API_KEY` | Opsional | API key Resend untuk kirim email verifikasi sungguhan. Jika kosong, otomatis memakai **Mode Demo** (kode OTP & token muncul di respons & log server). |
| `EMAIL_FROM` | Opsional | Default `SABER <no-reply@saber.id>`. |
| `APP_BASE_URL` | Opsional | Base URL web untuk tautan verifikasi (`/verifikasi-email?token=...`). |

---

## 2. Akun Demo Siap Pakai (Hasil `seed:seedDemoData`)

Kata sandi semua akun demo: **`SaberDemo123!`**

| Peran | Email | `demoKey` (untuk quick-login demo) | Lokasi |
|---|---|---|---|
| **Admin** | `admin@saber.id` | `demo-admin` | Semarang, Jawa Tengah |
| **Seller (Organik)** | `seller@saber.id` | `demo-seller-semarang` | Semarang, Jawa Tengah |
| **Seller (Kayu)** | `mebel.jepara@saber.id` | `demo-seller-jepara` | Jepara, Jawa Tengah |
| **Seller (Kain)** | `konveksi.bandung@saber.id` | `demo-seller-bandung` | Bandung, Jawa Barat |
| **Seller (Kardus)** | `percetakan.sby@saber.id` | `demo-seller-surabaya` | Surabaya, Jawa Timur |
| **Seller (Plastik)** | `plastik.jogja@saber.id` | `demo-seller-jogja` | Yogyakarta, DI Yogyakarta |
| **Seller (Batik/Kain)** | `batik.solo@saber.id` | `demo-seller-solo` | Surakarta, Jawa Tengah |
| **Buyer (Semarang)** | `buyer@saber.id` | `demo-buyer-semarang` | Semarang, Jawa Tengah |
| **Buyer (Jakarta)** | `pengrajin.jkt@saber.id` | `demo-buyer-jakarta` | Jakarta Selatan, DKI Jakarta |

---

## 3. Daftar Lengkap Convex Functions (`useQuery` / `useMutation` / `useAction`)

### A. Health & Aturan Platform (`convex/health.ts`)
- `api.health.check` (`query`) — cek status server & versi kebijakan.
- `api.health.getPlatformRules` (`query`) — aturan 5 kategori, masa tayang, pengiriman, 6 daftar bahan terlarang, teks deklarasi wajib, dan keterangan mode demo (untuk halaman `/aturan`).

### B. Autentikasi, Sesi & Verifikasi Email (`convex/auth.ts`, `convex/email.ts`)
- `api.auth.register` (`mutation`) — daftar `buyer` / `seller` (password di-hash `PBKDF2-SHA256`, mengembalikan `sessionToken`, otomatis membuat kode OTP 6 digit + token verifikasi berlaku 15 menit dan menjadwalkan kirim email).
- `api.auth.resendVerification` (`mutation`) — kirim ulang kode OTP & tautan verifikasi (cooldown 60 detik, menonaktifkan kode lama).
- `api.auth.verifyEmailByCode` (`mutation`) — verifikasi email dengan kode OTP 6 digit (maks. 5x salah, perbandingan hash constant-time).
- `api.auth.verifyEmailByToken` (`mutation`) — verifikasi email lewat token tautan (`/verifikasi-email?token=...`).
- `api.auth.getVerificationStatus` (`query`) — cek status `emailVerified`, sisa waktu kode aktif, dan waktu boleh kirim ulang (`canResendAt`).
- `api.auth.login` (`mutation`) — masuk dengan email + password.
- `api.auth.loginDemo` (`mutation`) — masuk cepat dengan `demoKey` (untuk demo/juri).
- `api.auth.logout` (`mutation`) — mencabut sesi aktif.
- `api.auth.me` (`query`) — mengambil data user + `sellerProfile` dari `sessionToken`.
- `api.auth.completeOnboarding` (`mutation`) — melengkapi profil buyer (provinsi, kota, WA, minat) atau seller (nama usaha, jenis usaha, PIC, alamat pickup, jam operasional).
- `api.auth.changePassword` (`mutation`) — ganti kata sandi & cabut sesi lain.
- `api.auth.listDemoAccounts` (`query`) — daftar akun demo yang tersedia.

### C. Profil & File Upload (`convex/profiles.ts`, `convex/files.ts`)
- `api.profiles.getMyProfile` (`query`)
- `api.profiles.updateBuyerProfile` (`mutation`)
- `api.profiles.updateSellerProfile` (`mutation`)
- `api.profiles.getPublicSeller` (`query`) — profil publik UMKM *(tanpa alamat pickup & WhatsApp)*.
- `api.profiles.listPublicSellers` (`query`) — filter `province`, `city`.
- `api.profiles.verifySellerBadge` (`mutation`, admin only).
- `api.files.generateUploadUrl` (`mutation`) — menghasilkan upload URL Convex Storage.
- `api.files.getFileUrl` / `api.files.getFileUrls` (`query`).

### D. Katalog & Manajemen Bahan (`convex/listings.ts`)
- `api.listings.previewRules` (`query`) — pratinjau otomatis masa tayang, metode kirim, dan guardrail keselamatan sebelum unggah.
- `api.listings.saveDraft` (`mutation`) — simpan/edit draf bahan (tidak wajib deklarasi).
- `api.listings.createAndSubmit` (`mutation`) — unggah bahan baru langsung ke antrean `menunggu_verifikasi` *(wajib deklarasi bebas bahan terlarang, minimal 1 foto, dan `generatedAt` khusus organik)*.
- `api.listings.submitDraft` (`mutation`) — kirim draf ke antrean verifikasi.
- `api.listings.updateMine` (`mutation`) — edit bahan milik sendiri & opsi `resubmitForReview` *(tidak memperpanjang `expiresAt`)*.
- `api.listings.withdraw` (`mutation`) — tarik bahan dari katalog (`ditarik`).
- `api.listings.removeDraft` (`mutation`) — hapus draf permanen.
- `api.listings.listMine` (`query`) — daftar bahan milik seller + filter status & search.
- `api.listings.getMine` (`query`) — detail bahan milik seller + riwayat moderasi.
- `api.listings.listPublic` (`query`) — **publik tanpa login**; filter `search`, `category` (5), `province`, `city`, `condition`, `deliveryMethod`, `minPrice`, `maxPrice`, `sort` (`newest | price_asc | price_desc | expiry_asc`), `page`, `limit` + otomatis menyaring `terbit`, `stock > 0`, dan `expiresAt > now`.
- `api.listings.listExpiredPublic` (`query`) — ringkasan publik bahan kedaluwarsa (`purchasable: false`).
- `api.listings.getPublicDetail` (`query`) — detail publik + opsi pengiriman dinamis berdasarkan `buyerCity`/`buyerProvince` + ide upcycling di-cache *(alamat pickup & WA disembunyikan)*.

### E. Checkout & Pesanan Transaksional (`convex/orders.ts`)
- `api.orders.previewCheckout` (`query`) — hitung subtotal, ongkir demo, dan validasi aturan pengiriman per kategori & kota.
- `api.orders.createOrder` (`mutation`) — **pengurangan stok atomik** + idempotency `requestId` + auto-jadwalkan `kedaluwarsa_bayar` dalam 30 menit (mengembalikan stok jika tidak dibayar).
- `api.orders.simulatePay` (`mutation`) — pembayaran **Mode Demo** (`dibuat → dibayar`), membuka alamat pickup & WhatsApp penjual.
- `api.orders.markPreparing` (`mutation`, seller) — `dibayar → disiapkan`.
- `api.orders.markReady` (`mutation`, seller) — `disiapkan → siap` + jadwalkan auto-selesai dalam 48 jam.
- `api.orders.confirmComplete` (`mutation`, buyer) — `siap → selesai`.
- `api.orders.cancelOrder` (`mutation`, buyer/seller/admin) — batalkan pesanan & **kembalikan stok otomatis**.
- `api.orders.listBuyerOrders` / `api.orders.listSellerOrders` / `api.orders.getOrderDetail` (`query`).

### F. Konsol Admin & Audit (`convex/admin.ts`)
- `api.admin.getDashboard` (`query`) — statistik operasional & ringkasan dampak.
- `api.admin.listPendingQueue` (`query`) — antrean verifikasi (prioritas tinggi/berbahaya tampil paling atas).
- `api.admin.getReviewDetail` (`query`) — detail lengkap + hasil AI + evaluasi guardrail live + riwayat log.
- `api.admin.approveMaterial` (`mutation`) — guardrail keras (menolak jika `diblokir` / tanpa deklarasi; wajib alasan jika AI menandai risiko), menghitung `expiresAt` otomatis, menulis `adminLogs`.
- `api.admin.requestRevision` (`mutation`) — ubah ke `perlu_revisi` dengan catatan wajib.
- `api.admin.rejectMaterial` (`mutation`) — tolak dengan alasan wajib + `adminLogs`.
- `api.admin.deactivateMaterial` (`mutation`) — tarik bahan dari tayang.
- `api.admin.listAllMaterials`, `api.admin.listAllOrders`, `api.admin.listUsers`, `api.admin.updateUserStatus`, `api.admin.listAuditLogs`.

### G. Hybrid AI (`convex/ai.ts`)
- `api.ai.analyzeMaterial` (`action`) — klasifikasi 5 kategori & deteksi tanda bahaya via Gemini Vision (`AI_MODE=live`), dengan passthrough `clientOnnxAnalysis` (YOLO26n-cls) dan fallback aman ke rule engine + rate limit 15x/jam.
- `api.ai.generateUpcycling` (`action`) — 3 ide olahan (di-cache di dokumen bahan), dengan fallback otomatis ke rule engine 25+ resep termasuk `kardus`.
- `api.ai.consultUpcycling` (`query`) — konsultasi terstruktur berdasarkan alat, skill, waktu, dan anggaran pembeli.
- `api.ai.estimateBatchEconomics` (`query`) — simulator ekonomi batch deterministik.

### H. Dampak, Favorit, Laporan & Seed (`convex/impact.ts`, `favorites.ts`, `reports.ts`, `seed.ts`)
- `api.impact.getPlatformImpact` (`query`, publik) — total kg tersalurkan (tanpa imputasi unit non-kg), transaksi selesai, seller aktif, estimasi pendapatan UMKM, breakdown per kategori & kota.
- `api.impact.getSellerImpact` (`query`, seller).
- `api.favorites.toggle`, `api.favorites.isFavorited`, `api.favorites.listMine`.
- `api.reports.create`, `api.reports.listAll`, `api.reports.resolve`.
- `api.seed.seedDemoData`, `api.seed.resetDemoData`.

---

## 4. HTTP REST Endpoints (`convex/http.ts`) — Untuk Postman / cURL

Base URL Convex HTTP Actions:
- Lokal: `http://127.0.0.1:3211` (cek output terminal `convex dev`)
- Cloud: `https://<deployment>.convex.site`

Untuk endpoint terproteksi, kirim header:
```http
Authorization: Bearer <sessionToken>
Content-Type: application/json
```

| Method | Path | Akses | Fungsi |
|---|---|---|---|
| `GET` | `/api/health` | Publik | Cek status server |
| `GET` | `/api/rules` | Publik | Aturan platform, 5 kategori, daftar terlarang |
| `GET` | `/api/auth/demo-accounts` | Publik | Daftar akun demo |
| `POST` | `/api/auth/register` | Publik | Daftar akun baru |
| `POST` | `/api/auth/login` | Publik | Login email + password |
| `POST` | `/api/auth/login-demo` | Publik | Login cepat `{ "demoKey": "demo-buyer-semarang" }` |
| `GET` | `/api/auth/me` | Auth | Profil & sesi saat ini |
| `POST` | `/api/auth/logout` | Auth | Keluar |
| `POST` | `/api/auth/onboarding` | Auth | Lengkapi profil buyer/seller |
| `GET` | `/api/auth/verification-status` | Auth | Cek status verifikasi email & cooldown resend |
| `POST` | `/api/auth/resend-verification` | Auth / Publik | Kirim ulang kode OTP & tautan verifikasi email |
| `POST` | `/api/auth/verify-email` | Publik / Auth | Verifikasi email via `{ code, email? }` (OTP 6 digit) atau `{ token }` (link) |
| `GET` | `/api/listings` | Publik | Katalog bahan (`?category=kayu&province=Jawa%20Tengah&search=jati&sort=expiry_asc&page=1&limit=12`) |
| `GET` | `/api/listings/expired` | Publik | Ringkasan bahan kedaluwarsa |
| `GET` | `/api/listings/detail?id=<id>` | Publik | Detail bahan + opsi pengiriman + upcycling |
| `POST` | `/api/listings/preview-rules` | Publik | Pratinjau aturan masa tayang & safety |
| `GET` | `/api/seller/listings` | Seller | Bahan milik seller |
| `POST` | `/api/seller/listings` | Seller | Buat & kirim bahan (`"asDraft": true` untuk simpan draf) |
| `POST` | `/api/files/upload-url` | Auth | Ambil upload URL Convex Storage |
| `POST` | `/api/orders/preview` | Publik | Simulasi ongkir & total checkout |
| `POST` | `/api/orders` | Buyer | Buat pesanan (tahan stok atomik) |
| `POST` | `/api/orders/pay` | Buyer | Bayar Mode Demo (buka alamat & WA penjual) |
| `GET` | `/api/orders/buyer` | Buyer | Daftar pesanan pembeli |
| `GET` | `/api/orders/seller` | Seller | Daftar pesanan masuk penjual |
| `POST` | `/api/orders/status` | Auth | Ubah status `{ orderId, action: "preparing" \| "ready" \| "complete" \| "cancel", reason? }` |
| `GET` | `/api/admin/dashboard` | Admin | Ringkasan dashboard admin |
| `GET` | `/api/admin/queue` | Admin | Antrean verifikasi bahan |
| `POST` | `/api/admin/moderate` | Admin | `{ listingId, decision: "approve" \| "revision" \| "reject" \| "deactivate", reason? }` |
| `GET` | `/api/admin/logs` | Admin | Audit log keputusan |
| `POST` | `/api/ai/analyze` | Auth | Hybrid AI Material Classifier |
| `POST` | `/api/ai/upcycling` | Publik | Generate/ambil cache ide upcycling |
| `GET` | `/api/impact?period=all` | Publik | Dashboard dampak publik (`/dampak`) |
| `GET` | `/api/favorites` | Auth | Daftar favorit |
| `POST` | `/api/favorites/toggle` | Auth | Toggle favorit |
| `POST` | `/api/reports` | Auth | Laporkan bahan/pesanan/user |
| `POST` | `/api/seed` | Publik (Demo) | Jalankan seed data simulasi idempoten |
