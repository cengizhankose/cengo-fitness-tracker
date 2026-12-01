import { useStore } from '@/store'
import { createSyncClient } from './client'
import { pullAll } from './pull'
import { startOutbox } from './outbox'
import { createActivitiesClient, pullActivities } from './activities'
import { createGarminDailyClient, pullGarminDaily } from './garminDaily'
import type { OutboxHandle } from './outbox'

export { useSyncStatusStore } from './status'
export type { SyncStatus } from './status'

let handle: OutboxHandle | undefined

/**
 * Call once at app startup. A no-op (status stays 'disabled') when VITE_CONVEX_URL isn't
 * configured — the app then behaves exactly as it did before this layer existed. Otherwise:
 * pulls whatever changed on the backend since last time, merges it in, pushes whatever this
 * device still holds unpushed, and starts a debounced outbox that pushes local changes as they
 * happen. Every failure is best-effort and silent — see pull.ts / outbox.ts.
 */
export function initConvexSync(): void {
  if (handle) return // idempotent
  const client = createSyncClient()
  if (!client) return

  const outbox = startOutbox(client, () => useStore.getState(), useStore.subscribe)
  handle = outbox
  // Records written while the backend was unreachable have no store change left to wake the
  // outbox, so they are pushed once here. After the pull, so a newer server copy of a record
  // is merged in before anything is sent. pullAll never rejects.
  void pullAll(client).then(() => outbox.flushNow())
  // Activities and Garmin daily rows are pull-only and never enter the mergeState system, so
  // they get their own independent client/full-pull path — see convex-sync/activities.ts and
  // convex-sync/garminDaily.ts.
  void pullActivities(createActivitiesClient())
  void pullGarminDaily(createGarminDailyClient())
}

/** Test-only escape hatch to reset module state between test files. */
export function stopConvexSync(): void {
  handle?.stop()
  handle = undefined
}
