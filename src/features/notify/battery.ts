import { Capacitor, registerPlugin } from '@capacitor/core'
import { useSyncExternalStore } from 'react'

/**
 * What the phone does to the app to save battery (BatterySaverPlugin.kt). A phone that holds the app back
 * holds its alarms too, exact ones included: on a Xiaomi a reminder set for 9h comes hours later.
 */
export interface BatteryStatus {
  /** Android leaves the app out of its battery saving. */
  unrestricted: boolean
  /** A Xiaomi (HyperOS), which has its own Início automático and Economia de bateria besides. */
  xiaomi: boolean
}

interface BatterySaverPlugin {
  status(): Promise<BatteryStatus>
  /** Android's own question; answers once it is closed, with what the phone says then. */
  ask(): Promise<BatteryStatus>
  openAppSettings(): Promise<void>
}

const BatterySaver = registerPlugin<BatterySaverPlugin>('BatterySaver')

/** Only in an APK that has the plugin: in an older one nothing is known, and nothing is shown. */
const supported = (): boolean => Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('BatterySaver')

/** What the plugin answered, when it is what the interface says (an APK may answer something else one day). */
export function parseBatteryStatus(value: unknown): BatteryStatus | undefined {
  if (!value || typeof value !== 'object') return undefined
  const { unrestricted, xiaomi } = value as Record<string, unknown>
  if (typeof unrestricted !== 'boolean') return undefined
  return { unrestricted, xiaomi: xiaomi === true }
}

let status: BatteryStatus | undefined
const listeners = new Set<() => void>()
function setStatus(next: BatteryStatus | undefined) {
  status = next
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Undefined outside the Android app, in an APK without the plugin, and until the phone answers. */
export const useBatteryStatus = (): BatteryStatus | undefined => useSyncExternalStore(subscribe, () => status)

/** Asks the phone how things stand now. */
export async function refreshBattery(): Promise<void> {
  if (!supported()) return
  setStatus(parseBatteryStatus(await BatterySaver.status().catch(() => undefined)))
}

/** Opens Android's question about leaving the app out of the battery saving. */
export async function askBattery(): Promise<void> {
  if (!supported()) return
  const answer = parseBatteryStatus(await BatterySaver.ask().catch(() => undefined))
  if (answer) setStatus(answer)
  else await refreshBattery()
}

/** Opens the app's page in the phone's settings. */
export async function openAppSettings(): Promise<void> {
  if (supported()) await BatterySaver.openAppSettings().catch(() => undefined)
}

/**
 * Keeps the status fresh while a screen shows it: read now, and again each time the app comes back (the
 * choice is made in the phone's settings, outside the app). Returns the way to stop.
 */
export function watchBattery(): () => void {
  const refresh = () => {
    if (document.visibilityState === 'visible') void refreshBattery()
  }
  refresh()
  document.addEventListener('visibilitychange', refresh)
  window.addEventListener('focus', refresh)
  return () => {
    document.removeEventListener('visibilitychange', refresh)
    window.removeEventListener('focus', refresh)
  }
}
