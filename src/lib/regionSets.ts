// Weekly working sets per body region: what was done in a Monday–Sunday week against what the
// plan's weekly template asks for. The target is the plan's own number, nothing external.

import { weekDates } from '@/lib/dates'
import { OTHER_REGION, REGIONS, regionOf } from '@/lib/exerciseGroups'
import type { RegionKey } from '@/lib/exerciseGroups'
import { setKind } from '@/lib/exerciseStats'
import { plan, sessionById, sessionExercises } from '@/lib/plan'
import type { Region } from '@/types/plan'
import type { IsoDate, StrengthLogEntry } from '@/types/userData'

/** One region's week: working sets done and planned. */
export interface RegionWeek {
  region: RegionKey
  done: number
  /** Sets the plan's weekly template asks for; 0 for `other` and regions no session trains. */
  planned: number
}

/**
 * Planned sets per region for one plan week: every non-optional strength block of the weekly
 * template, each exercise's `sets` added to its region. Optional (Saturday) blocks are left out.
 */
export function plannedSetsByRegion(): Record<Region, number> {
  const planned = Object.fromEntries(REGIONS.map((r) => [r, 0])) as Record<Region, number>
  for (const day of plan.weeklyTemplate) {
    for (const block of day.blocks) {
      if (block.type !== 'strength' || block.optional) continue
      const session = sessionById(block.sessionId)
      if (!session) continue
      for (const ex of sessionExercises(session)) planned[ex.region] += ex.sets
    }
  }
  return planned
}

/**
 * Working sets (warmups excluded) per region in the Monday–Sunday week containing `isoDate`,
 * next to the plan's sets. All seven regions in display order, always; `other` (exercises
 * the plan and the legacy map don't know) is appended only when it has sets.
 */
export function weeklySetsByRegion(strengthLog: readonly StrengthLogEntry[], isoDate: IsoDate): RegionWeek[] {
  const dates = weekDates(isoDate)
  const from = dates[0]!
  const to = dates[6]!
  const done = new Map<RegionKey, number>()
  for (const entry of strengthLog) {
    if (entry.date < from || entry.date > to) continue
    const working = entry.sets.filter((s) => setKind(s) === 'working').length
    if (working === 0) continue
    const region = regionOf(entry.exerciseName)
    done.set(region, (done.get(region) ?? 0) + working)
  }
  const planned = plannedSetsByRegion()
  const weeks: RegionWeek[] = REGIONS.map((region) => ({
    region,
    done: done.get(region) ?? 0,
    planned: planned[region],
  }))
  const other = done.get(OTHER_REGION)
  if (other) weeks.push({ region: OTHER_REGION, done: other, planned: 0 })
  return weeks
}
