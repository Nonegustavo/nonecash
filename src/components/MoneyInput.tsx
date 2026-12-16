import type { ComponentProps } from 'react'
import type { Cents } from '../db/types'
import { formatAmount, maskedCents } from '../lib/money'
import { cx } from './ui'

/**
 * A value in reais that fills from the right, as banking apps do: typing 4, 5, 9, 0 reads 45,90. The
 * number keyboard is enough, with no comma to look for.
 */
export function MoneyInput({
  value,
  onChange,
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'value' | 'onChange'> & { value: Cents; onChange: (cents: Cents) => void }) {
  return (
    <div className={cx('relative', className)}>
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-2">R$</span>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        className="h-14 w-full min-w-0 rounded-[10px] border border-line bg-plane pr-3 pl-11 font-mono text-2xl font-medium text-ink tabular-nums outline-none transition focus:border-accent-ink focus:ring-2 focus:ring-accent/30"
        value={formatAmount(value)}
        onChange={(event) => onChange(maskedCents(event.target.value))}
        {...props}
      />
    </div>
  )
}
