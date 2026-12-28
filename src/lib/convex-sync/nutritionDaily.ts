import { ConvexHttpClient } from 'convex/browser'
import { api } from '../../../convex/_generated/api'
import { getConvexUrl, getSyncSecret } from './client'
import { useNutritionDailyStore } from '@/store/nutritionDaily'
import type { NutritionDay } from '@/types/nutritionDaily'

/** Narrow, mockable surface this module needs. Pull-only: kalori_sync.py writes the rows. */
export interface NutritionDailyClient {
  /** Every day on the server, oldest first. */
  pullAll(): Promise<Record<string, unknown>[]>
}

/** undefined when no backend is configured — same contract as client.ts's createSyncClient. */
export function createNutritionDailyClient(): NutritionDailyClient | undefined {
  const url = getConvexUrl()
  const syncSecret = getSyncSecret()
  if (!url || !syncSecret) return undefined
  const http = new ConvexHttpClient(url)
  return {
    async pullAll() {
      return http.query(api.nutritionDaily.pull, { syncSecret })
    },
  }
}

/**
 * Best-effort full pull of the nutrition table. The server is the full copy, so a successful
 * pull replaces every local day (a day deleted there disappears here); a failed pull changes
 * nothing. Never throws.
 */
export async function pullNutritionDaily(client: NutritionDailyClient | undefined): Promise<void> {
  if (!client) return

  let raw: Record<string, unknown>[]
  try {
    raw = await client.pullAll()
  } catch {
    return
  }
  useNutritionDailyStore.getState().replaceAll(raw as unknown as NutritionDay[])
}
