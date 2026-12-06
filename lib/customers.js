// Helper daftar pelanggan dipakai route dashboard dan export CSV.

export const CUSTOMER_COLUMNS = 'id, name, phone, visit_count, total_spent, created_at'
export const DEFAULT_CUSTOMER_PAGE_SIZE = 20
export const MAX_CUSTOMER_PAGE_SIZE = 100

/**
 * Buang karakter yang bisa merusak sintaks filter PostgREST `.or()`.
 * Pencarian hanya untuk nama/nomor WA, jadi huruf, angka, spasi, +, titik,
 * dan minus sudah cukup.
 */
export function sanitizeCustomerSearch(raw) {
  return String(raw || '')
    .slice(0, 80)
    .replace(/[^a-zA-Z0-9\s+.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
