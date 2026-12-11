import type { Cents } from '../db/types'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** 4590 -> "R$ 45,90" (with the narrow space Intl puts after "R$"). */
export const formatMoney = (cents: Cents): string => brl.format(cents / 100)

/** 4590 -> "45,90": for a field, without the currency. */
export const formatAmount = (cents: Cents): string =>
  (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * What was typed in a money field, in cents. Takes "45", "45,9", "45,90", "1.234,56", "R$ 1.234,56" and
 * "45.90" (a dot before exactly one or two digits at the end is a decimal point). Undefined when it isn't a
 * value.
 */
export function parseMoney(input: string): Cents | undefined {
  let text = input.replace(/R\$|\s/g, '')
  if (!text) return undefined
  const negative = text.startsWith('-')
  if (negative) text = text.slice(1)
  if (/^\d+(\.\d{1,2})$/.test(text)) text = text.replace('.', ',')
  if (!/^\d{1,3}(\.?\d{3})*(,\d{0,2})?$|^\d+(,\d{0,2})?$/.test(text)) return undefined
  const [whole, fraction = ''] = text.replace(/\./g, '').split(',')
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return negative ? -cents : cents
}

/**
 * The field's mask that fills from the right, as banking apps do: typing 4, 5, 9, 0 shows 0,04 → 0,45 →
 * 4,59 → 45,90. Takes whatever the field holds now and returns the cents it means.
 */
export function maskedCents(input: string): Cents {
  const digits = input.replace(/\D/g, '').replace(/^0+/, '').slice(0, 12)
  return digits ? Number(digits) : 0
}

/** Splits a total into `n` installments of whole cents, the first ones taking the leftover cents. */
export function splitInstallments(total: Cents, n: number): Cents[] {
  const count = Math.max(1, Math.floor(n))
  const base = Math.floor(total / count)
  const rest = total - base * count
  return Array.from({ length: count }, (_, i) => base + (i < rest ? 1 : 0))
}

/** Reais as the old app stored them (45.9) to cents, without float noise (45.9 * 100 = 4589.999…). */
export const reaisToCents = (reais: number): Cents => Math.round(reais * 100)
