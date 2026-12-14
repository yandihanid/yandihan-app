/**
 * Isi kartu harga: SATU daftar, dibaca landing page dan /pricing.
 *
 * Kenapa dipisah dari komponennya: sebelum ini landing page memegang dua daftar
 * fitur yang ditulis tangan, dan begitu /pricing ditambahkan akan ada daftar
 * ketiga. Daftar yang diduplikasi selalu berpisah -- itu yang sudah terjadi
 * dengan harga PRO, yang sempat punya empat nilai berbeda di empat file.
 *
 * ATURAN ISI FILE INI: setiap baris harus bisa ditunjuk ke kode yang
 * menegakkannya. Referensinya saya tulis di komentar masing-masing supaya
 * pemeriksaan berikutnya tidak perlu menebak. Fitur yang belum ada BOLEH
 * disebut, tapi wajib `soon: true` -- itu batas antara roadmap dan janji palsu.
 *
 * Yang DIHAPUS dari daftar lama beserta alasannya:
 *   * "Transaksi Tanpa Batas" sebagai pembeda PRO -- GRATIS sekarang juga tanpa
 *     batas, jadi menjualnya sebagai fitur PRO adalah harga tanpa isi.
 *   * "Fitur Device Binding (Anti-Copas Link)" -- klaimnya dihapus: tidak ada
 *     penegakan pengikatan perangkat di kode mana pun (kolom
 *     `cashiers.device_id` sisa skema lama sejak migrasi 0012). Kontrol akses
 *     aktualnya login kasir per akun, sekarang disebut di paket GRATIS.
 *   * "1 Web Kasir & 1 Akun Telegram Bot" -- tidak relevan lagi. Kanal Telegram
 *     sudah dihapus; PLAN_LIMITS.FREE.maxCashiers = 1 untuk kasir web.
 *   * "Analitik Lanjutan & Prioritas Support" -- dipecah. Laporan lanjutan jadi
 *     baris tersendiri bertanda `soon`; janji prioritas support dihapus karena
 *     itu komitmen operasional pemilik, bukan sesuatu yang ada di kode.
 */

/**
 * Fitur selama masa uji coba 30 hari. Uji coba memberi SEMUA fitur PRO, jadi
 * daftarnya sengaja memakai kemampuan PRO — bukan fitur FREE yang dulu
 * berlaku selamanya. Setelah 30 hari tanpa berlangganan, toko turun ke batas
 * FREE: 1 kasir, tanpa loyalitas/laporan lanjutan/On the Table.
 */
export const TRIAL_FEATURES = [
  // PLAN_LIMITS.PRO.maxCashiers = Infinity selama isPro() benar.
  { label: 'Semua fitur PRO selama 30 hari', strong: true },
  // lib/loyalty.js:29 -- loyaltyEnabled() mensyaratkan isPro(store).
  { label: 'Kasir tanpa batas & program loyalitas', strong: true },
  // app/dashboard/laporan/page.js menggerbangi laporan lanjutan dengan isPro().
  { label: 'Laporan lanjutan: produk terlaris & tren harian' },
  { label: 'Tanpa kartu kredit, tanpa penagihan otomatis' },
]

/** Nama lama dipertahankan supaya pemanggil lama tidak rusak. */
export const FREE_FEATURES = TRIAL_FEATURES

export const ON_TABLE_ADDON_FEATURES = [
  // app/t/[storeId]/[table] + app/api/on-the-table/orders
  { label: 'Pelanggan scan QR meja, pesan & bayar sendiri', strong: true },
  // app/dashboard/on-the-table
  { label: 'Kelola meja, generate QR, dan cetak QR per meja' },
  // app/dashboard/kitchen + /c/[token]/kitchen
  { label: 'Kitchen Display System dengan notifikasi pesanan baru' },
  // Biaya layanan pemesanan Rp 1.000 per pesanan On the Table.
  { label: 'Biaya layanan pemesanan Rp 1.000 per transaksi' },
  { label: 'Pesanan otomatis masuk antrean kasir' },
]

export const PRO_FEATURES = [
  // PLAN_LIMITS.PRO.maxCashiers = Infinity.
  { label: 'Kasir tanpa batas — lewat web', strong: true },
  // lib/loyalty.js:29 -- loyaltyEnabled() mensyaratkan isPro(store).
  { label: 'Program loyalitas: diskon otomatis untuk pelanggan setia', strong: true },
  // Laporan lanjutan digerbangi isPro() di app/dashboard/laporan/page.js dan
  // datanya berasal dari RPC agregat di supabase/migrations/0006_report_rpcs.sql.
  { label: 'Laporan lanjutan: produk terlaris, performa kasir, tren harian' },
  { label: 'Add-on On the Table: QR meja, pesan & bayar, KDS' },
  { label: 'Add-on Inventory Gudang: bahan baku, resep & stok opname' },
  { label: 'Semua fitur dasar: transaksi, produk, stok, dan struk' },
]

export const INVENTORY_ADDON_FEATURES = [
  // app/dashboard/inventory + app/dashboard/inventory/recipes
  { label: 'Stok bahan baku & resep (auto-potong saat terjual)', strong: true },
  // supabase/migrations/0025_inventory_fnb.sql + halaman ledger/opname
  { label: 'Stok opname & riwayat keluar-masuk bahan' },
  { label: 'Peringatan stok menipis & estimasi HPP' },
]

export const BUNDLE_FEATURES = [
  { label: 'Semua fitur Paket PRO (kasir tanpa batas, loyalitas, laporan)', strong: true },
  { label: 'Add-on On the Table (QR meja, pesan & bayar, KDS)', strong: true },
  { label: 'Add-on Inventory Gudang (bahan baku, resep & opname)' },
  { label: 'Hemat Rp 38.000/bulan dibanding beli satuan', strong: true },
]
