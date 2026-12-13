import { describe, expect, it } from 'vitest'
import { businessDayOnOrBefore, isBusinessDay, nationalHolidays, nthBusinessDay } from './businessDays'

describe('business days', () => {
  it('knows Sexta-feira Santa and the fixed holidays', () => {
    expect(nationalHolidays(2027).has('2027-03-26')).toBe(true)
    expect(nationalHolidays(2026).has('2026-04-03')).toBe(true)
    expect(isBusinessDay('2026-12-25')).toBe(false)
    expect(isBusinessDay('2026-12-12')).toBe(false)
    expect(isBusinessDay('2026-12-14')).toBe(true)
  })
  it('counts the n-th business day of a month', () => {
    // January 2027: the 1st is a holiday (Friday), so the 5th business day is the 8th.
    expect(nthBusinessDay('2027-01', 5)).toBe('2027-01-08')
    expect(nthBusinessDay('2026-12', 1)).toBe('2026-12-01')
    expect(nthBusinessDay('2026-12', 40)).toBe('2026-12-31')
  })
  it('goes back to the last business day', () => {
    expect(businessDayOnOrBefore('2026-12-14')).toBe('2026-12-14')
    expect(businessDayOnOrBefore('2026-12-13')).toBe('2026-12-11')
    // Christmas on a Saturday, then Sunday: back to Friday the 24th.
    expect(businessDayOnOrBefore('2027-12-26')).toBe('2027-12-24')
    expect(businessDayOnOrBefore('2027-01-03')).toBe('2026-12-31')
  })
})
