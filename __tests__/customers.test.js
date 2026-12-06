import { describe, expect, it } from 'vitest'

import { sanitizeCustomerSearch } from '@/lib/customers'

describe('customer search filter', () => {
  it('keeps normal names and phone characters', () => {
    expect(sanitizeCustomerSearch('Budi Santoso')).toBe('Budi Santoso')
    expect(sanitizeCustomerSearch('+62 812-3456.7890')).toBe('+62 812-3456.7890')
  })

  it('removes PostgREST filter syntax characters', () => {
    expect(sanitizeCustomerSearch('Budi, (admin)%_*')).toBe('Budi admin')
  })

  it('trims and limits the query length', () => {
    expect(sanitizeCustomerSearch('   Budi   Santoso  ')).toBe('Budi Santoso')
    expect(sanitizeCustomerSearch('a'.repeat(200))).toHaveLength(80)
  })
})
