import { Settings } from 'lucide-react'
import { Page } from '../../components/ui'
import { AppUpdateCard } from '../../ota/AppUpdateCard'
import { ImportCard } from '../import/ImportCard'
import { CardsCard } from './CardsCard'
import { CategoriesCard } from './CategoriesCard'
import { SyncCard } from './SyncCard'

export default function SettingsPage() {
  return (
    <Page title="Ajustes" icon={Settings} tone="settings">
      <SyncCard />
      <CardsCard />
      <CategoriesCard />
      <ImportCard />
      <AppUpdateCard />
    </Page>
  )
}
