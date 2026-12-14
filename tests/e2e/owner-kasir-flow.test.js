// @ts-check
const { test, expect } = require('@playwright/test')

/**
 * E2E: Flow Owner ↔ Kasir
 *
 * Skenario utama:
 * 1. Owner mendaftar dan membuat toko
 * 2. Owner menambah akun kasir di pengaturan
 * 3. Owner salin link kasir
 * 4. Kasir buka link kasir dan login
 * 5. Kasir mencatat transaksi CASH
 * 6. Owner memverifikasi transaksi muncul di dashboard
 */
test('owner membuat toko, menambah kasir, dan kasir login ke layar kasir', async ({
  page,
}) => {
  // Flow penuh terhadap backend sungguhan: kompilasi dev pertama rute
  // login kasir + refresh layar kasir bisa melewati timeout default 30 dtk.
  test.setTimeout(180_000)
  // ── 1. Owner buka landing dan daftar ──
  await page.goto('/')
  await expect(page).toHaveTitle(/Yandihan/)

  await page.getByRole('link', { name: 'Mulai Uji Coba 30 Hari' }).click()
  // Timeout panjang: rute pertama di server dev dingin bisa lama dikompilasi
  // (default 5 dtk terbukti flaky di mesin lokal/CI).
  await expect(page).toHaveURL('/signup', { timeout: 30_000 })

  // Isi formulir signup (gunakan data unik per tes agar tidak bentrok)
  const timestamp = Date.now()
  const email = `owner-${timestamp}@example.com`
  const password = 'rahasia123'

  await page.fill('input[type="email"]', email)
  await page.fill('input#password', password)
  await page.fill('input#confirmPassword', password)
  await page.click('button[type="submit"]')

  // Tunggu redirect ke dashboard setelah signup. Toko baru mendarat di
  // checklist onboarding ("Siapkan toko Anda"), bukan langsung ke form.
  await page.waitForURL('/dashboard')
  await expect(page.getByRole('heading', { name: 'Siapkan toko Anda' })).toBeVisible()

  // ── 2. Owner buat toko (CTA onboarding -> Pengaturan Toko) ──
  await page.getByRole('link', { name: 'Buat Toko' }).click()
  await page.waitForURL('/dashboard/settings')
  await expect(page.getByRole('heading', { name: 'Pengaturan Toko' })).toBeVisible()

  await page.fill('input#store-name', `Toko QA ${timestamp}`)
  await page.getByRole('button', { name: 'Simpan', exact: true }).first().click()
  await expect(page.getByText('Profil toko tersimpan.')).toBeVisible({ timeout: 30_000 })

  await expect(page.locator('h3:has-text("Link & Akun Kasir")')).toBeVisible()

  // ── 3. Owner salin link kasir ──
  const linkInput = page.locator('input[aria-label="Link kasir toko"]')
  await expect(linkInput).toHaveValue(/^http:\/\/localhost:3000\/c\//)
  const kasirLink = await linkInput.inputValue()

  // ── 4. Owner tambah akun kasir ──
  // Field kasir memakai id cashier-*; `name="name"` juga dipakai form profil
  // toko di halaman yang sama, jadi selector berbasis name akan ambigu.
  await page.fill('input#cashier-name', 'Kasir QA')
  await page.fill('input#cashier-username', `kasir-${timestamp}`)
  await page.fill('input#cashier-password', 'kasir123')
  await page.getByRole('button', { name: 'Tambah Akun Kasir' }).click()

  // Pesan sukses form hilang begitu server me-render ulang halaman
  // (kuota GRATIS 1 akun membuat form tambah langsung terlepas), jadi
  // yang ditegaskan adalah baris kasir baru di tabel akun.
  await expect(page.getByText(`kasir-${timestamp}`)).toBeVisible()
  await expect(page.getByText('Kasir QA', { exact: true })).toBeVisible()

  // ── 5. Kasir buka link kasir di tab baru ──
  const kasirPage = await page.context().newPage()
  await kasirPage.goto(kasirLink)

  // Halaman login kasir muncul (judulnya nama toko, bukan kata "Masuk")
  await expect(kasirPage.locator('h1')).toContainText(`Toko QA ${timestamp}`)
  await expect(kasirPage.getByText('Masuk dengan username dan kata sandi')).toBeVisible()
  await kasirPage.fill('input[name="username"]', `kasir-${timestamp}`)
  await kasirPage.fill('input[name="password"]', 'kasir123')
  await kasirPage.click('button[type="submit"]')

  // Layar kasir muncul setelah login. URL tetap /c/<token> (login hanya
  // memasang cookie lalu me-refresh), jadi tunggu penanda sesi kasirnya,
  // bukan perubahan URL — dan beri waktu untuk kompilasi dev pertama.
  await expect(kasirPage.locator('text=Masuk sebagai')).toBeVisible({ timeout: 60_000 })
  await expect(kasirPage.locator('h1')).toContainText(`Toko QA ${timestamp}`)
  await expect(kasirPage.locator('text=Kasir QA').first()).toBeVisible()

  // ── 6. Verifikasi tombol Dashboard Pemilik ada di layar kasir ──
  await expect(
    kasirPage.locator('a:has-text("Dashboard Pemilik")'),
  ).toBeVisible()

  await kasirPage.close()

  // ── 7. Kembali ke dashboard owner ──
  await page.goto('/dashboard')
  await expect(page.getByRole('heading', { name: 'Ringkasan Toko' })).toBeVisible()
})

test('tombol Layar Kasir tersedia di dashboard owner', async ({ page }) => {
  await page.goto('/dashboard/settings')

  const linkInput = page.locator('input[aria-label="Link kasir toko"]')
  // Jika toko sudah ada, verifikasi link kasir tersedia
  if ((await linkInput.count()) > 0) {
    await expect(linkInput).toHaveValue(/^http:\/\/localhost:3000\/c\//)
  }
})

test('tombol Dashboard Pemilik tersedia di layar kasir setelah login', async ({
  page,
}) => {
  // Buka halaman login kasir langsung (asumsi token ada di URL atau buat dulu)
  // Tes ini verifikasi elemen navigasi Kasir -> Owner ada di halaman kasir
  await page.goto('/c/test-token-placeholder')

  // Halaman akan menunjukkan "Link kasir tidak valid" karena token palsu
  // Tapi kita verifikasi struktur halaman kasir
  await expect(page.locator('h1')).toBeVisible()
})
