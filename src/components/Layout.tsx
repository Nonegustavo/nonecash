import { ChartColumn, CreditCard, DollarSign, ReceiptText, Settings, TrendingUp, type LucideIcon } from 'lucide-react'
import { Suspense, useEffect } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { SyncLine } from '../features/settings/SyncLine'
import { scrollToTop } from '../lib/motion'
import { AppSwitcher } from './AppSwitcher'
import { ToneContext, type Tone } from './tone'
import { cx } from './ui'

interface Section {
  to: string
  label: string
  /** For the phone's bottom bar, where room is short. */
  short?: string
  icon: LucideIcon
  tone: Tone
}

const SECTIONS: Section[] = [
  { to: '/', label: 'Painel', icon: ChartColumn, tone: 'home' },
  { to: '/gastos', label: 'Gastos', icon: DollarSign, tone: 'expenses' },
  { to: '/contas', label: 'Contas', icon: ReceiptText, tone: 'bills' },
  { to: '/investimentos', label: 'Investimentos', short: 'Investir', icon: TrendingUp, tone: 'invest' },
  { to: '/ajustes', label: 'Ajustes', icon: Settings, tone: 'settings' },
]

/** The computer's menu, as in the family's screens (Folhas 2): the cards get a place of their own; Ajustes goes at the bottom. */
const DESK: Section[] = [SECTIONS[0], SECTIONS[1], SECTIONS[2], { to: '/cartoes', label: 'Cartões', icon: CreditCard, tone: 'bills' }, SECTIONS[3]]

/** Screens reached from a section: they keep its color, and its place in a menu that doesn't list them stays lit. */
const CHILDREN: Record<string, string> = { '/cartoes': '/contas', '/pendentes': '/gastos' }

const under = (pathname: string, path: string) => (path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`))

/** Which place of a menu the screen at `pathname` belongs to: its own, else the section it is reached from. */
function currentPlace(pathname: string, menu: Section[]): string | undefined {
  const own = menu.find((section) => under(pathname, section.to))
  return own?.to ?? CHILDREN[pathname]
}

const toneFor = (pathname: string): Tone => SECTIONS.find((section) => section.to === currentPlace(pathname, SECTIONS))?.tone ?? 'home'

/**
 * One place of the computer's menu. On a wide window, its icon and its name; on a narrower one the icon alone,
 * the name on hover and for screen readers.
 */
function DeskLink({ section: { to, label, icon: Icon }, active }: { section: Section; active: boolean }) {
  return (
    <Link
      to={to}
      aria-current={active ? 'page' : undefined}
      aria-label={label}
      title={label}
      className={cx(
        'flex size-11 shrink-0 items-center justify-center rounded-[10px] transition xl:h-9 xl:w-full xl:justify-start xl:gap-3 xl:px-3',
        active ? 'bg-accent-soft text-accent-ink' : 'text-ink-2 hover:bg-surface hover:text-ink',
      )}
    >
      <Icon size={22} strokeWidth={1.8} className="shrink-0 xl:size-[18px]" />
      <span className="hidden truncate text-sm font-medium xl:inline">{label}</span>
    </Link>
  )
}

/**
 * The pill of the accent under the open screen's icon on the bottom bar: one for the whole bar (of five places),
 * so it slides from a place to the next. Not there when the screen is in none of them.
 */
function BottomMark({ place }: { place: number }) {
  if (place < 0) return null
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute top-2 left-0 flex w-1/5 justify-center transition-transform duration-[220ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:transition-none"
      style={{ transform: `translateX(${place * 100}%)` }}
    >
      <span className="h-7 w-12 rounded-full bg-accent-soft" />
    </span>
  )
}

declare global {
  interface Window {
    /** Asked by the Android app before going back: "handled" when it closed an open sheet instead. */
    nonecashBack?: () => 'handled' | 'none'
  }
}

window.nonecashBack = () => {
  if (!document.querySelector('[role="dialog"]')) return 'none'
  // The sheets close on Escape, the innermost first.
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  return 'handled'
}

export function Layout() {
  const { pathname } = useLocation()
  const tone = toneFor(pathname)
  const onDesk = currentPlace(pathname, [...DESK, SECTIONS[4]])
  const onPhone = currentPlace(pathname, SECTIONS)
  // A new screen opens at its top: all screens share the page's scroll.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <ToneContext value={tone}>
      <div data-tone={tone} data-screen="" className="min-h-dvh overflow-x-clip bg-plane lg:mx-auto lg:flex lg:max-w-[1680px]">
        {/* On the computer: a menu at the left, with the app's clipboard (which opens the family's other apps) and
            its places, by icon and name on a wide window and by icon alone on a narrower one; above the page, so
            the switcher's veil covers it. */}
        <aside className="hidden border-r border-line lg:sticky lg:top-0 lg:z-[46] lg:flex lg:h-dvh lg:w-[72px] lg:shrink-0 lg:flex-col lg:items-center lg:gap-2 lg:py-5 xl:w-56 xl:items-stretch xl:px-3">
          {/* The name gives way to the family's other apps while the switcher is open: they open over it. */}
          <div className="group flex items-start gap-3 xl:px-1.5">
            <AppSwitcher app="cash" />
            <span aria-hidden className="hidden pt-2 font-display text-lg leading-6 font-semibold xl:block transition-opacity duration-200 group-has-[[aria-expanded=true]]:opacity-0">
              NoneCash
            </span>
          </div>
          <nav aria-label="Menu" className="mt-4 flex flex-col items-center gap-2 xl:mt-2 xl:items-stretch xl:gap-0.5">
            {DESK.map((section) => (
              <DeskLink key={section.to} section={section} active={section.to === onDesk} />
            ))}
          </nav>
          <div className="flex-1" />
          <DeskLink section={SECTIONS[4]} active={onDesk === '/ajustes'} />
          <SyncLine compact />
        </aside>

        <main className="min-w-0 flex-1">
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        </main>

        <nav aria-label="Menu" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-plane/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
          <div className="relative mx-auto grid max-w-md grid-cols-5">
            <BottomMark place={SECTIONS.findIndex((section) => section.to === onPhone)} />
            {SECTIONS.map(({ to, label, short, icon: Icon }) => {
              const active = to === onPhone
              return (
                <Link
                  key={to}
                  to={to}
                  aria-current={active ? 'page' : undefined}
                  // A tap on the place of the screen already open goes back to its top.
                  onClick={() => {
                    if (pathname === to) scrollToTop()
                  }}
                  className={cx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition', active ? 'text-accent-ink' : 'text-ink-2')}
                >
                  <span className="relative flex h-7 w-12 items-center justify-center">
                    <Icon size={20} strokeWidth={1.8} />
                  </span>
                  {short ?? label}
                </Link>
              )
            })}
          </div>
        </nav>
      </div>
    </ToneContext>
  )
}
