import { ChartColumn, CreditCard, DollarSign, ReceiptText, Settings, TrendingUp, type LucideIcon } from 'lucide-react'
import { Suspense, useEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { SyncLine } from '../features/settings/SyncLine'
import { AppIcon, appName, type FamilyApp } from './AppIcon'
import { ToneContext, type Tone } from './tone'
import { cx } from './ui'

interface Section {
  to: string
  label: string
  icon: LucideIcon
  tone: Tone
}

const SECTIONS: Section[] = [
  { to: '/', label: 'Início', icon: ChartColumn, tone: 'home' },
  { to: '/gastos', label: 'Gastos', icon: DollarSign, tone: 'expenses' },
  { to: '/contas', label: 'Contas', icon: ReceiptText, tone: 'bills' },
  { to: '/investimentos', label: 'Investir', icon: TrendingUp, tone: 'invest' },
  { to: '/ajustes', label: 'Ajustes', icon: Settings, tone: 'settings' },
]

/** The computer's menu, as in the family's screens (Folhas 2): the cards get a place of their own; Ajustes goes at the bottom. */
const DESK: Section[] = [
  { ...SECTIONS[0], label: 'Painel' },
  SECTIONS[1],
  SECTIONS[2],
  { to: '/cartoes', label: 'Cartões', icon: CreditCard, tone: 'bills' },
  { ...SECTIONS[3], label: 'Investimentos' },
]

/** The other apps of the family, at the bottom of the computer's menu: each opens its site. */
const FAMILY: { app: FamilyApp; url: string }[] = [
  { app: 'note', url: 'https://nonegustavo.github.io/nonenote/' },
  { app: 'task', url: 'https://nonegustavo.github.io/nonetask/' },
  { app: 'fit', url: 'https://nonegustavo.github.io/fitness/' },
]

/** Screens reached from a section keep its color. */
const CHILDREN: Record<string, Tone> = { '/cartoes': 'bills', '/pendentes': 'expenses' }

const toneFor = (pathname: string): Tone =>
  CHILDREN[pathname] ?? SECTIONS.find((s) => s.to !== '/' && (pathname === s.to || pathname.startsWith(`${s.to}/`)))?.tone ?? 'home'

/** One place of the computer's menu: its icon alone, the name on hover and for screen readers. */
function DeskLink({ section: { to, label, icon: Icon } }: { section: Section }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      aria-label={label}
      title={label}
      className={({ isActive }) =>
        cx(
          'relative flex size-11 items-center justify-center rounded-[10px] transition',
          isActive ? 'bg-accent-soft text-accent-ink' : 'text-ink-2 hover:bg-surface hover:text-ink',
        )
      }
    >
      <Icon size={22} strokeWidth={1.8} />
    </NavLink>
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
  // A new screen opens at its top: all screens share the page's scroll.
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <ToneContext value={tone}>
      <div data-tone={tone} data-screen="" className="min-h-dvh overflow-x-clip bg-plane lg:mx-auto lg:flex lg:max-w-[1680px]">
        {/* On the computer: a narrow menu at the left, with the app's clipboard, its places and the family's other apps. */}
        <aside className="hidden border-r border-line lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[72px] lg:shrink-0 lg:flex-col lg:items-center lg:gap-2 lg:py-5">
          <AppIcon app="cash" size={40} label="NoneCash" />
          <nav aria-label="Menu" className="mt-4 flex flex-col items-center gap-2">
            {DESK.map((section) => (
              <DeskLink key={section.to} section={section} />
            ))}
          </nav>
          <div className="flex-1" />
          <DeskLink section={SECTIONS[4]} />
          <SyncLine compact />
          <ul aria-label="Outros apps" className="mt-2 flex flex-col items-center gap-2.5">
            {FAMILY.map(({ app, url }) => (
              <li key={app}>
                <a
                  href={url}
                  target="_blank"
                  rel="noopener"
                  title={`Abrir o ${appName(app)}`}
                  className="flex rounded-md transition hover:scale-110 focus-visible:scale-110"
                >
                  <AppIcon app={app} size={28} label={`Abrir o ${appName(app)}`} />
                </a>
              </li>
            ))}
          </ul>
        </aside>

        <main className="min-w-0 flex-1">
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        </main>

        <nav aria-label="Menu" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-plane/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
          <div className="mx-auto grid max-w-md grid-cols-5">
            {SECTIONS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  cx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition', isActive ? 'text-accent-ink' : 'text-ink-2')
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={cx('flex h-7 w-12 items-center justify-center rounded-full transition', isActive && 'bg-accent-soft')}>
                      <Icon size={20} strokeWidth={1.8} />
                    </span>
                    {label}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
    </ToneContext>
  )
}
