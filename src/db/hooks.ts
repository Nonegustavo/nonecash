import { useLiveQuery } from 'dexie-react-hooks'
import { alive } from './repo'
import { DEFAULT_SETTINGS, SETTINGS_ID, db } from './schema'
import type { Bank, Bill, BillPayment, Card, Category, Goal, Pending, Product, ProductBalance, Rule, Settings, Theme } from './types'

const fallbackSettings: Settings = { id: SETTINGS_ID, ...DEFAULT_SETTINGS, updatedAt: 0, deleted: 0, dirty: 0 }

/** The settings; the defaults while they load. */
export function useSettings(): Settings {
  return useLiveQuery(() => db.settings.get(SETTINGS_ID), []) ?? fallbackSettings
}

/**
 * The theme chosen in the settings; undefined while they load (unlike useSettings, no default meanwhile:
 * the theme index.html already set stays until the stored one is known).
 */
export const useThemeSetting = (): Theme | undefined =>
  useLiveQuery(async () => (await db.settings.get(SETTINGS_ID))?.theme ?? DEFAULT_SETTINGS.theme, [])

const byOrder = (a: Category, b: Category) => a.order - b.order || a.name.localeCompare(b.name, 'pt-BR')

/** The categories in use (not deleted), in their order; undefined while loading. */
export const useCategories = (): Category[] | undefined =>
  useLiveQuery(async () => alive(await db.categories.toArray()).sort(byOrder), [])

export const useCards = (): Card[] | undefined =>
  useLiveQuery(async () => alive(await db.cards.toArray()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [])

export const useRules = (): Rule[] | undefined => useLiveQuery(async () => alive(await db.rules.toArray()), [])

const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, 'pt-BR')

export const useBills = (): Bill[] | undefined => useLiveQuery(async () => alive(await db.bills.toArray()).sort(byName), [])

/** Every bill payment, the deleted ones too (a deleted one is a payment taken back). */
export const useBillPayments = (): BillPayment[] | undefined => useLiveQuery(() => db.billPayments.toArray(), [])

export const useBanks = (): Bank[] | undefined => useLiveQuery(async () => alive(await db.banks.toArray()).sort(byName), [])

export const useProducts = (): Product[] | undefined => useLiveQuery(async () => alive(await db.products.toArray()).sort(byName), [])

export const useProductBalances = (): ProductBalance[] | undefined =>
  useLiveQuery(async () => alive(await db.productBalances.orderBy('date').toArray()), [])

export const useGoals = (): Goal[] | undefined => useLiveQuery(async () => alive(await db.goals.toArray()).sort(byName), [])

export const usePending = (): Pending[] | undefined =>
  useLiveQuery(async () => alive(await db.pending.toArray()).sort((a, b) => b.date.localeCompare(a.date)), [])
