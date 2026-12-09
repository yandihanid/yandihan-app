import { describe, expect, it } from 'vitest'
import { csvCell, csvRowsToText } from '@/lib/csv'

describe('csvCell', () => {
  it('memberi apostrof pada sel yang diawali karakter formula', () => {
    expect(csvCell('=2+2')).toBe(`"'=2+2"`)
    expect(csvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`)
    expect(csvCell('+cmd')).toBe(`"'+cmd"`)
  })

  it('tetap aman untuk sel yang diawali spasi lalu karakter formula', () => {
    // Excel/Sheets membuang spasi awal sebelum membaca formula, jadi
    // "  =2+2" sama berbahayanya dengan "=2+2".
    expect(csvCell('   =2+2')).toBe(`"'   =2+2"`)
    expect(csvCell('\t@SUM(A1)')).toBe(`"'\t@SUM(A1)"`)
  })

  it('tidak memberi apostrof pada angka negatif yang dikirim sebagai number', () => {
    expect(csvCell(-5000)).toBe('"-5000"')
  })

  it('mengutip sel biasa dan meng-escape tanda kutip', () => {
    expect(csvCell('halo')).toBe('"halo"')
    expect(csvCell('dia "bilang"')).toBe('"dia ""bilang"""')
    expect(csvCell(null)).toBe('""')
  })
})

describe('csvRowsToText', () => {
  it('menulis BOM, CRLF, dan baris terakhir kosong', () => {
    const text = csvRowsToText([['a', 'b'], ['c', 'd']])
    expect(text.startsWith('\uFEFF')).toBe(true)
    expect(text).toContain('"a","b"\r\n')
    expect(text.endsWith('\r\n')).toBe(true)
  })
})
