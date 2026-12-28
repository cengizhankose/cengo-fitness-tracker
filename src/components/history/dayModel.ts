// View model of one Geçmiş day: what the strength part was called, its totals and records.
// Session names come from the pure helpers (planSessionOf, loggedTitle); nothing here decides
// anything the libs do not.

import { formatActivityDistance, formatActivityDuration, isRunActivity } from '@/lib/activities'
import { canonicalExerciseName, blocksForDate, sessionById } from '@/lib/plan'
import { exerciseRecords, setKey } from '@/lib/records'
import type { RecordKind, SetRecord } from '@/lib/records'
import { countRecords, formatVolume, planSessionOf } from '@/lib/sessionSummary'
import { pace } from '@/lib/format'
import { LOGGED_FALLBACK_TITLE, loggedTitle } from '@/components/today/todayModel'
import type { TimelineDay } from '@/lib/timeline'
import type { Activity } from '@/types/activities'
import type { FinishedSession, RunLogEntry, StrengthLogEntry } from '@/types/userData'

/** Lookups shared by every day row, built once per log change. */
export interface HistoryLookups {
  /** Entries by session id (ad-hoc entries have none). */
  sessions: ReadonlyMap<string, StrengthLogEntry[]>
  /** Entries by id, for their notes. */
  entries: ReadonlyMap<string, StrengthLogEntry>
  /** Records each working set broke, by setKey. */
  records: ReadonlyMap<string, SetRecord[]>
  finishedSessions: Readonly<Record<string, FinishedSession>>
}

export function buildLookups(
  strengthLog: readonly StrengthLogEntry[],
  finishedSessions: Readonly<Record<string, FinishedSession>> | undefined,
): HistoryLookups {
  const sessions = new Map<string, StrengthLogEntry[]>()
  const entries = new Map<string, StrengthLogEntry>()
  const names = new Set<string>()
  for (const e of strengthLog) {
    entries.set(e.id, e)
    names.add(canonicalExerciseName(e.exerciseName))
    if (!e.sessionId) continue
    const group = sessions.get(e.sessionId)
    if (group) group.push(e)
    else sessions.set(e.sessionId, [e])
  }
  const records = new Map<string, SetRecord[]>()
  for (const name of names) for (const [key, hit] of exerciseRecords(strengthLog, name)) records.set(key, hit)
  return { sessions, entries, records, finishedSessions: finishedSessions ?? {} }
}

/** Shown when the logged exercises match no plan session. */
export const STRENGTH_FALLBACK_TITLE = 'Antrenman'

function sessionTitle(planSessionId: string | undefined): string | undefined {
  if (planSessionId === 'free') return 'Serbest antrenman'
  return planSessionId ? sessionById(planSessionId)?.title : undefined
}

/** Session ids the day's sets were written by, in logged order. */
export function daySessionIds(day: TimelineDay): string[] {
  const ids = new Set<string>()
  for (const ex of day.strength) for (const s of ex.sets) if (s.sessionId) ids.add(s.sessionId)
  return [...ids]
}

/**
 * Name of the day's strength work: the plan session(s) its session ids resolve to, else the
 * plan session covering every logged exercise (the day's planned one first).
 */
export function strengthTitle(day: TimelineDay, lookups: HistoryLookups): string {
  const allFromSessions = day.strength.every((ex) => ex.sets.every((s) => s.sessionId != null))
  if (allFromSessions) {
    const titles = daySessionIds(day).map((id) =>
      sessionTitle(planSessionOf(lookups.sessions.get(id) ?? [], lookups.finishedSessions[id])),
    )
    if (titles.length > 0 && titles.every((t) => t != null)) return [...new Set(titles)].join(' + ')
  }
  const planned = blocksForDate(day.date).find((b) => b.type === 'strength')
  const title = loggedTitle(day.strength, planned?.type === 'strength' ? sessionById(planned.sessionId) : undefined)
  return title === LOGGED_FALLBACK_TITLE ? STRENGTH_FALLBACK_TITLE : title
}

export interface StrengthTotals {
  workingSets: number
  /** Σ weight × reps of loaded working sets, kg. */
  volumeKg: number
  /** Records broken, each exercise and record kind once (as on Seans özeti). */
  records: number
}

export function strengthTotals(day: TimelineDay, lookups: HistoryLookups): StrengthTotals {
  let workingSets = 0
  let volumeKg = 0
  const hits: { exerciseName: string; kind: RecordKind }[] = []
  for (const ex of day.strength) {
    for (const s of ex.workingSets) {
      workingSets++
      if (ex.unit !== 'seconds') volumeKg += s.weightKg * s.reps
      for (const r of lookups.records.get(setKey(s.entryId, s.setIndex)) ?? []) {
        hits.push({ exerciseName: ex.exerciseName, kind: r.kind })
      }
    }
  }
  return { workingSets, volumeKg, records: countRecords(hits) }
}

/** "12 set · 3.450 kg · 2 rekor"; volume only when there was load. */
export function formatTotals(t: StrengthTotals): string {
  const parts = [`${t.workingSets} set`]
  if (t.volumeKg > 0) parts.push(`${formatVolume(t.volumeKg)} kg`)
  if (t.records > 0) parts.push(`${t.records} rekor`)
  return parts.join(' · ')
}

/** "5,07 km · 36 dk · 7:05/km" — the numbers of an activity's one-line summary. */
export function activityLine(a: Activity): string {
  const parts: string[] = []
  if (a.distanceKm != null && a.distanceKm > 0) parts.push(formatActivityDistance(a.distanceKm))
  parts.push(formatActivityDuration(a.durationMin))
  if (isRunActivity(a) && a.distanceKm) parts.push(pace(a.distanceKm, a.movingDurationMin ?? a.durationMin))
  return parts.join(' · ')
}

/** "6 km · 30 dk · 5:00/km" (+ HR, RPE) for a manual run. */
export function runLine(run: RunLogEntry): string {
  const parts = [formatActivityDistance(run.distanceKm)]
  if (run.durationMin) parts.push(formatActivityDuration(run.durationMin), pace(run.distanceKm, run.durationMin))
  if (run.averageHeartRate != null) parts.push(`Nabız ${Math.round(run.averageHeartRate)}`)
  if (run.rpe != null) parts.push(`RPE ${run.rpe}`)
  return parts.join(' · ')
}
