import { describe, expect, it } from 'vitest'
import { dayOfMonth, invoiceMonth, monthLabel, shiftMonth } from './months'

describe('months', () => {
  it('shifts across years', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2027-01', -1)).toBe('2026-12')
    expect(shiftMonth('2026-05', 14)).toBe('2027-07')
  })

  it('clamps to the month length', () => {
    expect(dayOfMonth('2027-02', 31)).toBe('2027-02-28')
    expect(dayOfMonth('2028-02', 31)).toBe('2028-02-29')
  })

  it('names the month', () => expect(monthLabel('2026-12')).toBe('dezembro de 2026'))
})

describe('invoiceMonth', () => {
  const card = { closingDay: 3, paymentDay: 10 }
  it('keeps purchases up to the closing day in that month', () => {
    expect(invoiceMonth('2026-12-03', card)).toBe('2026-12')
    expect(invoiceMonth('2026-12-04', card)).toBe('2027-01')
  })
  it('pays the month after when the payment day comes before the closing day', () => {
    const late = { closingDay: 25, paymentDay: 5 }
    expect(invoiceMonth('2026-12-20', late)).toBe('2027-01')
    expect(invoiceMonth('2026-12-26', late)).toBe('2027-02')
  })
})
