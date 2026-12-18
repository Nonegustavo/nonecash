import { Plus } from 'lucide-react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button } from './ui'

/**
 * A screen's main "add", as in the family's apps: a button among the title's, with `children` as its text,
 * and, on the phone, also a round "+" over the bottom bar, under the thumb and there however far the screen
 * has scrolled (`label` says what it adds).
 */
export function AddAction({ label, children, onClick }: { label: string; children: ReactNode; onClick: () => void }) {
  return (
    <>
      <Button variant="primary" size="sm" onClick={onClick}>
        <Plus size={16} /> {children}
      </Button>
      {/* On the page itself, as the sheets: a screen moves as it comes in, and would take the button along. */}
      {createPortal(
        <button
          type="button"
          aria-label={label}
          title={label}
          onClick={onClick}
          className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 inline-flex size-14 animate-fade items-center justify-center rounded-full bg-accent text-on-accent shadow-lg shadow-shade transition duration-200 ease-out hover:brightness-110 active:scale-95 lg:hidden"
        >
          <Plus size={28} />
        </button>,
        document.body,
      )}
    </>
  )
}
