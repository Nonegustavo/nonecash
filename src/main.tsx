// First of all: it may have to put the address back before the router (in App) reads it.
import './ota/early'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { startCaretInView } from './lib/caretInView'
import { startNotifications } from './features/notify/notify'
import { startWidgetSync } from './features/widget/widget'
import { bundleStarted, switchBundle } from './ota/boot'
import { startSync } from './sync/controller'
// As fontes da identidade (Folhas 2), servidas pelo próprio app: funcionam sem internet e no Android.
import '@fontsource-variable/inter/wght.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-sans/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/ibm-plex-mono/600.css'
import './index.css'

async function boot() {
  // In the Android app, a newer version already downloaded takes over here: the page reloads into it,
  // and this one starts nothing. Whatever goes wrong with that, the app opens.
  if (await switchBundle().catch(() => false)) return

  startSync()
  // The line being written stays in sight when the keyboard comes up.
  startCaretInView()
  startWidgetSync()
  startNotifications()
  // All data lives in IndexedDB first; ask the browser not to evict it under storage pressure.
  void navigator.storage?.persist?.()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  bundleStarted()
}

void boot()
