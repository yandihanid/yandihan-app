// @ts-check
const { test, expect } = require('@playwright/test')

/**
 * Smoke E2E tanpa backend.
 *
 * Spec ini sengaja TIDAK menyentuh Supabase/Sub-account mana pun: hanya
 * halaman publik dan /api/health, supaya bisa jalan di CI dengan env
 * placeholder (job `e2e` di .github/workflows/ci.yml menjalankan file ini
 * di semua project: desktop, mobile-chrome, tablet-chromium).
 */

/** Flow: buka /demo -> pilih produk -> bayar QRIS (bukti demo) -> dashboard -> lihat transaksi -> dapur -> tandai selesai */

test('landing tampil dengan judul dan CTA utama', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/Yandihan/)
  await expect(page.getByText('Mulai Uji Coba 30 Hari').first()).toBeVisible()
})

test('halaman login dashboard menampilkan form email dan kata sandi', async ({ page }) => {
  await page.goto('/login')
  await expect(page.locator('h1')).toContainText('Masuk Dashboard')
  await expect(page.locator('input[type="email"]')).toBeVisible()
  await expect(page.locator('input[type="password"]')).toBeVisible()
  await expect(page.locator('button[type="submit"]')).toContainText('Masuk')
})

// /demo sepenuhnya berjalan di browser dengan data contoh, jadi aman diuji
// di CI placeholder tanpa Supabase maupun env tambahan.
test('demo interaktif: transaksi kasir muncul di dashboard dan dapur', async ({ page }) => {
  await page.goto('/demo')
  await expect(page).toHaveTitle(/Demo Interaktif/)
  await expect(page.locator('#demo-title')).toContainText('langsung di browser')

  // --- Kasir: pilih produk Nasi Goreng Spesial ---
  await page.locator('button.pos-product', { hasText: 'Nasi Goreng Spesial' }).click()

  // --- Pilih metode QRIS / Transfer ---
  await page.getByRole('button', { name: /QRIS \/ Transfer/ }).click()

  // --- Kirim transaksi ---
  await page.getByRole('button', { name: /^Kirim-/ }).click()

  // --- Struk pembayaran muncul ---
  const dialog = page.locator('dialog[open]')
  await expect(dialog).toContainText('Struk pembayaran (demo)')
  await dialog.getByRole('button', { name: 'Lihat Dashboard' }).click()

  // --- Dashboard: lihat Ringkasan Toko dan transaksi DEMO-012 ---
  await expect(page.getByRole('heading', { name: 'Ringkasan Toko' })).toBeVisible()
  await expect(page.locator('table').getByText('DEMO-012')).toBeVisible()

  // --- Pindah tab Dapur ---
  await page.getByRole('tab', { name: /Dapur/ }).click()
  await expect(page.getByText('A-012', { exact: true })).toBeVisible()
  await expect(page.getByText('Baru', { exact: true })).toBeVisible()

  // --- Tandai selesai ---
  await page.getByRole('button', { name: 'Tandai Selesai' }).first().click()
  await expect(page.getByText('Selesai (2)')).toBeVisible()
})

test('/api/health menjawab dengan status agregat', async ({ request }) => {
  const response = await request.get('/api/health')
  // 503 sah saat backend tidak terjangkau (mis. env placeholder CI):
  // yang dikontrak adalah bentuk responsnya, bukan status 'ok'.
  expect([200, 503]).toContain(response.status())
  const body = await response.json()
  expect(typeof body.status).toBe('string')
  expect(body.status.length).toBeGreaterThan(0)
  expect(body.timestamp).toBeTruthy()
  // Rincian env aktif/tidak dan versi sengaja tidak lagi diekspos publik.
  expect(body.version).toBeUndefined()
  expect(body.checks?.env).toBeUndefined()
})

test('halaman yang sudah termuat tetap tampil saat koneksi putus', async ({ page, context }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/Yandihan/)

  // Putuskan jaringan di browser: DOM yang sudah termuat tidak boleh
  // hilang/putih hanya karena koneksi putus sesudahnya.
  await context.setOffline(true)
  await expect(page.locator('h1').first()).toBeVisible()

  await context.setOffline(false)
  await page.reload()
  await expect(page).toHaveTitle(/Yandihan/)
})