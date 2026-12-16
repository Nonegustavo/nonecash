import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core'
import type { Theme } from '../db/types'

/** What the screen actually shows: the choice, with 'system' settled by the device. */
export type ResolvedTheme = 'light' | 'dark'

/**
 * Where the last choice is kept on this device, for index.html's little script to set the theme before
 * the app draws (no dark flash on a light phone, nor the other way round). Same key there.
 */
export const THEME_KEY = 'nonecash:theme'

const LIGHT_QUERY = '(prefers-color-scheme: light)'

export const resolveTheme = (theme: Theme | undefined, prefersLight: boolean): ResolvedTheme =>
  theme === 'light' || theme === 'dark' ? theme : prefersLight ? 'light' : 'dark'

/** A stored value read back: anything but 'light' or 'dark' follows the device. */
export const parseTheme = (value: unknown): Theme => (value === 'light' || value === 'dark' ? value : 'system')

/** The browser's bar color (the page's own grey) and the color scheme of each theme. */
export const themeLook = (resolved: ResolvedTheme): { themeColor: string; colorScheme: ResolvedTheme } =>
  resolved === 'light' ? { themeColor: '#f4f3ef', colorScheme: 'light' } : { themeColor: '#15161a', colorScheme: 'dark' }

let chosen: Theme = 'system'
let media: MediaQueryList | undefined
let painted: ResolvedTheme | undefined

function paint() {
  const resolved = resolveTheme(chosen, media?.matches ?? false)
  const root = document.documentElement
  root.dataset.theme = resolved
  const look = themeLook(resolved)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', look.themeColor)
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', look.colorScheme)
  if (painted === resolved) return
  painted = resolved
  // In the Android app, the status and navigation bars' icons: dark on the light paper, light on the
  // graphite. SystemBars is in Capacitor's core (already in the installed APK); nothing else depends on it.
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('SystemBars')) {
    SystemBars.setStyle({ style: resolved === 'light' ? SystemBarsStyle.Light : SystemBarsStyle.Dark }).catch(() => {})
  }
}

/**
 * Shows the theme chosen in the settings and keeps it on this device for the next opening. With
 * 'system', it follows the device, also when the device changes while the app is open.
 */
export function applyTheme(theme: Theme): void {
  chosen = parseTheme(theme)
  try {
    localStorage.setItem(THEME_KEY, chosen)
  } catch {
    // Storage refused (private mode): the theme still shows; the next opening follows the device first.
  }
  if (!media && typeof matchMedia === 'function') {
    media = matchMedia(LIGHT_QUERY)
    // Read again on each change; a fixed choice ignores it.
    media.addEventListener('change', paint)
  }
  paint()
}
