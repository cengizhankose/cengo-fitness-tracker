// What a finished workout session amounts to, derived from the log by session id. Only what the
// log cannot tell (plan session, start and finish time) comes from the FinishedSession record.

import { canonicalExerciseName, plan, sessionById, sessionExercises } from '@/lib/plan'
import { exerciseRecords, recordKinds, setKey } from '@/lib/records'
import type { RecordKind } from '@/lib/records'
import { exerciseUnit, setKind } from '@/lib/exerciseStats'
import { formatNumber } from '@/lib/format'
import type { ExerciseUnit } from '@/types/plan'
import type { FinishedSession, IsoDate, IsoTimestamp, StrengthLogEntry } from '@/types/userData'

const round1 = (n: number) => Math.round(n * 10) / 10

/** Training volume as every screen shows it: kg with at most one decimal ("362,5"), no unit. */
export function formatVolume(volumeKg: number): string {
  return formatNumber(round1(volumeKg), 1)
}

/**
 * Records as every screen counts them: each exercise and record kind once, however many sets
 * broke it (a set that is both the heaviest and the best e1RM counts twice).
 */
export function countRecords(records: Iterable<{ exerciseName: string; kind: RecordKind }>): number {
  const seen = new Set<string>()
  for (const r of records) seen.add(`${r.exerciseName}\u0000${r.kind}`)
  return seen.size
}

/** One exercise of the session. */
export interface SummaryExercise {
  /** Canonical name. */
  name: string
  unit: ExerciseUnit
  workingSets: number
  /** Σ weight × reps of its working sets (unloaded and timed sets add 0). */
  volumeKg: number
}

/** The best value of one record kind an exercise reached in the session. */
export interface SummaryRecord {
  exerciseName: string
  unit: ExerciseUnit
  kind: RecordKind
  value: number
}

export interface SessionSummary {
  sessionId: string
  date: IsoDate
  /** Plan session id (or 'free'); from the record, else inferred (see planSessionOf). */
  planSessionId?: string
  startedAt?: IsoTimestamp
  finishedAt?: IsoTimestamp
  /** Whole minutes between start and finish; absent without a record. */
  durationMin?: number
  workingSets: number
  /** Σ weight × reps over working sets, kg. */
  volumeKg: number
  /** In the order first logged. */
  exercises: SummaryExercise[]
  records: SummaryRecord[]
  /** The previous session of the same plan session, when one exists. */
  previous?: { sessionId: string; date: IsoDate; volumeKg: number; changeKg: number }
}

function volumeOf(entries: readonly StrengthLogEntry[]): number {
  let volume = 0
  for (const e of entries) {
    if (exerciseUnit(e.exerciseName) === 'seconds') continue
    for (const s of e.sets) if (setKind(s) === 'working') volume += s.weightKg * s.reps
  }
  return round1(volume)
}

/**
 * The plan session a logged session was: its FinishedSession record, else (sessions finished
 * before records existed) the one plan session listing every exercise it logged, when exactly
 * one does.
 */
export function planSessionOf(
  entries: readonly StrengthLogEntry[],
  record: FinishedSession | undefined,
): string | undefined {
  if (record) return record.planSessionId
  const names = new Set(entries.map((e) => canonicalExerciseName(e.exerciseName)))
  if (names.size === 0) return undefined
  const covering = plan.sessions.filter((session) => {
    const listed = new Set(sessionExercises(session).map((ex) => ex.name))
    return [...names].every((n) => listed.has(n))
  })
  return covering.length === 1 ? covering[0]!.id : undefined
}

/** Entries grouped by session id (ad-hoc entries have none and are left out). */
function bySession(strengthLog: readonly StrengthLogEntry[]): Map<string, StrengthLogEntry[]> {
  const groups = new Map<string, StrengthLogEntry[]>()
  for (const e of strengthLog) {
    if (!e.sessionId) continue
    const group = groups.get(e.sessionId)
    if (group) group.push(e)
    else groups.set(e.sessionId, [e])
  }
  return groups
}

/** Sort key of a session: date, then start (or its first logged entry). */
function sessionOrder(entries: readonly StrengthLogEntry[], record: FinishedSession | undefined): string {
  const first = entries.reduce((min, e) => (e.createdAt < min ? e.createdAt : min), entries[0]!.createdAt)
  return `${record?.date ?? entries[0]!.date} ${record?.startedAt ?? first}`
}

/**
 * Summary of the session `sessionId`; undefined when it logged nothing. Volume change is
 * against the latest earlier session of the same plan session (never for free sessions).
 */
export function sessionSummary(
  strengthLog: readonly StrengthLogEntry[],
  finishedSessions: Readonly<Record<string, FinishedSession>> | undefined,
  sessionId: string,
): SessionSummary | undefined {
  const sessions = bySession(strengthLog)
  const entries = sessions.get(sessionId)
  if (!entries) return undefined
  const ordered = [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const record = finishedSessions?.[sessionId]

  const exercises = new Map<string, SummaryExercise>()
  const records: SummaryRecord[] = []
  for (const entry of ordered) {
    const name = canonicalExerciseName(entry.exerciseName)
    const unit = exerciseUnit(name)
    const ex = exercises.get(name) ?? { name, unit, workingSets: 0, volumeKg: 0 }
    const working = entry.sets.filter((s) => setKind(s) === 'working')
    ex.workingSets += working.length
    if (unit !== 'seconds') ex.volumeKg = round1(ex.volumeKg + working.reduce((v, s) => v + s.weightKg * s.reps, 0))
    exercises.set(name, ex)
  }
  for (const ex of exercises.values()) {
    const broken = exerciseRecords(strengthLog, ex.name)
    for (const kind of recordKinds(ex.unit)) {
      let value: number | undefined
      for (const entry of ordered) {
        if (canonicalExerciseName(entry.exerciseName) !== ex.name) continue
        entry.sets.forEach((_, i) => {
          const hit = broken.get(setKey(entry.id, i))?.find((r) => r.kind === kind)
          if (hit && (value == null || hit.value > value)) value = hit.value
        })
      }
      if (value != null) records.push({ exerciseName: ex.name, unit: ex.unit, kind, value })
    }
  }

  const planSessionId = planSessionOf(entries, record)
  const volumeKg = volumeOf(entries)
  let previous: SessionSummary['previous']
  if (planSessionId && sessionById(planSessionId)) {
    const own = sessionOrder(entries, record)
    let best: { id: string; order: string; entries: StrengthLogEntry[] } | undefined
    for (const [id, other] of sessions) {
      if (id === sessionId) continue
      const otherRecord = finishedSessions?.[id]
      if (planSessionOf(other, otherRecord) !== planSessionId) continue
      const order = sessionOrder(other, otherRecord)
      if (order < own && (!best || order > best.order)) best = { id, order, entries: other }
    }
    if (best) {
      const prevVolume = volumeOf(best.entries)
      previous = {
        sessionId: best.id,
        date: best.entries[0]!.date,
        volumeKg: prevVolume,
        changeKg: round1(volumeKg - prevVolume),
      }
    }
  }

  const durationMin =
    record != null
      ? Math.max(0, Math.round((Date.parse(record.finishedAt) - Date.parse(record.startedAt)) / 60_000))
      : undefined

  return {
    sessionId,
    date: record?.date ?? entries[0]!.date,
    planSessionId,
    startedAt: record?.startedAt,
    finishedAt: record?.finishedAt,
    durationMin,
    workingSets: [...exercises.values()].reduce((n, ex) => n + ex.workingSets, 0),
    volumeKg,
    exercises: [...exercises.values()],
    records,
    previous,
  }
}
