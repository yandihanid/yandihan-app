// @ts-check
const { test, expect } = require('@playwright/test')

/**
 * E2E: aturan offline khusus POS + satu perangkat per akun kasir.
 *
 * Butuh instance Supabase sungguhan (signup langsung dapat sesi karena
 * konfirmasi email nonaktif di project tujuan — diverifikasi lokal).
 * Di CI spec ini hanya jalan di job `e2e-full` yang di-gate secrets
 * staging; job `e2e` placeholder tidak menjalankannya. Migrasi staging
 * wajib sudah versi terbaru (0031) supaya device_id sesi tercatat.
 *
 * Skenario A — satu sesi aktif per akun kasir:
 * 1. Kasir login di perangkat A (browser context terpisah = device_id lain).
 * 2. Login yang sama di perangkat B ditolak: "sedang masuk di perangkat lain".
 * 3. Perangkat A logout, lalu perangkat B berhasil masuk.
 *
 * Skenario B — konflik stok offline masuk daftar "Perlu ditinjau":
 * 1. Produk stok 1; kasir offline mencatat 2 item -> masuk antrean offline.
 * 2. Online lagi: server menolak (insufficient_stock). Entry TIDAK hilang:
 *    tampil di "Perlu ditinjau" dengan alasannya, tersimpan di localStorage.
 * 3. Owner menambah stok, kasir menekan "Coba kirim lagi" -> terkirim,
 *    antrean kosong.
 */

async function createStoreWithKasirAndProduct(page, { stamp, productName, stock }) {
  const storeName = `Toko QA ${stamp}`
  const username = `kasir-${stamp}`

  await page.goto('/')
  await expect(page).toHaveTitle(/Yandihan/)
  await page.getByRole('link', { name: 'Mulai Uji Coba 30 Hari' }).click()
  // Timeout panjang: route pertama di server dev bisa lama dikompilasi.
  await expect(page).toHaveURL('/signup', { timeout: 30_000 })
  await page.fill('input[type="email"]', `owner-single-${stamp}@example.com`)
  await page.fill('input#password', 'rahasia123')
  await page.fill('input#confirmPassword', 'rahasia123')
  await page.click('button[type="submit"]')
  await page.waitForURL('/dashboard', { timeout: 60_000 })
  await expect(page.getByRole('heading', { name: 'Siapkan toko Anda' })).toBeVisible({
    timeout: 30_000,
  })

  await page.getByRole('link', { name: 'Buat Toko' }).click()
  await page.waitForURL('/dashboard/settings', { timeout: 30_000 })
  await page.fill('input#store-name', storeName)
  await page.getByRole('button', { name: 'Simpan', exact: true }).first().click()
  await expect(page.getByText('Profil toko tersimpan.')).toBeVisible({ timeout: 30_000 })

  const linkInput = page.locator('input[aria-label="Link kasir toko"]')
  await expect(linkInput).toHaveValue(/^http:\/\/localhost:3000\/c\//, { timeout: 30_000 })
  const kasirLink = await linkInput.inputValue()

  await page.fill('input#cashier-name', 'Kasir QA')
  await page.fill('input#cashier-username', username)
  await page.fill('input#cashier-password', 'kasir123')
  await page.getByRole('button', { name: 'Tambah Akun Kasir' }).click()
  await expect(page.getByText(username)).toBeVisible({ timeout: 30_000 })

  await page.goto('/dashboard/produk')
  await page.fill('input#product-name', productName)
  await page.fill('input#product-price', '10000')
  await page.fill('input#product-stock', String(stock))
  await page.getByRole('button', { name: 'Tambah Produk' }).click()
  await expect(page.getByText(productName).first()).toBeVisible({ timeout: 15_000 })

  return { kasirLink, username, storeName }
}

async function loginKasir(page, kasirLink, username) {
  await page.goto(kasirLink)
  await page.fill('input[name="username"]', username)
  await page.fill('input[name="password"]', 'kasir123')
  await page.click('button[type="submit"]')
}

test('akun kasir ditolak di perangkat kedua sampai perangkat pertama logout', async ({ page, browser }) => {
  test.setTimeout(240_000)

  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`
  const { kasirLink, username } = await createStoreWithKasirAndProduct(page, {
    stamp,
    productName: `Kopi QA ${stamp}`,
    stock: 10,
  })

  // Perangkat A: context browser terpisah -> localStorage/device_id berbeda.
  const contextA = await browser.newContext()
  const pageA = await contextA.newPage()
  await loginKasir(pageA, kasirLink, username)
  await expect(pageA.locator('text=Masuk sebagai')).toBeVisible({ timeout: 60_000 })

  // Perangkat B: login dengan akun yang sama harus ditolak.
  const contextB = await browser.newContext()
  const pageB = await contextB.newPage()
  await loginKasir(pageB, kasirLink, username)
  await expect(pageB.getByText(/sedang masuk di perangkat lain/)).toBeVisible({ timeout: 30_000 })
  await expect(pageB.locator('text=Masuk sebagai')).toHaveCount(0)

  // Perangkat A logout -> slot sesi bebas.
  await pageA.getByRole('button', { name: 'Keluar', exact: true }).click()
  await pageA.getByRole('button', { name: 'Ya, keluar' }).click()
  await expect(pageA.locator('input[name="username"]')).toBeVisible({ timeout: 30_000 })

  // Perangkat B sekarang berhasil masuk dengan akun yang sama.
  await pageB.click('button[type="submit"]')
  await expect(pageB.locator('text=Masuk sebagai')).toBeVisible({ timeout: 60_000 })

  await contextA.close()
  await contextB.close()
})

test('konflik stok offline masuk Perlu ditinjau lalu terkirim setelah stok ditambah', async ({ page, browser }) => {
  test.setTimeout(240_000)

  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`
  const productName = `Kopi QA ${stamp}`
  const { kasirLink, username } = await createStoreWithKasirAndProduct(page, {
    stamp,
    productName,
    stock: 1,
  })

  const kasirContext = await browser.newContext()
  const kasirPage = await kasirContext.newPage()
  await loginKasir(kasirPage, kasirLink, username)
  await expect(kasirPage.locator('text=Masuk sebagai')).toBeVisible({ timeout: 60_000 })

  // Offline: catat 2 item padahal stok 1 -> masuk antrean offline.
  await kasirPage.context().setOffline(true)
  await expect(
    kasirPage.getByText('Offline - transaksi disimpan di perangkat'),
  ).toBeVisible({ timeout: 15_000 })

  // Tile produk POS (bukan tombol stepper keranjang yang labelnya juga
  // memuat nama produk setelah item pertama masuk keranjang).
  const productTile = kasirPage.locator('button.pos-product', { hasText: productName })
  await productTile.click()
  await productTile.click()
  await kasirPage.getByRole('button', { name: 'Uang pas' }).click()
  await kasirPage.getByRole('button', { name: /^Kirim -/ }).click()

  await expect(
    kasirPage.getByText('Sedang offline. Transaksi disimpan dan akan terkirim otomatis.'),
  ).toBeVisible({ timeout: 15_000 })
  await expect(kasirPage.getByText('Antrean Offline (1)')).toBeVisible()

  // Online lagi: server menolak karena stok tidak cukup. Entry harus tetap
  // ada di daftar "Perlu ditinjau", bukan hilang.
  await kasirPage.context().setOffline(false)
  await expect(kasirPage.getByText('Perlu ditinjau (1)')).toBeVisible({ timeout: 60_000 })
  await expect(kasirPage.getByText(/tidak cukup/)).toBeVisible()

  const token = new URL(kasirLink).pathname.split('/').filter(Boolean).pop()
  const queuedAfterReject = await kasirPage.evaluate((t) => {
    try {
      return JSON.parse(localStorage.getItem(`yandihan_offline_queue_${t}`) || '[]')
    } catch {
      return []
    }
  }, token)
  expect(queuedAfterReject).toHaveLength(1)
  expect(queuedAfterReject[0]).toMatchObject({
    paymentMethod: 'CASH',
    blocked: true,
    needsReview: true,
    syncErrorCode: 'insufficient_stock',
  })

  // Owner menambah stok menjadi 5.
  await page.goto('/dashboard/produk')
  const stockForm = page
    .locator('tr', { hasText: productName })
    .locator('form.produk-stock-form')
  await stockForm.locator('input[name="newStock"]').fill('5')
  await stockForm.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.getByText(`Stok "${productName}" diperbarui.`)).toBeVisible({
    timeout: 15_000,
  })

  // Kasir mencoba kirim lagi dari daftar Perlu ditinjau -> berhasil.
  await kasirPage.getByRole('button', { name: 'Coba kirim lagi' }).click()
  await expect(
    kasirPage.getByText('1 transaksi offline berhasil dikirim.'),
  ).toBeVisible({ timeout: 60_000 })
  await expect(kasirPage.getByText('Antrean Offline')).toHaveCount(0, { timeout: 15_000 })

  const queuedAfterRetry = await kasirPage.evaluate((t) => {
    try {
      return JSON.parse(localStorage.getItem(`yandihan_offline_queue_${t}`) || '[]')
    } catch {
      return []
    }
  }, token)
  expect(queuedAfterRetry).toHaveLength(0)

  await kasirContext.close()
})
