import { useState } from 'react'
import { Screen, SectionTitle } from '@/components/ui'
import { AboutCard } from '@/components/settings/AboutCard'
import { BackupCard } from '@/components/settings/BackupCard'
import type { BackupBusy } from '@/components/settings/busy'
import { RestoreCard } from '@/components/settings/RestoreCard'
import { RollbackCard } from '@/components/settings/RollbackCard'
import { SyncCard } from '@/components/settings/SyncCard'
import { useRestorePoints } from '@/components/settings/useRestorePoints'

/**
 * Ayarlar: the frequent things first (sync state, taking a backup, versions), then apart, the
 * actions that overwrite data on this phone (restore a backup, go back to a restore point).
 */
export function SettingsScreen() {
  // One backup operation at a time across all cards.
  const [busy, setBusy] = useState<BackupBusy>('idle')
  const [staged, setStaged] = useState(false)
  const points = useRestorePoints()

  return (
    <Screen title="Ayarlar" back="/">
      <SyncCard />
      <BackupCard busy={busy} onBusy={setBusy} primary={!staged} />
      <AboutCard />

      <section aria-labelledby="veri-degistiren" className="mt-4 flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <SectionTitle id="veri-degistiren">Veriyi değiştiren işlemler</SectionTitle>
          <p className="px-1 text-sm text-text-muted">
            Bunlar telefondaki kayıtların üzerine yazar. Her adımda önce onay istenir.
          </p>
        </div>
        <RestoreCard
          busy={busy}
          onBusy={setBusy}
          onStagedChange={setStaged}
          onRestorePointsChanged={points.reload}
        />
        <RollbackCard busy={busy} onBusy={setBusy} points={points} />
      </section>
    </Screen>
  )
}
