# Yandihan Kasir

Yandihan Kasir adalah POS multi-tenant untuk warung dan UMKM Indonesia. Pemilik mengelola toko, produk, stok, kasir, pelanggan, langganan, dan laporan dari dashboard. Kasir mencatat transaksi melalui tautan web bertoken tanpa akun Supabase.

## Fitur utama

- Transaksi CASH dan QRIS/Transfer dengan pengurangan stok atomik.
- Antrean offline PWA, sinkronisasi idempoten, dan bukti transfer.
- Struk publik thermal dengan rincian item, diskon, uang diterima, dan kembalian.
- Struk bisa dicetak dari menu Antrean kasir (58 mm atau 80 mm, label "COPY" untuk cetakan kedua).
- Realtime dashboard, loyalitas pelanggan untuk PRO aktif, serta antrean F&B harian.
- Kategori produk untuk mengelompokkan menu di link kasir dan On the Table, plus pencarian produk.
- Warna dasar toko bisa dipilih sendiri dan dipakai di dashboard, link kasir, dan On the Table.
- Bahan baku, resep multi-bahan, kartu stok, dan stok opname.
- Add-on On the Table: QR meja, pesan & bayar lewat Xendit, Kitchen Display System, dan biaya layanan Rp1.000 per pesanan. Masa aktif 30 hari per pembelian.
- Laporan dasar untuk FREE dan laporan produk/kasir/metode/tren untuk PRO.
- PRO Rp99.000 untuk 30 hari atau Rp990.000 untuk 1 tahun melalui Xendit. Add-on On the Table Rp49.000/bulan dan Inventory Gudang Rp69.000/bulan, masing-masing berlaku 30 hari per pembelian. Bundling PRO + kedua add-on Rp179.000/bulan. Tidak ada recurring otomatis.
- FREE tetap mendapat transaksi tanpa batas dan satu slot kasir.

## Arsitektur singkat

- Next.js 16 App Router + React 19 untuk UI, Server Actions, dan Route Handlers.
- Supabase Auth, PostgreSQL, RLS, Realtime, dan Storage.
- `submit_transaction()` menjadi sumber kebenaran harga, stok, diskon, status, dan idempotensi.
- Kasir web memakai token di path `/c/<token>` dan login kasir; dashboard pemilik memakai sesi Supabase.
- Xendit menangani invoice langganan, pembayaran meja, callback, dan pencairan ke rekening toko.
- Laporan diagregasi di PostgreSQL agar tidak terpotong batas baris PostgREST.

## Prasyarat

- Node.js 22 dan npm.
- Project Supabase.
- Akun Xendit bila fitur langganan atau pembayaran On the Table digunakan.

## Setup lokal

```bash
npm ci
copy .env.example .env.local
npm run dev
```

Pada macOS/Linux gunakan `cp .env.example .env.local`. Buka `http://localhost:3000`.

Validasi sebelum deploy:

```bash
npm run lint
npm run test:run
npm run build
```

## Environment

| Variabel | Klasifikasi | Kegunaan |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Publik | URL project Supabase. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publik | Anon key browser; keamanan data tetap bergantung pada RLS. |
| `SUPABASE_SERVICE_ROLE_KEY` | Rahasia/server | Jalur kasir, webhook, upload, dan RPC server; melewati RLS. |
| `XENDIT_SECRET_KEY` | Rahasia/server | Basic auth API invoice dan disbursement Xendit. Awalan `xnd_development_` = test, `xnd_production_` = live. |
| `XENDIT_CALLBACK_TOKEN` | Rahasia/server | Token callback dari Dashboard Xendit. Dipakai untuk memverifikasi header `x-callback-token`. |
| `XENDIT_IS_PRODUCTION` | Server | `true` memakai tampilan invoice produksi; nilai lain untuk pengujian. |
| `PAYOUT_FEE_PERCENT` | Server | Potongan platform bawaan (persen) untuk pencairan toko. Bisa ditimpa per toko. |
| `PLATFORM_ADMIN_USER_IDS` | Rahasia/server | Daftar id pengguna Supabase yang boleh membuka halaman pencairan platform, dipisah koma. |
| `NEXT_PUBLIC_SITE_URL` | Publik | Origin canonical dan basis tautan struk, mis. `https://kasir.example.com`. |
| `NEXT_PUBLIC_APP_URL` | Publik | Cadangan lama untuk origin; tidak dipakai bila `NEXT_PUBLIC_SITE_URL` terisi. |

Jangan commit `.env.local`. Jangan pernah memakai service-role key, Xendit secret key, atau callback token dengan prefix `NEXT_PUBLIC_`.

## Database Supabase

Jalankan migrasi secara manual melalui **Supabase SQL Editor** dalam urutan berikut:

1. `supabase/migrations/0001_baseline_schema.sql`
2. `supabase/migrations/0002_rls_policies.sql`
3. `supabase/migrations/0003_transaction_rpc.sql`
4. `supabase/migrations/0004_subscription_orders.sql`
5. `supabase/migrations/0005_rate_limits.sql`
6. `supabase/migrations/0006_report_rpcs.sql`
7. `supabase/migrations/0007_product_types_and_fnb_queue.sql`
8. `supabase/migrations/0008_reconcile_transaction_rpc.sql`
9. `supabase/migrations/0009_queue_done_and_optional_subproducts.sql`
10. `supabase/migrations/0010_product_image_url.sql`
11. `supabase/migrations/0011_subscription_orders_delete_policy.sql`
12. `supabase/migrations/0012_cashier_accounts_single_link.sql`
13. `supabase/migrations/0013_transaction_rpc_cashier_id.sql`
14. `supabase/migrations/0014_xendit_invoice_id.sql`
15. `supabase/migrations/0015_promos.sql`
16. `supabase/migrations/0016_on_the_table_and_kds.sql`
17. `supabase/migrations/0017_store_tables.sql`
18. `supabase/migrations/0018_on_table_orders.sql`
19. `supabase/migrations/0019_xendit_sub_accounts.sql`
20. `supabase/migrations/0020_store_logo_and_gmaps_review.sql`
21. `supabase/migrations/0021_drop_xendit_sub_accounts.sql`
22. `supabase/migrations/0022_store_payouts.sql`
23. `supabase/migrations/0023_product_categories_theme_printer.sql`
24. `supabase/migrations/0024_audit_logs.sql`
25. `supabase/migrations/0025_inventory_fnb.sql`
26. `supabase/migrations/0026_inventory_fnb_rpc.sql`
27. `supabase/migrations/0027_inventory_fnb_fix.sql`
28. `supabase/migrations/0028_on_table_addon_expiry.sql`
29. `supabase/migrations/0029_sqa_fixes_p1.sql`
30. `supabase/migrations/0030_receipts_private_promo_columns.sql`

`add_loyalty_customers.sql` adalah migrasi lama; perubahan loyalitasnya sudah dicakup secara idempoten oleh baseline dan kebijakan/RPC saat ini. Untuk project baru, jalankan seluruh migrasi bernomor dari `0001` sampai `0030` berurutan. Database yang sudah berjalan sebagian cukup melanjutkan dari nomor terakhir yang berhasil; jangan mengedit migrasi historis. Untuk database yang sudah lama berjalan, jalankan ulang `0006_report_rpcs.sql`, `0015_promos.sql`, dan `0027_inventory_fnb_fix.sql` (definisi fungsinya diganti ke versi final), lalu `0029_sqa_fixes_p1.sql`, terakhir `0030_receipts_private_promo_columns.sql` — sebelum deploy kode yang membutuhkannya.

Migrasi `0006` menambah RPC laporan. Seluruh fungsi memakai rentang setengah-terbuka `[from, to)`, grup tanggal WIB, pemeriksaan pemilik toko melalui `auth.uid()`, dan execute grant hanya untuk `authenticated`.

Migrasi `0007` menambah jenis katalog dan antrean F&B. Migrasi forward-only `0008` merekonsiliasi fungsi transaksi untuk database yang sudah memakai `0007`, memperkuat validasi relasi item, dan memastikan nomor antrean hanya dialokasikan saat mode antrean aktif. Jalankan `0006`, `0007`, lalu `0008` sesuai urutan sebelum merilis kode ini. Produk lama otomatis menjadi **produk utama**. Sejak migrasi `0023` semua produk adalah produk utama yang bisa langsung dijual dan klasifikasi sub-produk dihapus dari UI dashboard: kolom `is_sub_product` dipertahankan (selalu `false` dari UI) hanya untuk kompatibilitas validasi RPC lama. Jalur tambahan/subs pada On the Table hanya berlaku untuk produk yang ditandai sub langsung di database, bukan dari dashboard.

Saat Mode antrean F&B aktif, transaksi mendapat nomor urut per toko yang reset setiap pergantian tanggal WIB. Link kasir menyediakan menu **Antrean** dengan tab **Belum selesai** dan **Selesai**. Transaksi offline belum memiliki nomor sampai sinkronisasi server berhasil; aplikasi tidak membuat nomor lokal agar tidak bentrok.

Migrasi `0020_store_logo_and_gmaps_review.sql` menambah tiga kolom pada tabel `stores`: `logo_url`, `gmaps_review_url`, dan `gmaps_review_note`. Jalankan migrasi ini lewat SQL Editor. Sampai migrasi dijalankan, struk, halaman pesan meja, dan layar kasir tetap jalan normal (query-nya punya jalur cadangan) tetapi logo dan pop up rating belum muncul.

Migrasi `0023_product_categories_theme_printer.sql` menambah kolom `products.category`, `stores.theme_color`, `stores.receipt_printer`, dan `transactions.receipt_print_count`, plus fungsi `bump_receipt_print_count()`. Jalankan lewat SQL Editor. Tanpa migrasi ini, halaman yang dipakai kasir dan pelanggan tetap jalan (query-nya punya jalur cadangan), tetapi kategori menu, warna toko, dan cetak struk dari menu Antrean belum aktif.

Migrasi `0024_audit_logs.sql` menambah tabel audit. Migrasi `0025`–`0027` menambah bahan baku, resep, kartu stok, dan stok opname. Halaman **Bahan Baku** menampilkan peringatan sampai ketiga migrasi itu dijalankan; tanpa tabelnya, fitur inventori tidak bisa dipakai, tetapi transaksi kasir yang sudah berjalan tidak terpengaruh.

Migrasi `0028_on_table_addon_expiry.sql` menambah `stores.on_table_until`. Add-on On the Table berlaku 30 hari per pembelian dan perpanjangan menambah 30 hari dari sisa masa aktif. Toko lama yang sudah `on_table_enabled = true` tanpa tanggal tetap aktif tanpa batas (grandfathered). Sebelum migrasi dijalankan, add-on tetap bisa aktif seperti sebelumnya, tetapi masa aktif belum bisa ditegakkan.

Migrasi `0029_sqa_fixes_p1.sql` menambah RPC settlement On the Table (`finalize_table_order_settlement`), saldo payout belum terbayar (`get_store_unpaid_balance`), eligibility promo, dan penguat kepemilikan pada `restore_transaction_stock`. Migrasi `0030_receipts_private_promo_columns.sql` menjalankan terakhir: kolom `transactions.receipt_path`/`promo_id`/`promo_discount`, backfill path bukti lama, bucket `receipts` menjadi privat, dan definisi final `submit_transaction` (salinan 0027 yang diperbarui) yang mencatat kolom-kolom itu. Jalankan `0030` hanya setelah `0027` versi promo dan `0029` terpasang, dan sebelum deploy kode batch ini.

- **Logo usaha** diisi di Dashboard → Pengaturan → Logo Usaha (unggah file atau tempel URL). Logo yang sama muncul di struk digital, di kepala layar kasir, dan di halaman pesan meja. File dikompres di browser lalu diunggah ke bucket publik `store-assets`; URL publiknya yang disimpan di database. Data URL lama tetap bisa ditampilkan.
- **Rating Google Maps** diisi di Dashboard → Pengaturan → Rating Google Maps: link rating (harus tautan Google Maps) dan catatan opsional untuk pelanggan, misalnya hadiah setelah memberi rating. Kalau linknya kosong, pop up rating tidak pernah muncul. Kalau linknya terisi, pelanggan yang pesan lewat On the Table dan sudah membayar melihat pop up rating di halaman ringkasan, dan tautannya tetap bisa dibuka dari kartu ringkasan bila pop up ditutup.
- **Kategori produk** diisi di Dashboard → Gudang Produk. Kategori bebas (Makanan, Minuman, Snack, ...) dan mengelompokkan menu di link kasir maupun di halaman pesan meja. Produk tanpa kategori tetap tampil, dikelompokkan di bawah "Umum". Produk juga bisa dikelompokkan per kategori; kolom `is_sub_product` adalah sisa skema lama yang selalu ditulis `false` oleh UI (jalur tambahan/subs di On the Table hanya menyala bila produk ditandai sub langsung di database).
- **Warna toko** diisi di Dashboard → Pengaturan → Warna Toko. Nilai ini dipakai di dashboard, link kasir, dan halaman pesan meja. Daftar warnanya ada di `lib/storeTheme.js`.
- **Lebar kertas struk** diisi di Dashboard → Pengaturan → Cetak Struk (58 mm atau 80 mm). Struk memakai ukuran `@page` sesuai pilihan itu, jadi printer 58 mm tidak lagi perlu dikecilkan 50% di dialog cetak browser -- yang membuat tulisannya buram.
- **Cetak struk dari menu Antrean**: kasir menekan "Cetak struk" pada tiket (baik pesanan On the Table maupun transaksi langsung). Server yang menentukan label "COPY": pesanan On the Table belum pernah dicetak jadi cetakan pertama masih struk asli, sedangkan transaksi langsung sudah memberi struk asli ke pembeli begitu transaksinya berhasil sehingga cetakannya selalu "COPY".
- **Halaman bayar** (`/pay/<id pesanan>`) menampilkan logo dan nama usaha dari Dashboard → Pengaturan sebelum mengarahkan pelanggan ke invoice Xendit. Halaman Xendit sendiri menampilkan nama akun platform, bukan nama toko.

## Storage

### Aset toko (foto produk dan logo)

Buat bucket Supabase Storage bernama `store-assets` dan set **public**. Foto produk dan logo disimpan di path `<store_id>/products/...` atau `<store_id>/logos/...`. Upload dilakukan lewat `/api/uploads/store-asset` menggunakan service-role setelah kepemilikan toko diverifikasi; browser tidak pernah menerima service-role key. File dibatasi JPG/PNG/WEBP/GIF maksimal 2 MB dan dikompres di browser terlebih dahulu. URL publik yang disimpan di kolom `products.image_url` dan `stores.logo_url`.

### Bukti pembayaran

Buat bucket Supabase Storage bernama `receipts` dan set **private** (jangan centang "Public bucket"). Migrasi `0030` juga menjalankan `update storage.buckets set public = false where id = 'receipts'` bila bucket sudah ada. Yang disimpan di database hanya path objek `<store_id>/<uuid>.<ext>` (`transactions.receipt_path`; kolom legacy `receipt_url` diisi path yang sama). Tampilan dashboard pemilik dan halaman struk menandatangani path itu di server dengan signed URL berumur pendek lewat `lib/receipts.js` — URL publik tidak dibuat lagi.

Upload dan penghapusan dilakukan hanya di server menggunakan service-role. Jangan buat policy upload anonim. Batasi tipe/ukuran bucket bila tersedia; aplikasi sendiri membatasi bukti web maksimal 6 MB. Gunakan nama path per toko dan atur lifecycle/retensi sesuai kebijakan usaha karena bukti dapat memuat data sensitif.

## Xendit

- Test: gunakan secret key berawalan `xnd_development_` dan `XENDIT_IS_PRODUCTION=false`.
- Produksi: gunakan secret key berawalan `xnd_production_` dan `XENDIT_IS_PRODUCTION=true`.
- Atur callback invoice ke `https://<domain>/api/payment/xendit/callback`.
- Atur callback disbursement ke `https://<domain>/api/payment/xendit/disbursement-callback`.
- Isi `XENDIT_CALLBACK_TOKEN` dengan callback token yang sama seperti di Dashboard Xendit. Tanpa token yang cocok, kedua endpoint menolak request.
- `/api/payment/verify` adalah jalur cadangan: status dan nominal dibaca langsung dari Xendit, bukan dari body browser.
- Upgrade PRO menambah 30/365 hari dari tanggal yang lebih akhir antara sekarang dan akhir langganan aktif. Pembayaran tidak dibuat recurring otomatis.
- Add-on On the Table membuat invoice terpisah, mengaktifkan fitur setelah invoice lunas, dan memberi masa aktif 30 hari. Membeli lagi sebelum habis menambah 30 hari dari sisa masa aktif.

Uji mode test terlebih dahulu: success, pending, expire/cancel, verifikasi manual, replay callback, dan callback dengan token salah. Jangan mengubah tier langsung dari payload callback; aplikasi mengambil order dari `subscription_orders`, memeriksa nominal, lalu memakai RPC yang idempoten.

## Pencairan toko

Pendapatan On the Table masuk ke saldo akun Xendit platform. Pemilik mengisi rekening di Dashboard → On the Table, lalu pengelola platform mencairkan lewat `/dashboard/pencairan`. Halaman itu hanya bisa dibuka oleh pengguna yang id Supabase-nya terdaftar di `PLATFORM_ADMIN_USER_IDS`. Kalau variabel itu kosong, tidak ada yang bisa membuka halaman pencairan.

Setiap pencairan memakai `external_id` unik sebagai kunci idempotensi dan menyalin data rekening ke `store_payouts`, sehingga riwayat lama tetap benar walau rekening toko berubah. Status `submitted` berarti sudah dikirim ke Xendit; `paid` dan `failed` diperbarui oleh callback disbursement.

## PWA dan offline

Service worker hanya menyimpan aset statis same-origin (`/_next/static`, manifest, ikon), dengan batas umur dan jumlah entri. API, auth, dashboard, struk, resource lintas origin, dan URL kasir bertoken tidak disimpan permanen.

Halaman `/c/<token>` memakai network-first dan fallback offline deterministik. Metadata kasir tersimpan lokal setelah perangkat pernah online. Antrean transaksi maksimal 25 entri per token; blob bukti disimpan di Cache API khusus `yandihan-receipts` lalu dihapus setelah sinkronisasi berhasil.

## Alias route dapur (legacy, dipertahankan)

Route kanonis dapur adalah `/dashboard/kitchen` (pemilik) dan `/c/<token>/kitchen` (kasir). Alias lama berikut masih dipertahankan sebagai redirect/route kompatibilitas — jangan dipakai untuk tautan baru, dan jangan hapus tanpa memeriksa bookmark/cetakan QR lama:

- `/kds` dan `/kitchen` → redirect ke `/dashboard/kitchen`.
- `/dashboard/dapur` → redirect ke `/dashboard/kitchen`.
- `/c/<token>/kds` → halaman KDS kasir yang sama seperti `/c/<token>/kitchen` (duplikasi yang diketahui; belum di-refactor karena config segmen Next harus tetap eksplisit per file).
- `GET /api/dapur/orders` adalah alias yang sudah diamankan (sesi pemilik + RLS) untuk data dapur; layar kasir memakai `GET /api/kitchen/orders` dengan header `x-cashier-token`.

## Deploy

1. Set seluruh environment pada platform hosting; gunakan nilai sandbox untuk staging.
2. Jalankan migrasi bernomor sebelum merilis kode yang memanggil RPC baru.
3. Jalankan `npm ci`, lint, test, dan build. Workflow `.github/workflows/ci.yml` melakukan langkah tersebut pada push/PR.
4. Deploy ke runtime Node yang mendukung Next.js 16 (CI memakai Node 22).
5. Konfigurasikan SMTP Supabase Auth, allowed redirect URL, Site URL, serta callback invoice dan disbursement Xendit.
6. Pastikan HTTPS aktif; token kasir berada pada path URL dan tidak boleh dikirim melalui referer/log pihak ketiga.

## Checklist smoke dan keamanan

Gunakan dua akun pemilik dengan dua toko berbeda:

- Pastikan akun A tidak bisa membaca/mengubah toko, produk, transaksi, pelanggan, kasir, order, atau laporan akun B.
- Buat kasir web; pada FREE pastikan slot tetap satu, pada PRO boleh lebih dari satu.
- Rotasi token kasir dan pastikan tautan lama tidak berlaku; uji login kasir.
- Buat transaksi multi-item CASH dan QRIS/TF, cek stok, subtotal, diskon loyalitas, total, uang/kembalian, struk, dan bukti.
- Uji bahan baku/resep: produk RECIPE mengurangi bahan baku, stok opname tercatat, dan resep multi-bahan tetap benar.
- Aktifkan mode F&B, kirim transaksi bersamaan, pastikan nomor antrean unik per hari WIB, lalu uji tab Belum selesai/Selesai dan login kasir.
- Retry transaksi dengan `client_tx_id` sama dan pastikan tidak tercatat dua kali.
- Uji data laporan di atas 1.000 transaksi, batas 00:00 WIB, filter pembayaran, FREE, PRO aktif, dan PRO kedaluwarsa.
- Offline-kan perangkat kasir, antrekan transaksi + bukti, kembali online, lalu periksa sinkronisasi dan Cache Storage tidak menyimpan URL token/API/struk.
- Uji Xendit mode test: invoice langganan, invoice meja, verifikasi manual, replay callback, callback bertoken salah, dan callback disbursement.
- Pastikan `on_table_enabled` tidak bisa dinyalakan lewat PATCH `/api/settings/store`; hanya invoice add-on yang lunas yang boleh mengaktifkannya.
- Uji masa aktif add-on: tanggal yang sudah lewat menutup halaman meja, pembelian baru mengisi 30 hari, dan perpanjangan menambah dari sisa masa aktif.
- Verifikasi signup, login, reset password, dan SMTP menggunakan domain deployment.

## Troubleshooting

- **“Fungsi transaksi belum terpasang”**: jalankan migrasi `0008` (setelah `0007`), lalu reload schema cache Supabase bila perlu.
- **“Migrasi laporan belum terpasang”**: jalankan migrasi `0006`, lalu reload schema cache Supabase bila perlu.
- **“Migrasi katalog/antrean belum terpasang”**: jalankan migrasi `0007` lalu `0008` setelah `0006`, lalu reload schema cache Supabase bila perlu.
- **Invoice Xendit tidak muncul**: cocokkan `XENDIT_SECRET_KEY` dengan mode test/live dan periksa log `invoice_failed`/`gateway_error`.
- **Callback Xendit 401**: `XENDIT_CALLBACK_TOKEN` tidak sama dengan callback token di Dashboard Xendit.
- **Callback disbursement 500**: update `store_payouts` gagal; Xendit akan mencoba lagi, periksa log server.
- **Halaman pencairan kosong/tertutup**: pastikan id pengguna ada di `PLATFORM_ADMIN_USER_IDS`.
- **Upload bukti gagal**: pastikan bucket `receipts` ada, public, dan service-role key benar.
- **Kasir offline tidak punya data**: perangkat harus berhasil membuka link kasir secara online setidaknya sekali.
- **Perubahan env publik tidak terlihat**: build dan deploy ulang; variabel `NEXT_PUBLIC_*` dibundel saat build.

Tidak ada secret produksi yang dibutuhkan untuk compile. Nilai placeholder publik dapat dipakai di CI, tetapi fitur eksternal hanya dapat diuji dengan kredensial sandbox yang valid.
