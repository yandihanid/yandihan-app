// @ts-check
const { test, expect } = require('@playwright/test')

/**
 * E2E: transaksi kasir offline -> antrean lokal -> terkirim saat online.
 *
 * Butuh instance Supabase sungguhan (signup langsung dapat sesi karena
 * konfirmasi email nonaktif di project tujuan — diverifikasi lokal).
 * Di CI spec ini hanya jalan di job `e2e-full` yang di-gate secrets
 * staging; job `e2e` placeholder tidak menjalankannya.
 *
 * Skenario:
 * 1. Owner daftar, buat toko, tambah akun kasir, tambah produk.
 * 2. Kasir login, koneksi diputus (context.setOffline).
 * 3. Kasir mencatat transaksi CASH: masuk antrean offline perangkat,
 *    pesan "Sedang offline..." tampil, localStorage berisi 1 entry.
 * 4. Koneksi kembali: antrean terkirim otomatis, pesan sukses tampil,
 *    antrean kosong, dan transaksi terlihat di dashboard owner.
 */
test('transaksi kasir offline terkirim otomatis setelah online', async ({ page }) => {
  // Flow penuh + kompilasi dev pertama bisa jauh melewati 30 dtk.
  test.setTimeout(240_000)

  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`
  const storeName = `Toko QA ${stamp}`
  const productName = `Kopi QA ${stamp}`
  const username = `kasir-${stamp}`

  // ── 1. Owner daftar ──
  await page.goto('/')
  await expect(page).toHaveTitle(/Yandihan/)
  await page.getByRole('link', { name: 'Mulai Uji Coba 30 Hari' }).click()
  // Timeout panjang: rute pertama di server dev dingin bisa lama dikompilasi
  // (default 5 dtk terbukti flaky di mesin lokal/CI).
  await expect(page).toHaveURL('/signup', { timeout: 30_000 })
  await page.fill('input[type="email"]', `owner-offline-${stamp}@example.com`)
  await page.fill('input#password', 'rahasia123')
  await page.fill('input#confirmPassword', 'rahasia123')
  await page.click('button[type="submit"]')
  await page.waitForURL('/dashboard')
  await expect(page.getByRole('heading', { name: 'Siapkan toko Anda' })).toBeVisible()

  // ── 2. Owner buat toko ──
  await page.getByRole('link', { name: 'Buat Toko' }).click()
  await page.waitForURL('/dashboard/settings')
  await expect(page.getByRole('heading', { name: 'Pengaturan Toko' })).toBeVisible()
  await page.fill('input#store-name', storeName)
  await page.getByRole('button', { name: 'Simpan', exact: true }).first().click()
  await expect(page.getByText('Profil toko tersimpan.')).toBeVisible()

  const linkInput = page.locator('input[aria-label="Link kasir toko"]')
  await expect(linkInput).toHaveValue(/^http:\/\/localhost:3000\/c\//)
  const kasirLink = await linkInput.inputValue()

  // ── 3. Owner tambah akun kasir ──
  await page.fill('input#cashier-name', 'Kasir QA')
  await page.fill('input#cashier-username', username)
  await page.fill('input#cashier-password', 'kasir123')
  await page.getByRole('button', { name: 'Tambah Akun Kasir' }).click()
  await expect(page.getByText(username)).toBeVisible()

  // ── 4. Owner tambah produk ──
  await page.goto('/dashboard/produk')
  await page.fill('input#product-name', productName)
  await page.fill('input#product-price', '10000')
  await page.fill('input#product-stock', '10')
  await page.getByRole('button', { name: 'Tambah Produk' }).click()
  // Alert sukses form berada di dalam <details> yang kembali tertutup
  // setelah refresh, jadi yang ditegaskan adalah baris produknya di daftar.
  await expect(page.getByText(productName).first()).toBeVisible({ timeout: 15_000 })

  // ── 5. Kasir login di tab baru ──
  const kasirPage = await page.context().newPage()
  await kasirPage.goto(kasirLink)
  await expect(kasirPage.locator('h1')).toContainText(storeName)
  await kasirPage.fill('input[name="username"]', username)
  await kasirPage.fill('input[name="password"]', 'kasir123')
  await kasirPage.click('button[type="submit"]')
  await expect(kasirPage.locator('text=Masuk sebagai')).toBeVisible({ timeout: 60_000 })

  // ── 6. Putus koneksi, catat transaksi CASH ──
  await kasirPage.context().setOffline(true)
  await expect(
    kasirPage.getByText('Offline - transaksi disimpan di perangkat'),
  ).toBeVisible({ timeout: 15_000 })

  await kasirPage.getByRole('button', { name: new RegExp(productName) }).click()
  await expect(kasirPage.getByText('Keranjang')).toBeVisible()
  await kasirPage.getByRole('button', { name: 'Uang pas' }).click()
  await kasirPage.getByRole('button', { name: /^Kirim -/ }).click()

  await expect(
    kasirPage.getByText('Sedang offline. Transaksi disimpan dan akan terkirim otomatis.'),
  ).toBeVisible({ timeout: 15_000 })
  await expect(kasirPage.getByText('1 menunggu terkirim')).toBeVisible()
  await expect(kasirPage.getByText('Antrean Offline (1)')).toBeVisible()

  const token = new URL(kasirLink).pathname.split('/').filter(Boolean).pop()
  const queued = await kasirPage.evaluate((t) => {
    try {
      return JSON.parse(localStorage.getItem(`yandihan_offline_queue_${t}`) || '[]')
    } catch {
      return []
    }
  }, token)
  expect(queued).toHaveLength(1)
  expect(queued[0]).toMatchObject({ paymentMethod: 'CASH' })

  // ── 7. Koneksi kembali: antrean terkirim otomatis ──
  await kasirPage.context().setOffline(false)
  await expect(
    kasirPage.getByText('1 transaksi offline berhasil dikirim.'),
  ).toBeVisible({ timeout: 60_000 })
  await expect(kasirPage.getByText('menunggu terkirim')).toHaveCount(0, { timeout: 15_000 })

  // ── 8. Transaksi bekas sync terlihat di dashboard owner ──
  await page.goto('/dashboard')
  await expect(page.getByText(productName).first()).toBeVisible({ timeout: 15_000 })

  await kasirPage.close()
})
