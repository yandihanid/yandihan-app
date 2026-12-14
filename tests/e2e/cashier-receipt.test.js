// @ts-check
const { test, expect } = require('@playwright/test')

/**
 * E2E: bukti pembayaran QRIS di bucket privat (migrasi 0030).
 *
 * Butuh instance Supabase sungguhan dengan migrasi 0030 terpasang
 * (bucket `receipts` private). Di CI spec ini hanya jalan di job
 * `e2e-full` yang di-gate secrets staging.
 *
 * Skenario:
 * 1. Owner daftar, buat toko, tambah akun kasir, tambah produk.
 * 2. Kasir login, catat transaksi QRIS/TF dengan bukti gambar.
 * 3. Struk publik menampilkan "Bukti TF" dengan href SIGNED URL
 *    (bukan /object/public/) dan URL itu benar-benar membuka gambarnya.
 * 4. Dashboard pemilik juga menautkan bukti yang sama lewat signed URL.
 */
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
)

test('bukti QRIS tersimpan privat dan dibuka lewat signed URL', async ({ page, request }) => {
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
  await expect(page).toHaveURL('/signup')
  await page.fill('input[type="email"]', `owner-receipt-${stamp}@example.com`)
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
  await expect(page.getByText(productName).first()).toBeVisible({ timeout: 15_000 })

  // ── 5. Kasir login di tab baru ──
  const kasirPage = await page.context().newPage()
  await kasirPage.goto(kasirLink)
  await expect(kasirPage.locator('h1')).toContainText(storeName)
  await kasirPage.fill('input[name="username"]', username)
  await kasirPage.fill('input[name="password"]', 'kasir123')
  await kasirPage.click('button[type="submit"]')
  await expect(kasirPage.locator('text=Masuk sebagai')).toBeVisible({ timeout: 60_000 })

  // ── 6. Kasir catat transaksi QRIS/TF dengan bukti ──
  await kasirPage.getByRole('button', { name: new RegExp(productName) }).click()
  await expect(kasirPage.getByText('Keranjang')).toBeVisible()
  await kasirPage.getByRole('button', { name: 'QRIS / Transfer' }).click()
  await kasirPage.setInputFiles('input[type="file"]', {
    name: 'bukti.png',
    mimeType: 'image/png',
    buffer: PNG_1X1,
  })
  await expect(kasirPage.getByAltText('Pratinjau bukti pembayaran')).toBeVisible({
    timeout: 15_000,
  })
  await kasirPage.getByRole('button', { name: /^Kirim -/ }).click()

  // ── 7. Struk: bukti tampil lewat signed URL, bukan URL publik ──
  await kasirPage.waitForURL(/\/r\//, { timeout: 60_000 })
  await expect(kasirPage.getByText('Bukti TF:')).toBeVisible()
  const receiptHref = await kasirPage.getByRole('link', { name: 'Terlampir' }).getAttribute('href')
  expect(receiptHref).toBeTruthy()
  expect(receiptHref).toMatch(/\/storage\/v1\/object\/sign\/receipts\//)
  expect(receiptHref).not.toMatch(/\/object\/public\//)

  const imageResponse = await request.get(receiptHref)
  expect(imageResponse.ok()).toBeTruthy()
  expect(imageResponse.headers()['content-type'] || '').toContain('image/')

  // ── 8. Dashboard pemilik membuka bukti yang sama lewat signed URL ──
  await page.goto('/dashboard')
  const lihat = page.getByRole('link', { name: 'Lihat' }).first()
  await expect(lihat).toBeVisible({ timeout: 15_000 })
  const dashboardHref = await lihat.getAttribute('href')
  expect(dashboardHref).toMatch(/\/storage\/v1\/object\/sign\/receipts\//)
  expect(dashboardHref).not.toMatch(/\/object\/public\//)

  await kasirPage.close()
})
