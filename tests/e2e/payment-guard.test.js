// @ts-check
const { test, expect } = require('@playwright/test')

/**
 * Guard E2E untuk POST /api/payment tanpa sesi.
 *
 * Spec ini tidak menyentuh Xendit/Sub-account: request ditolak di
 * `requireStoreOwnership` sebelum invoice dibuat, jadi aman dijalankan
 * di CI dengan env placeholder selama server dev menyala.
 */
test('POST /api/payment tanpa sesi ditolak', async ({ request }) => {
  const response = await request.post('/api/payment', {
    data: {
      storeId: '00000000-0000-0000-0000-000000000000',
      planType: 'monthly',
    },
  })

  expect([401, 403]).toContain(response.status())
  const body = await response.json()
  expect(body.invoiceUrl).toBeUndefined()
  expect(body.orderId).toBeUndefined()
})

test('POST /api/payment add-on tanpa sesi juga ditolak', async ({ request }) => {
  const response = await request.post('/api/payment', {
    data: {
      storeId: '00000000-0000-0000-0000-000000000000',
      planType: 'on_table_addon',
    },
  })

  expect([401, 403]).toContain(response.status())
  const body = await response.json()
  expect(body.invoiceUrl).toBeUndefined()
  expect(body.orderId).toBeUndefined()
})
