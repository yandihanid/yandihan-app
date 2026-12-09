import { describe, expect, it, vi } from 'vitest'
import {
  CASHIER_DEVICE_STORAGE_KEY,
  getOrCreateCashierDeviceId,
} from '@/app/c/[token]/deviceId'

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    map,
    getItem: vi.fn((key) => (map.has(key) ? map.get(key) : null)),
    setItem: vi.fn((key, value) => map.set(key, value)),
  }
}

describe('getOrCreateCashierDeviceId', () => {
  it('creates an id once and keeps returning the same device id', () => {
    const storage = fakeStorage()

    const first = getOrCreateCashierDeviceId(storage)
    const second = getOrCreateCashierDeviceId(storage)

    expect(first).toMatch(/^[0-9a-f-]{36}$/)
    expect(second).toBe(first)
    expect(storage.map.get(CASHIER_DEVICE_STORAGE_KEY)).toBe(first)
    expect(storage.setItem).toHaveBeenCalledOnce()
  })

  it('reuses a valid stored device id', () => {
    const storage = fakeStorage({ [CASHIER_DEVICE_STORAGE_KEY]: 'device-stored-1' })

    expect(getOrCreateCashierDeviceId(storage)).toBe('device-stored-1')
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it('replaces a malformed stored value', () => {
    const storage = fakeStorage({ [CASHIER_DEVICE_STORAGE_KEY]: 'x' })

    const deviceId = getOrCreateCashierDeviceId(storage)

    expect(deviceId).not.toBe('x')
    expect(storage.map.get(CASHIER_DEVICE_STORAGE_KEY)).toBe(deviceId)
  })

  it('still returns an id when storage is unavailable', () => {
    const storage = {
      getItem: vi.fn(() => {
        throw new Error('blocked')
      }),
      setItem: vi.fn(() => {
        throw new Error('blocked')
      }),
    }

    expect(getOrCreateCashierDeviceId(storage)).toMatch(/^[0-9a-f-]{36}$/)
  })
})
