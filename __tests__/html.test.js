import { describe, expect, it } from 'vitest'

import { escapeHtml } from '@/lib/html'

describe('escapeHtml', () => {
  it('mengubah karakter HTML menjadi entitas', () => {
    expect(escapeHtml('<script>alert("x")</script>')).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'
    )
    expect(escapeHtml(`Teras & VIP 'A'`)).toBe(
      'Teras &amp; VIP &#39;A&#39;'
    )
  })

  it('menangani nilai kosong tanpa menulis "null" atau "undefined"', () => {
    expect(escapeHtml(null)).toBe('')
    expect(escapeHtml(undefined)).toBe('')
    expect(escapeHtml(0)).toBe('0')
  })

  it('tidak mengubah teks biasa', () => {
    expect(escapeHtml('Meja VIP - Teras')).toBe('Meja VIP - Teras')
  })
})
