import { describe, expect, it } from 'vitest'
import { parseBatteryStatus } from './battery'

describe('parseBatteryStatus', () => {
  it('reads what the phone says', () => {
    expect(parseBatteryStatus({ unrestricted: false, xiaomi: true })).toEqual({ unrestricted: false, xiaomi: true })
    expect(parseBatteryStatus({ unrestricted: true, xiaomi: false })).toEqual({ unrestricted: true, xiaomi: false })
  })

  it('takes a phone that says nothing of its maker as not a Xiaomi', () => {
    expect(parseBatteryStatus({ unrestricted: true })).toEqual({ unrestricted: true, xiaomi: false })
  })

  it('knows nothing when the answer is not the expected one', () => {
    expect(parseBatteryStatus(undefined)).toBeUndefined()
    expect(parseBatteryStatus({})).toBeUndefined()
    expect(parseBatteryStatus({ unrestricted: 'sim' })).toBeUndefined()
  })
})
