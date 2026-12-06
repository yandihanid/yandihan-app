/**
 * Escape teks yang akan disisipkan ke HTML string.
 *
 * Dipakai halaman cetak QR meja: label dan catatan berasal dari input pemilik
 * toko, lalu ditulis ke jendela baru dengan document.write(). Tanpa escape,
 * label seperti `</div><script>...</script>` dijalankan sebagai HTML di origin
 * yang sama dengan dashboard.
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
