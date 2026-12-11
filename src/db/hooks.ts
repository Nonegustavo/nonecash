import { useLiveQuery } from 'dexie-react-hooks'
import { alive } from './repo'
import { DEFAULT_SETTINGS, SETTINGS_ID, db } from './schema'
import type { Card, Category, Rule, Settings } from './types'

const fallbackSettings: Settings = { id: SETTINGS_ID, ...DEFAULT_SETTINGS, updatedAt: 0, deleted: 0, dirty: 0 }

/** The settings; the defaults while they load. */
export function useSettings(): Settings {
  return useLiveQuery(() => db.settings.get(SETTINGS_ID), []) ?? fallbackSettings
}

const byOrder = (a: Category, b: Category) => a.order - b.order || a.name.localeCompare(b.name, 'pt-BR')

/** The categories in use (not deleted), in their order; undefined while loading. */
export const useCategories = (): Category[] | undefined =>
  useLiveQuery(async () => alive(await db.categories.toArray()).sort(byOrder), [])

export const useCards = (): Card[] | undefined =>
  useLiveQuery(async () => alive(await db.cards.toArray()).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), [])

export const useRules = (): Rule[] | undefined => useLiveQuery(async () => alive(await db.rules.toArray()), [])
