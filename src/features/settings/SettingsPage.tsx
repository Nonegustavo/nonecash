import { Page } from '../../components/ui'
import { AppUpdateCard } from '../../ota/AppUpdateCard'
import { ImportCard } from '../import/ImportCard'
import { AppearanceCard } from './AppearanceCard'
import { BanksCard } from './BanksCard'
import { CardsCard } from './CardsCard'
import { CategoriesCard } from './CategoriesCard'
import { NotifyCard } from './NotifyCard'
import { SyncCard } from './SyncCard'

export default function SettingsPage() {
  return (
    <Page title="Ajustes" tone="settings">
      <SyncCard />
      <CardsCard />
      <BanksCard />
      <CategoriesCard />
      <AppearanceCard />
      <NotifyCard />
      <ImportCard />
      <AppUpdateCard />
    </Page>
  )
}
