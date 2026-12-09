/**
 * Utilitas CSV kecil yang dipakai route export dan unduhan di browser.
 *
 * Semua sel selalu diberi tanda kutip supaya koma, baris baru, dan tanda kutip
 * di catatan pengguna tidak memecah kolom. BOM ditambahkan supaya Excel di
 * Windows membaca file sebagai UTF-8, bukan ANSI.
 */

export function csvCell(value) {
  const text = String(value ?? '')
  // Cegah formula injection saat file dibuka di Excel. Angka negatif tetap
  // dikirim sebagai number oleh pemanggil, jadi tidak ikut diberi apostrof.
  // Trim dulu: sel yang diawali spasi lalu '=' tetap diabaikan Excel/Sheets
  // sebagai formula setelah spasi dibuang parser CSV.
  const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text.trimStart()) ? `'${text}` : text
  return `"${safe.replace(/"/g, '""')}"`
}

export function csvRowsToText(rows) {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`
}
