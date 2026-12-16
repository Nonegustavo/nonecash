import { createContext } from 'react'

/** The sections of the app (--tone-* in index.css: NoneCash's yellow, the settings in grey). */
export type Tone = 'home' | 'expenses' | 'bills' | 'invest' | 'settings'

export const toneColor = (tone: Tone): string => `var(--tone-${tone})`

/**
 * The section a screen, card or sheet belongs to. Its controls (primary buttons, switches, links,
 * focus rings) take that section's color through `data-tone` (index.css); sheets render outside the
 * page, so they read it from here.
 */
export const ToneContext = createContext<Tone | undefined>(undefined)
