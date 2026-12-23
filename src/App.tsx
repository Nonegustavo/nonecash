import { lazy, useEffect } from 'react'
import { createHashRouter, Navigate, RouterProvider, useRouteError } from 'react-router'
import { Layout } from './components/Layout'
import { ToastProvider } from './components/Toast'
import { Button } from './components/ui'
import { useThemeSetting } from './db/hooks'
import HomePage from './features/home/HomePage'
import { applyTheme } from './lib/theme'
import { startBack } from './lib/back'

// Hash routing works the same on GitHub Pages, in the installed PWA and inside Capacitor.
const ExpensesPage = lazy(() => import('./features/expenses/ExpensesPage'))
const SettingsPage = lazy(() => import('./features/settings/SettingsPage'))
const BillsPage = lazy(() => import('./features/bills/BillsPage'))
const CardsPage = lazy(() => import('./features/cards/CardsPage'))
const InvestPage = lazy(() => import('./features/invest/InvestPage'))
const PendingPage = lazy(() => import('./features/pending/PendingPage'))

const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'gastos', element: <ExpensesPage /> },
      { path: 'pendentes', element: <PendingPage /> },
      { path: 'contas', element: <BillsPage /> },
      { path: 'cartoes', element: <CardsPage /> },
      { path: 'investimentos', element: <InvestPage /> },
      { path: 'ajustes', element: <SettingsPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
])

startBack(router, 'nonecashBack')

/** Usually a page chunk that changed after an app update; reloading fetches the new one. */
function RouteError() {
  const error = useRouteError()
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">Algo deu errado</h1>
      <p className="mt-2 text-sm text-ink-2">Pode ser uma atualização do app. Recarregar costuma resolver.</p>
      <Button variant="primary" className="mt-6" onClick={() => location.reload()}>
        Recarregar
      </Button>
      <p className="mt-6 text-xs break-words text-muted">{error instanceof Error ? error.message : String(error)}</p>
    </div>
  )
}

export function App() {
  // Claro, Escuro ou Sistema (Ajustes > Aparência), from the stored settings once they are read.
  const theme = useThemeSetting()
  useEffect(() => {
    if (theme) applyTheme(theme)
  }, [theme])

  return (
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>
  )
}
