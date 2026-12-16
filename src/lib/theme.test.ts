import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseTheme, resolveTheme, THEME_KEY, themeLook } from './theme'

describe('resolveTheme', () => {
  it('keeps a fixed choice, whatever the device says', () => {
    expect(resolveTheme('light', false)).toBe('light')
    expect(resolveTheme('dark', true)).toBe('dark')
  })

  it('follows the device on Sistema', () => {
    expect(resolveTheme('system', true)).toBe('light')
    expect(resolveTheme('system', false)).toBe('dark')
    expect(resolveTheme(undefined, true)).toBe('light')
  })
})

describe('parseTheme', () => {
  it.each([
    ['light', 'light'],
    ['dark', 'dark'],
    ['system', 'system'],
    [null, 'system'],
    ['sepia', 'system'],
  ])('reads %s as %s', (value, theme) => expect(parseTheme(value)).toBe(theme))
})

describe('themeLook', () => {
  it("gives the browser's bar the page's grey", () => {
    expect(themeLook('dark')).toEqual({ themeColor: '#15161a', colorScheme: 'dark' })
    expect(themeLook('light')).toEqual({ themeColor: '#f4f3ef', colorScheme: 'light' })
  })
})

describe('applyTheme', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  /** Just enough of a page: <html>, the two meta tags, storage and the device's preference. */
  function page(prefersLight: boolean) {
    const meta = { 'theme-color': '#15161a', 'color-scheme': 'dark' } as Record<string, string>
    const stored = new Map<string, string>()
    const listeners: (() => void)[] = []
    const media = {
      matches: prefersLight,
      addEventListener: (_: string, listener: () => void) => listeners.push(listener),
    }
    const root = { dataset: {} as Record<string, string> }
    vi.stubGlobal('document', {
      documentElement: root,
      querySelector: (selector: string) => {
        const name = /name="([^"]+)"/.exec(selector)?.[1] ?? ''
        return { setAttribute: (_: string, value: string) => (meta[name] = value) }
      },
    })
    vi.stubGlobal('localStorage', { setItem: (key: string, value: string) => stored.set(key, value) })
    vi.stubGlobal('matchMedia', () => media)
    const deviceChanges = (light: boolean) => {
      media.matches = light
      for (const listener of listeners) listener()
    }
    return { root, meta, stored, deviceChanges }
  }

  it('shows the choice, keeps it and follows the device on Sistema', async () => {
    const { root, meta, stored, deviceChanges } = page(false)
    const { applyTheme } = await import('./theme')

    applyTheme('light')
    expect(root.dataset.theme).toBe('light')
    expect(meta).toEqual({ 'theme-color': '#f4f3ef', 'color-scheme': 'light' })
    expect(stored.get(THEME_KEY)).toBe('light')

    applyTheme('system')
    expect(root.dataset.theme).toBe('dark')
    expect(stored.get(THEME_KEY)).toBe('system')
    deviceChanges(true)
    expect(root.dataset.theme).toBe('light')
    expect(meta['theme-color']).toBe('#f4f3ef')

    // A fixed choice doesn't move with the device.
    applyTheme('dark')
    deviceChanges(false)
    deviceChanges(true)
    expect(root.dataset.theme).toBe('dark')
  })
})
