import { useStore } from '@/store'
import { createSyncClient } from './client'
import { pullAll } from './pull'
import { startOutbox } from './outbox'
import { createActivitiesClient, pullActivities } from './activities'
import { createGarminDailyClient, pullGarminDaily } from './garminDaily'
import { createNutritionDailyClient, pullNutritionDaily } from './nutritionDaily'
import type { OutboxHandle } from './outbox'

export { useSyncStatusStore } from './status'
export type { SyncStatus } from './status'

/** The pull-only tables are pulled again on foreground/online at most this often. */
export const PULL_ONLY_MIN_INTERVAL_MS = 60_000

let handle: OutboxHandle | undefined
let stopWatching: (() => void) | undefined

/**
 * Calls `pull` when the app comes back to the foreground or comes online, at most once per
 * PULL_ONLY_MIN_INTERVAL_MS (counted from the call of this function, which follows the startup
 * pull). Returns the function that removes the listeners.
 */
export function watchForeground(pull: () => void, now: () => number = Date.now): () => void {
  let last = now()
  const maybePull = () => {
    if (document.visibilityState !== 'visible') return
    if (now() - last < PULL_ONLY_MIN_INTERVAL_MS) return
    last = now()
    pull()
  }
  document.addEventListener('visibilitychange', maybePull)
  window.addEventListener('online', maybePull)
  return () => {
    document.removeEventListener('visibilitychange', maybePull)
    window.removeEventListener('online', maybePull)
  }
}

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
  // Activities, Garmin daily rows and the nutrition log are pull-only and never enter the
  // mergeState system, so they get their own independent clients and full-pull paths. They
  // change on the server all day (a run, this morning's sleep, a meal), so they are pulled at
  // startup and again whenever the app returns to the foreground or comes online.
  const activities = createActivitiesClient()
  const garminDaily = createGarminDailyClient()
  const nutritionDaily = createNutritionDailyClient()
  const pullOnly = () => {
    void pullActivities(activities)
    void pullGarminDaily(garminDaily)
    void pullNutritionDaily(nutritionDaily)
  }
  pullOnly()
  stopWatching = watchForeground(pullOnly)
}

/** Test-only escape hatch to reset module state between test files. */
export function stopConvexSync(): void {
  handle?.stop()
  handle = undefined
  stopWatching?.()
  stopWatching = undefined
}
