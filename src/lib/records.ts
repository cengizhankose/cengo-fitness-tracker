// Personal records, derived from the log every time (never stored), so editing or deleting a
// set always gives the right badges.

import { exerciseHistory, e1rm } from '@/lib/exerciseStats'
import type { ExerciseUnit } from '@/types/plan'
import type { StrengthLogEntry } from '@/types/userData'

/** Heaviest load, best Epley e1RM (kg exercises only), most reps/seconds (bodyweight, seconds). */
export type RecordKind = 'weight' | 'e1rm' | 'reps'

export interface SetRecord {
  kind: RecordKind
  /** The new best: kg for weight/e1rm, reps (seconds for `seconds`) for reps. */
  value: number
}

/** Key of one logged set: its entry id and index in that entry's `sets`. */
export function setKey(entryId: string, setIndex: number): string {
  return `${entryId}:${setIndex}`
}

/** Which records count for a unit, in display order. */
export function recordKinds(unit: ExerciseUnit): RecordKind[] {
  switch (unit) {
    case 'kg':
      return ['weight', 'e1rm']
    case 'bodyweight':
      return ['weight', 'reps']
    case 'seconds':
      return ['reps']
  }
}

/**
 * The records every working set of an exercise broke, keyed by setKey; sets without a record
 * are absent. A set is compared with every working set logged before it: earlier dates, then
 * earlier entries and sets of the same day (the same session included). Only strictly better
 * counts, the first training day never holds a record, warmups never count, and a bodyweight
 * weight record needs added load.
 */
export function exerciseRecords(strengthLog: readonly StrengthLogEntry[], name: string): Map<string, SetRecord[]> {
  const out = new Map<string, SetRecord[]>()
  const days = exerciseHistory(strengthLog, name).reverse()
  const best: Partial<Record<RecordKind, number>> = {}
  let firstDay = true
  for (const day of days) {
    if (day.workingSets.length === 0) continue
    const kinds = recordKinds(day.unit)
    for (const set of day.workingSets) {
      const values: Partial<Record<RecordKind, number>> = {
        weight: day.unit === 'kg' || set.weightKg > 0 ? set.weightKg : undefined,
        e1rm: e1rm(set.weightKg, set.reps),
        reps: set.reps,
      }
      const broken: SetRecord[] = []
      for (const kind of kinds) {
        const value = values[kind]
        if (value == null) continue
        const prev = best[kind]
        if (!firstDay && (prev == null || value > prev)) broken.push({ kind, value })
        if (prev == null || value > prev) best[kind] = value
      }
      if (broken.length > 0) out.set(setKey(set.entryId, set.setIndex), broken)
    }
    firstDay = false
  }
  return out
}

/** "Ağırlık", "e1RM", "Tekrar" / "Süre". */
export function recordLabel(kind: RecordKind, unit: ExerciseUnit): string {
  if (kind === 'weight') return 'Ağırlık'
  if (kind === 'e1rm') return 'e1RM'
  return unit === 'seconds' ? 'Süre' : 'Tekrar'
}
