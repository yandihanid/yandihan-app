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

export const FREE_FEATURES = [
  // Batas 30 transaksi/hari sudah dihapus dari jalur web.
  { label: 'Transaksi tanpa batas, selamanya' },
  // PLAN_LIMITS.FREE.maxCashiers = 1.
  { label: '1 kasir — lewat web' },
  // app/dashboard/laporan/page.js terbuka untuk semua paket.
  { label: 'Laporan omzet harian & bulanan' },
  // app/dashboard/produk + pengurangan stok atomik di submit_transaction().
  { label: 'Kelola produk, stok berkurang otomatis' },
  // app/r/[id] + tombol cetak, tanpa gerbang paket.
  { label: 'Struk digital yang bisa dibagikan & dicetak' },
  // Login kasir per akun: lib/cashierAuth.js authorizeCashier().
  { label: 'Login kasir dengan username & kata sandi per akun' },
]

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
  { label: 'Semua fitur paket GRATIS' },
]
