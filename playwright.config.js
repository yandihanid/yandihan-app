// @ts-check
const { defineConfig, devices } = require('@playwright/test')

/**
 * Konfigurasi Playwright untuk E2E test Yandihan Kasir.
 * Tes ini menguji flow kritis: Owner daftar -> buat toko -> tambah kasir ->
 * buka layar kasir -> login kasir -> transaksi -> lihat di dashboard.
 */
module.exports = defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: 'html',

  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    // Layar kasir dipakai di HP Android kasir — smoke test harus jalan di
    // viewport mobile juga, bukan hanya desktop.
    {
      name: 'mobile-chrome',
      use: { ...devices['Pixel 7'] },
    },
    // Tablet (layar dapur/KDS sering tablet): emulasi viewport Chromium,
    // bukan WebKit, supaya CI cukup memasang satu engine browser.
    {
      name: 'tablet-chromium',
      use: {
        viewport: { width: 834, height: 1112 },
        isMobile: false,
        hasTouch: true,
      },
    },
  ],

  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120 * 1000,
  },
})
