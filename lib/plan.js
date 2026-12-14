/**
 * Satu-satunya sumber kebenaran untuk harga & batas paket.
 *
 * Sebelumnya harga PRO tersebar di beberapa tempat dengan nilai berbeda.
 * Semua sekarang membaca file ini.
 */

export const PRO_MONTHLY_PRICE_IDR = 99000
export const PRO_ANNUAL_PRICE_IDR = 990000
export const PRO_PRICE_IDR = PRO_MONTHLY_PRICE_IDR

// Add-on 'On the Table': scan QR meja, pesan, bayar via Xendit. +Rp 49.000
// dari langganan PRO.
export const ON_TABLE_ADDON_PRICE_IDR = 49000
export const ON_TABLE_ADDON_MONTHLY_PRICE_IDR = ON_TABLE_ADDON_PRICE_IDR
// Satu pembelian add-on berlaku 30 hari. Perpanjangan menambah 30 hari dari
// tanggal yang lebih akhir antara sekarang dan masa aktif yang tersisa.
export const ON_TABLE_ADDON_DAYS = 30
// PRO + On the Table = 99.000 + 49.000 = 148.000 per bulan
export const PRO_ON_TABLE_MONTHLY_PRICE_IDR = PRO_PRICE_IDR + ON_TABLE_ADDON_PRICE_IDR

// Add-on 'Inventory Gudang': stok bahan baku, resep (auto-potong stok), & stok opname.
export const INVENTORY_ADDON_PRICE_IDR = 69000
export const INVENTORY_ADDON_MONTHLY_PRICE_IDR = INVENTORY_ADDON_PRICE_IDR
// Sama seperti On the Table: satu pembelian berlaku 30 hari dan perpanjangan
// menambah dari tanggal yang lebih akhir antara sekarang dan sisa masa aktif.
export const INVENTORY_ADDON_DAYS = 30

// Paket Bundling (PRO + On the Table + Inventory Gudang) = Rp 179.000/bln (hemat Rp 38.000)
export const PRO_BUNDLE_MONTHLY_PRICE_IDR = 179000
export const PRO_BUNDLE_ANNUAL_PRICE_IDR = 1790000
// Satu pembelian bundling memperpanjang PRO sekaligus kedua add-on.
export const PRO_BUNDLE_DAYS = 30
export const PRO_BUNDLE_ANNUAL_DAYS = 365
export const PRO_ON_TABLE_PRICE_IDR = PRO_ON_TABLE_MONTHLY_PRICE_IDR
export const PRO_WITH_ON_TABLE_PRICE_IDR = PRO_ON_TABLE_MONTHLY_PRICE_IDR
export const PRO_WITH_ON_TABLE_MONTHLY_PRICE_IDR = PRO_ON_TABLE_MONTHLY_PRICE_IDR
export const PRO_ON_TABLE_TOTAL_MONTHLY_PRICE_IDR = PRO_ON_TABLE_MONTHLY_PRICE_IDR
export const ON_THE_TABLE_ADDON_PRICE_IDR = ON_TABLE_ADDON_PRICE_IDR
export const ON_THE_TABLE_PRICE_IDR = ON_TABLE_ADDON_PRICE_IDR

export const SUBSCRIPTION_PLANS = {
  monthly: {
    id: 'PRO-1M',
    label: 'Bulanan',
    period: 'bulan',
    price: PRO_MONTHLY_PRICE_IDR,
    days: 30,
    description: 'Dibayar per 30 hari, tanpa komitmen',
  },
  annual: {
    id: 'PRO-1Y',
    label: 'Tahunan',
    period: 'tahun',
    price: PRO_ANNUAL_PRICE_IDR,
    days: 365,
    description: '12 bulan hemat Rp 198.000 (Rp 82.500/bln)',
    badge: 'HEMAT 17%',
  },
}

// Masa uji coba penuh untuk toko baru. Selama 30 hari toko mendapat semua
// fitur PRO; setelah itu ia turun ke batas FREE (1 kasir, fitur premium
// terkunci) sampai berlangganan. Dulu tier FREE berlaku selamanya sehingga
// tidak ada alasan bagi pemilik toko untuk mencoba PRO lebih dulu.
export const TRIAL_DAYS = 30

export const PLAN_LIMITS = {
  // Setelah uji coba berakhir: transaksi tetap bisa, tetapi 1 kasir.
  FREE: { maxCashiers: 1 },
  PRO: { maxCashiers: Infinity },
}

/** Tanggal berakhir uji coba untuk toko yang baru dibuat. */
export function trialEndFrom(nowMs = Date.now()) {
  return new Date(nowMs + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString()
}

/**
 * Apakah toko sedang dalam masa uji coba.
 *
 * `trial_ends_at` diisi saat toko dibuat (atau oleh migrasi 0033 untuk toko
 * lama). Begitu pembayaran pertama masuk, `trial_ends_at` dikosongkan, jadi
 * toko berbayar tidak pernah lagi dilabeli uji coba.
 */
export function isTrialActive(store, nowMs = Date.now()) {
  if (!store?.trial_ends_at) return false
  const end = new Date(store.trial_ends_at).getTime()
  if (!Number.isFinite(end) || end <= nowMs) return false
  return isPro(store)
}

/** Sisa hari uji coba, dibulatkan ke atas. 0 bila tidak sedang uji coba. */
export function trialDaysLeft(store, nowMs = Date.now()) {
  if (!isTrialActive(store, nowMs)) return 0
  const end = new Date(store.trial_ends_at).getTime()
  return Math.max(0, Math.ceil((end - nowMs) / (24 * 60 * 60 * 1000)))
}

/** Apakah toko pernah punya uji coba dan masa berlakunya sudah lewat. */
export function hasTrialEnded(store, nowMs = Date.now()) {
  if (!store?.trial_ends_at) return false
  const end = new Date(store.trial_ends_at).getTime()
  return Number.isFinite(end) && end <= nowMs
}

/**
 * Apakah toko benar-benar PRO *saat ini*.
 *
 * `subscription_end_date` NULL diperlakukan sebagai aktif tanpa batas waktu —
 * itu jalur pemberian manual lewat Supabase dashboard, dan kita tidak mau
 * mendowngrade toko yang di-grandfather. Tanggal yang sudah lewat = kedaluwarsa.
 */
export function isPro(store) {
  if (!store || store.subscription_tier !== 'PRO') return false
  if (!store.subscription_end_date) return true
  return new Date(store.subscription_end_date).getTime() > Date.now()
}

export function planTier(store) {
  return isPro(store) ? 'PRO' : 'FREE'
}

export function planLimits(store) {
  return PLAN_LIMITS[planTier(store)]
}

export function maxCashiers(store) {
  return planLimits(store).maxCashiers
}

export function hasOnTable(store) {
  return hasOnTableFeature(store)
}
export function hasOnTableFeature(store) {
  if (!store) return false

  // On the Table adalah add-on PRO: tanpa PRO aktif, add-on tidak berlaku
  // walau masa add-on-nya belum habis. Ini juga mencegah pembelian add-on
  // untuk toko FREE yang tidak akan pernah bisa memakainya.
  if (!isPro(store)) return false

  // `on_table_until` adalah masa aktif add-on yang dibeli lewat Xendit. NULL
  // berarti toko lama yang sudah aktif sebelum kolom ini ada: tetap dianggap
  // aktif tanpa batas (grandfathered), bukan langsung dikunci.
  if (store.on_table_until) {
    const until = new Date(store.on_table_until).getTime()
    if (Number.isFinite(until) && until <= Date.now()) return false
  }

  if (store.on_table_enabled === true) return true
  if (store.on_table === true) return true
  if (store.feature_on_table === true) return true
  if (Array.isArray(store.subscription_addons) && store.subscription_addons.includes('on_table')) return true
  if (Array.isArray(store.addons) && store.addons.includes('on_table')) return true
  if (store.on_table_addon === true) return true
  return false
}

/**
 * Tanggal akhir add-on berikutnya.
 *
 * Perpanjangan dihitung dari tanggal yang lebih akhir antara sekarang dan masa
 * aktif yang tersisa, jadi membeli lebih awal tidak menghanguskan sisa hari.
 * Nilai lama yang tidak valid diperlakukan sebagai "tidak ada".
 */
export function nextOnTableUntil(currentUntil, nowMs = Date.now()) {
  const current = currentUntil ? new Date(currentUntil).getTime() : NaN
  const base = Number.isFinite(current) && current > nowMs ? current : nowMs
  return new Date(base + ON_TABLE_ADDON_DAYS * 24 * 60 * 60 * 1000).toISOString()
}

export function onTableAddonPrice() {
  return ON_TABLE_ADDON_PRICE_IDR
}

export function isOnTableEnabled(store) {
  return hasOnTableFeature(store)
}

/**
 * Apakah toko boleh membuka menu Inventory Gudang.
 *
 * Aturannya cermin dari On the Table: add-on hanya berlaku selama PRO aktif,
 * `inventory_until` menentukan masa aktif 30 hari per pembelian, dan
 * `inventory_enabled` + `inventory_until` NULL diperlakukan sebagai akses
 * grandfathered (mis. toko yang diaktifkan manual).
 */
export function hasInventory(store) {
  return hasInventoryFeature(store)
}
export function hasInventoryFeature(store) {
  if (!store) return false

  // Inventory adalah add-on PRO. Tanpa PRO aktif, add-on tidak berlaku walau
  // masa aktifnya belum habis.
  if (!isPro(store)) return false

  if (store.inventory_until) {
    const until = new Date(store.inventory_until).getTime()
    if (Number.isFinite(until) && until <= Date.now()) return false
  }

  if (store.inventory_enabled === true) return true
  if (Array.isArray(store.subscription_addons) && store.subscription_addons.includes('inventory')) return true
  if (Array.isArray(store.addons) && store.addons.includes('inventory')) return true
  return false
}

/** Tanggal akhir add-on Inventory berikutnya (pola sama dengan On the Table). */
export function nextInventoryUntil(currentUntil, nowMs = Date.now()) {
  const current = currentUntil ? new Date(currentUntil).getTime() : NaN
  const base = Number.isFinite(current) && current > nowMs ? current : nowMs
  return new Date(base + INVENTORY_ADDON_DAYS * 24 * 60 * 60 * 1000).toISOString()
}

export function inventoryAddonPrice() {
  return INVENTORY_ADDON_PRICE_IDR
}

export function isInventoryEnabled(store) {
  return hasInventoryFeature(store)
}

// Aliases
export const ADD_ON_ON_TABLE_PRICE_IDR = ON_TABLE_ADDON_PRICE_IDR
export const ADDON_ON_TABLE_PRICE_IDR = ON_TABLE_ADDON_PRICE_IDR
export const ON_TABLE_PRICE = ON_TABLE_ADDON_PRICE_IDR
export const onTableAddonPriceIdr = ON_TABLE_ADDON_PRICE_IDR
export function onTablePriceIdr() {
  return ON_TABLE_ADDON_PRICE_IDR
}
export function addonPrice() {
  return ON_TABLE_ADDON_PRICE_IDR
}
export function getOnTableAddonPrice() {
  return ON_TABLE_ADDON_PRICE_IDR
}
