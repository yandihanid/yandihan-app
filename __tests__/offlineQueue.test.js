import { describe, expect, it } from 'vitest'
import {
  isNeedsReview,
  partitionQueue,
  syncCandidates,
  transitionAfterSync,
} from '@/app/c/[token]/offlineQueue'

const entries = [
  { clientTxId: 'a', receiptKey: '/receipts/a.jpg' },
  {
    clientTxId: 'b',
    receiptKey: '/receipts/b.jpg',
    blocked: true,
    syncError: 'Stok tidak cukup',
  },
  { clientTxId: 'c', receiptDataUrl: 'data:image/jpeg;base64,abc' },
]

describe('offline transaction queue transitions', () => {
  it('skips blocked entries during automatic retry', () => {
    expect(syncCandidates(entries).map((entry) => entry.clientTxId)).toEqual(['a', 'c'])
  })

  it('includes blocked entries during explicit retry without changing identity', () => {
    const candidates = syncCandidates(entries, { includeBlocked: true })
    expect(candidates.map((entry) => entry.clientTxId)).toEqual(['a', 'b', 'c'])
    expect(candidates[1]).toBe(entries[1])
  })

  it('removes only a successful entry', () => {
    const next = transitionAfterSync(entries, 'a', { type: 'success' })
    expect(next.map((entry) => entry.clientTxId)).toEqual(['b', 'c'])
    expect(next[0]).toBe(entries[1])
  })

  it('retains a rejected entry and receipt while blocking automatic retry', () => {
    const next = transitionAfterSync(entries, 'a', {
      type: 'rejected',
      error: 'Bukti pembayaran wajib.',
    })

    expect(next).toHaveLength(3)
    expect(next[0]).toMatchObject({
      clientTxId: 'a',
      receiptKey: '/receipts/a.jpg',
      blocked: true,
      syncError: 'Bukti pembayaran wajib.',
    })
  })

  it('leaves the current entry and remainder untouched after network ambiguity', () => {
    expect(transitionAfterSync(entries, 'a', { type: 'network' })).toBe(entries)
  })

  it('marks a stock conflict as needs-review with its server code, keeping the entry', () => {
    const next = transitionAfterSync(entries, 'a', {
      type: 'rejected',
      error: 'Stok "Kopi" tidak cukup (tersisa 0).',
      code: 'insufficient_stock',
      rejectedAt: 123,
    })

    expect(next).toHaveLength(3)
    expect(next[0]).toMatchObject({
      clientTxId: 'a',
      blocked: true,
      needsReview: true,
      syncError: 'Stok "Kopi" tidak cukup (tersisa 0).',
      syncErrorCode: 'insufficient_stock',
      rejectedAt: 123,
    })
    // Entry yang perlu ditinjau tidak ikut sync otomatis, tapi tetap bisa
    // dikirim manual setelah stok diperbaiki.
    expect(syncCandidates(next).map((e) => e.clientTxId)).toEqual(['c'])
    expect(syncCandidates(next, { includeBlocked: true }).map((e) => e.clientTxId)).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  it('partitions the queue into pending and needs-review, including legacy entries', () => {
    const { pending, review } = partitionQueue(entries)

    expect(pending.map((e) => e.clientTxId)).toEqual(['a', 'c'])
    // 'b' adalah entry lama: hanya blocked+syncError, belum needsReview.
    expect(review.map((e) => e.clientTxId)).toEqual(['b'])
    expect(review[0]).toBe(entries[1])
  })

  it('detects needs-review entries defensively', () => {
    expect(isNeedsReview({ blocked: true })).toBe(true)
    expect(isNeedsReview({ needsReview: true })).toBe(true)
    expect(isNeedsReview({})).toBe(false)
    expect(isNeedsReview(null)).toBe(false)
    expect(isNeedsReview(undefined)).toBe(false)
  })

  it('removes only the explicitly deleted entry', () => {
    const next = transitionAfterSync(entries, 'b', { type: 'delete' })
    expect(next.map((entry) => entry.clientTxId)).toEqual(['a', 'c'])
  })
})
