import type { DayKey } from '../lib/dates'

export type { DayKey }

/** 'AAAA-MM': a month, the invoice a card purchase is paid in, a bill's month. */
export type MonthKey = string

/** Money is always whole cents (R$ 45,90 = 4590): never a float of reais. */
export type Cents = number

export interface Synced {
  id: string
  /** Client timestamp (ms) of the last change; the newest change wins on sync. */
  updatedAt: number
  deleted: 0 | 1
  /** 1 while the change hasn't reached the server. */
  dirty: 0 | 1
}

export type Theme = 'system' | 'light' | 'dark'

/** When something falls in a month: a day of the month, or the n-th business day (quinto dia útil). */
export type DueRule = { kind: 'day'; day: number } | { kind: 'businessDay'; n: number }

/** One payment of the salary in the month: what comes and on which day. */
export interface Payday {
  id: string
  /** What falls in the account (0 or missing: only the day matters). */
  amountCents?: Cents
  rule: DueRule
  /** A day of the month that isn't a business day (weekend, national holiday) moves back to the business day before it. */
  previousBusinessDay?: boolean
}

/** Which reminders the Android app shows; each is on until turned off. */
export interface NotifySettings {
  bills?: boolean
  maturities?: boolean
  limits?: boolean
}

/**
 * One block of the home's dashboard, in the order it shows (features/home/dashboard.ts reads it). Kept
 * as plain strings: a block that a newer version of the app knows stays stored, even where this one
 * doesn't show it.
 */
export interface DashboardBlockSetting {
  kind: string
  /** 'p', 'm' or 'g'. */
  size: string
}

export interface Settings extends Synced {
  /** CDI per year, in percent (13.65 = 13,65 % a.a.). */
  cdiAnnual?: number
  theme: Theme
  /** Old single salary: read only when `paydays` is missing (see `paydaysOf`). */
  netSalaryCents?: Cents
  hoursPerWeek?: number
  /** The FGC's guarantee per person and conglomerate (R$ 250 mil). */
  fgcLimitCents: Cents
  defaultCardId?: string
  /** Old single payday: read only when `paydays` is missing (see `paydaysOf`). */
  payday?: DueRule
  /** The salary's payments in a month (dia 5 and dia 15, each with its amount). */
  paydays?: Payday[]
  /** Hide the money on Início until a tap shows it. */
  hideValues?: boolean
  notify?: NotifySettings
  /** The blocks of the home's dashboard, in order; missing: the default dashboard. */
  dashboard?: DashboardBlockSetting[]
}

export interface Bank extends Synced {
  name: string
  color: string
  /** Banks of one group share the FGC limit (e.g. two banks of the same conglomerate). */
  conglomerate?: string
}

export interface Card extends Synced {
  name: string
  bankId?: string
  /** Day of the month the invoice closes: a purchase after it goes to the next invoice. */
  closingDay: number
  /** Day of the month the invoice is paid. */
  paymentDay: number
  color: string
}

export interface Category extends Synced {
  name: string
  emoji: string
  monthlyLimitCents?: Cents
  order: number
}

export type PaymentMethod = 'pix' | 'debit' | 'credit' | 'cash' | 'boleto'

export type ExpenseSource = 'manual' | 'notification' | 'statement' | 'claude' | 'import'

/** One installment of a card purchase bought in parts: all of them share `groupId`. */
export interface Installment {
  n: number
  total: number
  groupId: string
}

/**
 * One expense. A purchase in installments is one row per installment, each with its own invoice,
 * so a month's total is the sum of its rows.
 */
export interface Expense extends Synced {
  /** The day of the purchase. */
  date: DayKey
  amountCents: Cents
  description: string
  categoryId?: string
  method: PaymentMethod
  cardId?: string
  /** Credit only: the invoice (its payment month) this row is paid in. */
  invoiceMonth?: MonthKey
  installment?: Installment
  source: ExpenseSource
}

/** An expense that came in (a notification, a statement line) and waits to be confirmed. */
export interface Pending extends Synced {
  date: DayKey
  amountCents: Cents
  description: string
  method?: PaymentMethod
  cardId?: string
  source: ExpenseSource
  /** The text it was read from, to show next to it. */
  raw?: string
}

/** "When the description contains this text, the category is that one." */
export interface Rule extends Synced {
  /** Lowercase text without accents, matched anywhere in the description. */
  pattern: string
  categoryId: string
}

export type Recurrence = { freq: 'monthly'; interval: number; dayOfMonth: number } | { freq: 'weekly'; interval: number }

/** A recurring expense (rent, a subscription): one occurrence per period from `start`. */
export interface Bill extends Synced {
  name: string
  amountCents: Cents
  categoryId?: string
  method: PaymentMethod
  cardId?: string
  recurrence: Recurrence
  start: DayKey
  /** Last day it may occur, inclusive. */
  end?: DayKey
  /** How many times it occurs, at most. */
  count?: number
  /** Monthly only: due on this business day of the month instead of `recurrence.dayOfMonth`. */
  businessDay?: number
  /** The amount changes every month (power, water): the one here is an estimate. */
  estimated?: boolean
  /** Paid by itself (débito automático, or a charge on the card): counted as paid on its day. */
  autoDebit?: boolean
}

/** A bill paid for one month: id is `${billId}:${month}`. */
export interface BillPayment extends Synced {
  billId: string
  month: MonthKey
  paidOn: DayKey
  amountCents: Cents
}

export interface Income extends Synced {
  date: DayKey
  amountCents: Cents
  description: string
}

/** An investment (a CDB, an LCI…) at a bank. */
export interface Product extends Synced {
  bankId?: string
  name: string
  /** Percent of the CDI it pays (110 = 110 % do CDI). */
  cdiRate?: number
  /** Percent of the CDI above `maxInvestmentCents`, when it pays less above a limit. */
  cdiRateAbove?: number
  maxInvestmentCents?: Cents
  maturityMonths?: number
  maturityDate?: DayKey
  dailyLiquidity: boolean
  acceptsContributions: boolean
}

/** A product's balance on a day: id is `${productId}:${date}`. */
export interface ProductBalance extends Synced {
  productId: string
  date: DayKey
  balanceCents: Cents
}

/** A card's invoice as the bank closed it, to check against the expenses: id is `${cardId}:${month}`. */
export interface Statement extends Synced {
  cardId: string
  month: MonthKey
  totalCents: Cents
}

export interface Goal extends Synced {
  name: string
  targetCents: Cents
  /** Day it should be reached. */
  by?: DayKey
  /** Investments whose balances count toward it. */
  productIds?: string[]
  /** Saved so far, typed by hand, when no investment is linked. */
  savedCents?: Cents
}
