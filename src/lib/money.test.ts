import { describe, expect, it } from 'vitest'
import { formatAmount, formatMoney, maskedCents, parseMoney, reaisToCents, splitInstallments } from './money'

describe('parseMoney', () => {
  it.each([
    ['45', 4500],
    ['45,9', 4590],
    ['45,90', 4590],
    ['1.234,56', 123456],
    ['R$ 1.234,56', 123456],
    ['45.90', 4590],
    ['1234', 123400],
    ['0,05', 5],
  ])('reads %s', (text, cents) => expect(parseMoney(text)).toBe(cents))

  it.each(['', 'abc', '1,234', '12,345', '1.23.4'])('refuses %s', (text) => expect(parseMoney(text)).toBeUndefined())
})

describe('formatting', () => {
  it('shows reais with comma', () => {
    expect(formatAmount(123456)).toBe('1.234,56')
    expect(formatMoney(4590).replace(/\s/g, ' ')).toBe('R$ 45,90')
  })
})

describe('maskedCents', () => {
  it('fills from the right', () => {
    expect(maskedCents('4')).toBe(4)
    expect(maskedCents('0,45')).toBe(45)
    expect(maskedCents('4,590')).toBe(4590)
    expect(maskedCents('')).toBe(0)
  })
})

describe('splitInstallments', () => {
  it('spreads the leftover cents over the first installments', () => {
    expect(splitInstallments(1000, 3)).toEqual([334, 333, 333])
    expect(splitInstallments(900, 3)).toEqual([300, 300, 300])
    expect(splitInstallments(500, 1)).toEqual([500])
  })
})

it('turns the old reais into exact cents', () => {
  expect(reaisToCents(45.9)).toBe(4590)
  expect(reaisToCents(0.1 + 0.2)).toBe(30)
})
