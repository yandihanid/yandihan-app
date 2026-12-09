/**
 * Identitas perangkat untuk layar kasir.
 *
 * Satu akun kasir hanya boleh punya satu sesi aktif dalam satu waktu, jadi
 * login mengirim device_id ini dan server menolak login dari perangkat
 * lain sampai perangkat lama logout (lib/cashierAuth.js). Nilainya UUID
 * biasa yang dibuat sekali lalu disimpan di localStorage perangkat ini:
 *
 *   - Tetap sama antar-login di perangkat/browser yang sama, jadi re-login
 *     di perangkat yang sama dikenali sebagai perangkat yang sama.
 *   - Berbeda di perangkat/browser lain (profil browser terpisah).
 *   - TIDAK dihapus saat logout: setelah logout slot sesi bebas, dan
 *     device_id yang sama membuat login berikutnya di perangkat ini tetap
 *     dikenali. Menghapusnya justru membuat perangkat yang sama terlihat
 *     sebagai perangkat baru.
 *
 * Ini penanda perangkat, bukan kredensial: siapa pun yang bisa membaca
 * localStorage perangkat ini memang sudah memegang perangkat itu.
 */

export const CASHIER_DEVICE_STORAGE_KEY = 'yandihan_cashier_device_id'

const DEVICE_ID_RE = /^[A-Za-z0-9_-]{8,128}$/

function randomDeviceId() {
  const cryptoObj = globalThis.crypto
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID()
  }
  // Fallback untuk browser tanpa crypto.randomUUID (konteks non-secure lama).
  const bytes = new Uint8Array(16)
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    cryptoObj.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * device_id perangkat ini, dibuat dan disimpan bila belum ada. Mengembalikan
 * id ephemeral (tidak persisten) bila localStorage tidak tersedia/diblokir:
 * login tetap jalan, hanya saja re-login di browser itu tidak lagi
 * dikenali sebagai perangkat yang sama.
 */
export function getOrCreateCashierDeviceId(storage = globalThis.localStorage) {
  try {
    const existing = storage?.getItem(CASHIER_DEVICE_STORAGE_KEY)
    if (existing && DEVICE_ID_RE.test(existing)) return existing
  } catch {
    // Penyimpanan diblokir: lanjut dengan id ephemeral di bawah.
  }

  const deviceId = randomDeviceId()
  try {
    storage?.setItem(CASHIER_DEVICE_STORAGE_KEY, deviceId)
  } catch {
    // Kuota penuh/diblokir: id tetap dipakai untuk login kali ini.
  }
  return deviceId
}
