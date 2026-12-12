import { describe, expect, it } from 'vitest'
import { invoiceDates, invoiceState, openInvoice } from './logic'

describe('card invoices', () => {
  const sameMonth = { closingDay: 3, paymentDay: 10 }
  const nextMonth = { closingDay: 25, paymentDay: 5 }
  it('dates an invoice by its payment month', () => {
    expect(invoiceDates(sameMonth, '2027-01')).toEqual({ closing: '2027-01-03', due: '2027-01-10' })
    expect(invoiceDates(nextMonth, '2027-01')).toEqual({ closing: '2026-12-25', due: '2027-01-05' })
  })
  it('finds the open invoice and the state', () => {
    expect(openInvoice(sameMonth, '2026-12-12')).toBe('2027-01')
    expect(openInvoice(nextMonth, '2026-12-12')).toBe('2027-01')
    expect(invoiceState(nextMonth, '2027-01', '2026-12-12')).toBe('open')
    expect(invoiceState(nextMonth, '2027-01', '2026-12-28')).toBe('closed')
    expect(invoiceState(sameMonth, '2026-12', '2026-12-12')).toBe('past')
  })
})
