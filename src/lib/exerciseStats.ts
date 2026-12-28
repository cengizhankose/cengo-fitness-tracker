// Per-exercise history and stats derived from the strength log. Entries are aggregated by
// (calendar date, canonical exercise name) regardless of `sessionId`, so ad-hoc single-set
// entries and session entries of the same day read as one training day.

import { canonicalExerciseName, findPlanExercise, planExerciseNames, sessionExercises } from '@/lib/plan'
import { regionOf, type RegionKey } from '@/lib/exerciseGroups'
import type { ExerciseUnit, PlanExercise, Session } from '@/types/plan'
import type { IsoDate, RecoveryLevel, StrengthLogEntry, StrengthSet } from '@/types/userData'

type Kind = NonNullable<StrengthSet['kind']>

/**
 * Warmup/working discriminator with the backwards-compatible default: entries written
 * before the session flow have no `kind`, and every one of them was a working set.
 */
export function setKind(set: StrengthSet): Kind {
  return set.kind ?? 'working'
}

/**
 * Epley estimated one-rep max, rounded to 0.1 kg. A single rep is the max itself;
 * no estimate for zero load or zero reps.
 */
export function e1rm(weightKg: number, reps: number): number | undefined {
  if (weightKg <= 0 || reps <= 0) return undefined
  if (reps === 1) return weightKg
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10
}

/** Unit of an exercise from the plan; exercises outside the plan are weight × reps. */
export function exerciseUnit(name: string): ExerciseUnit {
  return findPlanExercise(name)?.unit ?? 'kg'
}

/** A logged set with enough context to display, edit or delete it. */
export interface LoggedSet extends StrengthSet {
  kind: Kind
  entryId: string
  /** Index within its entry's `sets` (legacy sets have no `id`). */
  setIndex: number
  date: IsoDate
  /** Session that wrote the entry; undefined for ad-hoc entries. */
  sessionId?: string
}

/** Everything logged for one exercise on one calendar date. */
export interface ExerciseDay {
  date: IsoDate
  /** Canonical name. */
  exerciseName: string
  unit: ExerciseUnit
  /** Every set of the day in logged order (entries by `createdAt`, then set order). */
  sets: LoggedSet[]
  workingSets: LoggedSet[]
  /** Heaviest working set; ties → more reps (earliest wins a full tie). */
  topSet?: LoggedSet
  topRpe?: number
  /**
   * Σ weight × reps over working sets for load-ranked exercises; Σ reps (seconds for
   * `seconds` exercises) when the exercise is done without load.
   */
  volume: number
  /** Best Epley estimate over working sets; undefined for `seconds` and unloaded bodyweight work. */
  e1rm?: number
  /** Ids of the log entries merged into this day. */
  entryIds: string[]
  /** Planned in a superset, done on its own that day. */
  splitFromSuperset: boolean
  /**
   * Every entry with a working set that day was written in a lightened session (see
   * StrengthLogEntry.lightened): progression reads past such a day.
   */
  lightened: boolean
}

/** Compare by weight, then reps: > 0 when `a` is the better set. */
function compareSets(a: { weightKg: number; reps: number }, b: { weightKg: number; reps: number }): number {
  return a.weightKg - b.weightKg || a.reps - b.reps
}

/** Builds one ExerciseDay from entries already known to share a date and canonical name. */
function buildDay(date: IsoDate, exerciseName: string, entries: StrengthLogEntry[]): ExerciseDay {
  const unit = exerciseUnit(exerciseName)
  const ordered = [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const sets: LoggedSet[] = ordered.flatMap((entry) =>
    entry.sets.map((set, setIndex) => ({
      ...set,
      kind: setKind(set),
      entryId: entry.id,
      setIndex,
      date,
      sessionId: entry.sessionId,
    })),
  )
  const workingSets = sets.filter((s) => s.kind === 'working')

  let topSet: LoggedSet | undefined
  for (const s of workingSets) if (!topSet || compareSets(s, topSet) > 0) topSet = s

  const loaded = unit !== 'seconds' && workingSets.some((s) => s.weightKg > 0)
  let volume = 0
  let best: number | undefined
  for (const s of workingSets) {
    volume += loaded ? s.weightKg * s.reps : s.reps
    if (unit !== 'kg') continue
    const est = e1rm(s.weightKg, s.reps)
    if (est != null && (best == null || est > best)) best = est
  }

  return {
    date,
    exerciseName,
    unit,
    sets,
    workingSets,
    topSet,
    topRpe: topSet?.rpe,
    volume: Math.round(volume * 10) / 10,
    e1rm: best,
    entryIds: ordered.map((e) => e.id),
    splitFromSuperset: ordered.some((e) => e.splitFromSuperset === true),
    lightened: lightenedDay(ordered),
  }
}

function lightenedDay(entries: readonly StrengthLogEntry[]): boolean {
  const working = entries.filter((e) => e.sets.some((s) => setKind(s) === 'working'))
  return working.length > 0 && working.every((e) => e.lightened === true)
}

/**
 * Groups entries by (date, canonical exercise name) into ExerciseDays. Dates newest first;
 * exercises within a date in the order they were first logged.
 */
export function groupStrengthByDay(strengthLog: readonly StrengthLogEntry[]): ExerciseDay[] {
  const groups = new Map<string, { date: IsoDate; name: string; entries: StrengthLogEntry[]; first: string }>()
  for (const entry of strengthLog) {
    const name = canonicalExerciseName(entry.exerciseName)
    const key = `${entry.date}\u0000${name}`
    const group = groups.get(key)
    if (group) {
      group.entries.push(entry)
      if (entry.createdAt < group.first) group.first = entry.createdAt
    } else {
      groups.set(key, { date: entry.date, name, entries: [entry], first: entry.createdAt })
    }
  }
  return [...groups.values()]
    .sort((a, b) => b.date.localeCompare(a.date) || a.first.localeCompare(b.first))
    .map((g) => buildDay(g.date, g.name, g.entries))
}

/**
 * One record per calendar date for an exercise (aliases resolved), newest first, merging
 * ALL entries of that date with or without `sessionId`.
 */
export function exerciseHistory(strengthLog: readonly StrengthLogEntry[], name: string): ExerciseDay[] {
  const canonical = canonicalExerciseName(name)
  return groupStrengthByDay(
    strengthLog.filter((e) => canonicalExerciseName(e.exerciseName) === canonical),
  )
}

/** Direction of the last top set vs the previous one. */
export type Trend = 'up' | 'flat' | 'down' | 'new'

/** Where an exercise stands, for the exercise list and detail screens. */
export interface ExerciseSummary {
  exerciseName: string
  unit: ExerciseUnit
  /** Most recent day with a working set. */
  last?: ExerciseDay
  /** The training day before `last`. */
  previous?: ExerciseDay
  /** All-time best top set (weight, then reps) and when. */
  best?: { set: LoggedSet; date: IsoDate }
  bestE1rm?: { value: number; date: IsoDate }
  /** Days with at least one working set. */
  trainingDays: number
  /** Last vs previous top set by weight then reps; 'new' without two training days. */
  trend: Trend
  /** RPE of the last top set. */
  lastRpe?: number
  /** Full per-day history (including warmup-only days), newest first. */
  history: ExerciseDay[]
}

/** Where an exercise stands: last/previous day, bests, trend and last RPE. */
export function exerciseSummary(strengthLog: readonly StrengthLogEntry[], name: string): ExerciseSummary {
  const exerciseName = canonicalExerciseName(name)
  const history = exerciseHistory(strengthLog, exerciseName)
  const training = history.filter((d) => d.topSet)
  const [last, previous] = training

  let best: ExerciseSummary['best']
  let bestE1rm: ExerciseSummary['bestE1rm']
  for (const day of training) {
    // Iterating newest-first and replacing on ties too leaves the date it was first achieved.
    if (!best || compareSets(day.topSet!, best.set) >= 0) best = { set: day.topSet!, date: day.date }
    if (day.e1rm != null && (!bestE1rm || day.e1rm >= bestE1rm.value)) {
      bestE1rm = { value: day.e1rm, date: day.date }
    }
  }

  let trend: Trend = 'new'
  if (last?.topSet && previous?.topSet) {
    const cmp = compareSets(last.topSet, previous.topSet)
    trend = cmp > 0 ? 'up' : cmp < 0 ? 'down' : 'flat'
  }

  return {
    exerciseName,
    unit: exerciseUnit(exerciseName),
    last,
    previous,
    best,
    bestE1rm,
    trainingDays: training.length,
    trend,
    lastRpe: last?.topRpe,
    history,
  }
}

/** One row of the exercise catalog: name, region, plan data and summary. */
export interface ExerciseOverview {
  exerciseName: string
  region: RegionKey
  /** First plan occurrence; undefined for exercises only ever logged. */
  planExercise?: PlanExercise
  summary: ExerciseSummary
}

/**
 * Every plan exercise (plan order, even with no history) followed by every other exercise
 * ever logged (most recently trained first), each with region and summary.
 */
export function allExerciseSummaries(strengthLog: readonly StrengthLogEntry[]): ExerciseOverview[] {
  const planNames = planExerciseNames()
  const inPlan = new Set(planNames)
  const extra: string[] = []
  const newestFirst = [...strengthLog].sort((a, b) => b.date.localeCompare(a.date))
  for (const entry of newestFirst) {
    const name = canonicalExerciseName(entry.exerciseName)
    if (!inPlan.has(name) && !extra.includes(name)) extra.push(name)
  }
  return [...planNames, ...extra].map((exerciseName) => ({
    exerciseName,
    region: regionOf(exerciseName),
    planExercise: findPlanExercise(exerciseName),
    summary: exerciseSummary(strengthLog, exerciseName),
  }))
}

/** Options for prefill lookups. */
export interface WorkingSetOptions {
  /**
   * Ignore one session's own entries. Without this an in-progress session seeds its own
   * prefill — log a light set and the next suggestion drops to it.
   */
  excludeSessionId?: string
}

/**
 * Prefill source: the top working set of the most recent day that has one (warmup-only
 * days fall through to older history). Undefined without history.
 */
export function lastWorkingSet(
  strengthLog: readonly StrengthLogEntry[],
  name: string,
  { excludeSessionId }: WorkingSetOptions = {},
): LoggedSet | undefined {
  const log =
    excludeSessionId == null ? strengthLog : strengthLog.filter((e) => e.sessionId !== excludeSessionId)
  return exerciseHistory(log, name).find((d) => d.topSet)?.topSet
}

/**
 * The summary a target is computed from: the log without one session's own entries (the
 * running one), so a set logged now never raises or lowers its own target. History, stats
 * and charts keep the full log via `exerciseSummary`.
 */
export function targetSummary(
  strengthLog: readonly StrengthLogEntry[],
  name: string,
  { excludeSessionId }: WorkingSetOptions = {},
): ExerciseSummary {
  const log =
    excludeSessionId == null ? strengthLog : strengthLog.filter((e) => e.sessionId !== excludeSessionId)
  return exerciseSummary(log, name)
}

const WARMUP_FRACTION = 0.6
const PLATE_STEP = 2.5

/** Warmup load ≈ 60% of the working load, rounded to the nearest 2.5 kg (at least 2.5 kg). */
export function warmupWeight(workingKg: number): number {
  return Math.max(Math.round((workingKg * WARMUP_FRACTION) / PLATE_STEP) * PLATE_STEP, PLATE_STEP)
}

/** RPE at or below which a reached target counts as "easy" → raise it. */
export const EASY_RPE = 7
/** Default load step for exercises outside the plan. */
const DEFAULT_STEP_KG = 2.5
/** Rep increase suggested for bodyweight exercises. */
const BODYWEIGHT_STEP_REPS = 1
/** Seconds increase suggested for timed exercises. */
const SECONDS_STEP = 5

/** Top-set RPE at or above which a training day counts as hard. */
export const HARD_RPE = 9
/** Hard training days in a row (without a new best) that make an exercise stalled. */
export const STALL_DAYS = 3
/** A day whose top load is at most this share of the previous training day's is a deload day. */
const DELOAD_DAY_SHARE = 0.925
/** Deload load for kg exercises: last weight × this, rounded down to the plate step. */
const DELOAD_LOAD_SHARE = 0.9
/** Deload reps/seconds for bodyweight and timed exercises: last reps × this, at least 1. */
const DELOAD_REPS_SHARE = 0.8
/** Working load on a lightened (poor recovery) day: × this, rounded down to the plate step. */
const LIGHT_LOAD_SHARE = 0.9

/**
 * Why the target is what it is: no history yet, raise it, repeat, back off after a stall
 * ('deload'), or a lighter load because recovery is poor today ('light').
 */
export type TargetHint = 'first' | 'increase' | 'hold' | 'deload' | 'light'

/** Today's target for an exercise (see nextTarget). */
export interface NextTarget {
  hint: TargetHint
  unit: ExerciseUnit
  sets?: number
  /** Load to use (0 = bodyweight); undefined when unknown (no history, no startKg). */
  weightKg?: number
  /** Reps (seconds for `seconds`); undefined for a first 'max' set. */
  reps?: number
  /** Size of the suggested raise: kg for load, reps/seconds otherwise. */
  increaseBy?: number
  /** The set this target is based on. */
  basedOn?: LoggedSet
  /**
   * One readable sentence for 'deload', 'light' and a hold forced by recovery, e.g.
   * "3 antrenmandır zor geçti, bu sefer %10 hafif". Absent for the plain hints.
   */
  reason?: string
}

/** Inputs to nextTarget beyond the exercise's own history. */
export interface TargetOptions {
  /**
   * Today's recovery adjustment (feature: lighter session on poor recovery). 'hold' = no
   * increases; 'light' = no increases and kg loads × 0.9. Absent = normal.
   */
  recovery?: RecoveryLevel
}

/** `kg` rounded down to the plate step (the small epsilon keeps 72.5 from becoming 70). */
function plateFloor(kg: number): number {
  return Math.max(Math.floor(kg / PLATE_STEP + 1e-9) * PLATE_STEP, 0)
}

/** Missed the plan's target reps, or the top set was at RPE ≥ 9. Judged on the top set. */
function isHardDay(day: ExerciseDay, targetReps: number | undefined): boolean {
  const top = day.topSet!
  return (targetReps != null && top.reps < targetReps) || (top.rpe != null && top.rpe >= HARD_RPE)
}

/**
 * A deliberate back-off against the previous training day: the top load at most 92.5% of the
 * previous one. Unloaded bodyweight and timed work have no load to compare, so there the top
 * reps/seconds count instead, and only when the day was not a max effort (RPE < 9), so a day
 * that simply went badly is not mistaken for a deload.
 */
function isDeloadDay(day: ExerciseDay, previous: ExerciseDay, unit: ExerciseUnit): boolean {
  const top = day.topSet!
  const prev = previous.topSet!
  if (prev.weightKg > 0 && top.weightKg <= prev.weightKg * DELOAD_DAY_SHARE) return true
  if (unit === 'kg') return false
  return top.reps <= prev.reps * DELOAD_DAY_SHARE && !(top.rpe != null && top.rpe >= HARD_RPE)
}

/** What a new best is measured in: e1RM for kg exercises, the best reps/seconds otherwise. */
function bestMeasure(day: ExerciseDay, unit: ExerciseUnit): number | undefined {
  if (unit === 'kg') return day.e1rm
  return Math.max(...day.workingSets.map((s) => s.reps))
}

/**
 * Stalled: the last 3 training days (newest first in `training`) were all hard, none of them is
 * a deload day, and none beat the best reached before them. Needs at least 4 training days.
 * Requiring the 3 days to contain no deload day means a deload ends the stall, and the next
 * deload can only come after 3 new hard days.
 */
function isStalled(training: readonly ExerciseDay[], unit: ExerciseUnit, targetReps: number | undefined): boolean {
  if (training.length < STALL_DAYS + 1) return false
  const recent = training.slice(0, STALL_DAYS)
  if (!recent.every((day) => isHardDay(day, targetReps))) return false
  if (recent.some((day, i) => isDeloadDay(day, training[i + 1]!, unit))) return false
  let bestBefore: number | undefined
  for (const day of training.slice(STALL_DAYS)) {
    const m = bestMeasure(day, unit)
    if (m != null && (bestBefore == null || m > bestBefore)) bestBefore = m
  }
  if (bestBefore == null) return false
  return recent.every((day) => {
    const m = bestMeasure(day, unit)
    return m == null || m <= bestBefore
  })
}

const LIGHT_REASON = 'Toparlanma düşük, bugün %10 hafif'
const HOLD_REASON = 'Toparlanma düşük, bugün artış yok'

/** A kg target lowered for poor recovery; unchanged (undefined) when it cannot go lower. */
function lightened(target: NextTarget): NextTarget | undefined {
  if (target.unit !== 'kg' || target.weightKg == null) return undefined
  const weightKg = plateFloor(target.weightKg * LIGHT_LOAD_SHARE)
  if (weightKg <= 0 || weightKg >= target.weightKg) return undefined
  return { ...target, hint: 'light', weightKg, increaseBy: undefined, reason: LIGHT_REASON }
}

/**
 * Today's target for an exercise. Days written in a lightened session are read past: they
 * are never the reference, so the target returns to the last normal working weight.
 * - 'first' — no history: plan `startKg` (kg exercises), else bodyweight/blank.
 * - 'deload' — stalled (see isStalled): kg exercises get last weight × 0.9 rounded down to
 *   2.5 kg (always strictly lower) at the same reps; bodyweight/seconds get ~20% fewer
 *   reps/seconds (at least 1) at the same load.
 * - 'increase' — the last top set reached the target reps (any count for 'max') at
 *   RPE ≤ 7: kg exercises get last weight + `stepKg`; bodyweight/seconds exercises keep
 *   the load and get more reps/seconds.
 * - 'hold' — otherwise (including a missing RPE): repeat the last weight.
 * `recovery` then removes any increase ('hold'), and for 'light' lowers kg loads × 0.9
 * rounded down to 2.5 kg ('light'). A deload is never cut a second time: it wins, and its
 * reason says so.
 */
export function nextTarget(
  planExercise: PlanExercise | undefined,
  summary: ExerciseSummary,
  { recovery }: TargetOptions = {},
): NextTarget {
  const unit = planExercise?.unit ?? summary.unit
  const sets = planExercise?.sets
  const targetReps = typeof planExercise?.reps === 'number' ? planExercise.reps : undefined
  const training = summary.history.filter((d) => d.topSet && !d.lightened)
  const last = training[0]?.topSet

  let target: NextTarget
  if (!last) {
    target = {
      hint: 'first',
      unit,
      sets,
      weightKg: unit === 'kg' ? planExercise?.startKg : 0,
      reps: targetReps,
    }
  } else if (isStalled(training, unit, targetReps)) {
    const note = recovery === 'light' ? ', toparlanma için ayrıca azaltılmadı' : ''
    if (unit === 'kg') {
      let weightKg = plateFloor(last.weightKg * DELOAD_LOAD_SHARE)
      if (weightKg >= last.weightKg) weightKg = Math.max(last.weightKg - PLATE_STEP, 0)
      return {
        hint: 'deload',
        unit,
        sets,
        weightKg,
        reps: targetReps ?? last.reps,
        basedOn: last,
        reason: `${STALL_DAYS} antrenmandır zor geçti, bu sefer %10 hafif${note}`,
      }
    }
    return {
      hint: 'deload',
      unit,
      sets,
      weightKg: last.weightKg,
      reps: Math.max(Math.round(last.reps * DELOAD_REPS_SHARE), 1),
      basedOn: last,
      reason: `${STALL_DAYS} antrenmandır zor geçti, bu sefer %20 ${unit === 'seconds' ? 'kısa' : 'az tekrar'}${note}`,
    }
  } else {
    const reached = targetReps == null || last.reps >= targetReps
    const easy = last.rpe != null && last.rpe <= EASY_RPE
    if (!reached || !easy) {
      target = { hint: 'hold', unit, sets, weightKg: last.weightKg, reps: targetReps ?? last.reps, basedOn: last }
    } else if (unit === 'kg') {
      const step = planExercise?.stepKg ?? DEFAULT_STEP_KG
      target = {
        hint: 'increase',
        unit,
        sets,
        weightKg: last.weightKg + step,
        reps: targetReps ?? last.reps,
        increaseBy: step,
        basedOn: last,
      }
    } else {
      const step = unit === 'seconds' ? SECONDS_STEP : BODYWEIGHT_STEP_REPS
      target = {
        hint: 'increase',
        unit,
        sets,
        weightKg: last.weightKg,
        reps: last.reps + step,
        increaseBy: step,
        basedOn: last,
      }
    }
  }

  if (!recovery) return target
  // No increases today: an increase becomes a repeat of the last load and reps.
  const held: NextTarget =
    target.hint === 'increase'
      ? {
          ...target,
          hint: 'hold',
          weightKg: last!.weightKg,
          reps: targetReps ?? last!.reps,
          increaseBy: undefined,
          reason: HOLD_REASON,
        }
      : target
  return (recovery === 'light' && lightened(held)) || held
}

/** The entries a session owns for one exercise (aliases resolved); never ad-hoc entries. */
export function sessionEntries(
  strengthLog: readonly StrengthLogEntry[],
  sessionId: string,
  exerciseName: string,
): StrengthLogEntry[] {
  const canonical = canonicalExerciseName(exerciseName)
  return strengthLog.filter(
    (e) => e.sessionId === sessionId && canonicalExerciseName(e.exerciseName) === canonical,
  )
}

/** Sets done vs planned for one exercise of an active session. */
export interface ExerciseProgress {
  exerciseName: string
  warmupDone: number
  workingDone: number
  targetSets: number
  done: boolean
}

/** Per-exercise and overall progress of an active session. */
export interface SessionProgress {
  exercises: ExerciseProgress[]
  /** Working sets done, each exercise capped at its target. */
  done: number
  /** Σ target sets. */
  total: number
  complete: boolean
}

/**
 * Working sets logged by `activeSessionId` per plan exercise (plan order) against the plan's
 * target sets. Exercise names are unique within a session (checked by plan.test.ts).
 */
export function sessionProgress(
  session: Session,
  strengthLog: readonly StrengthLogEntry[],
  activeSessionId: string,
): SessionProgress {
  const exercises = sessionExercises(session).map((ex) => {
    const sets = sessionEntries(strengthLog, activeSessionId, ex.name).flatMap((e) => e.sets)
    const warmupDone = sets.filter((s) => setKind(s) === 'warmup').length
    const workingDone = sets.length - warmupDone
    return {
      exerciseName: ex.name,
      warmupDone,
      workingDone,
      targetSets: ex.sets,
      done: workingDone >= ex.sets,
    }
  })
  const done = exercises.reduce((n, p) => n + Math.min(p.workingDone, p.targetSets), 0)
  const total = exercises.reduce((n, p) => n + p.targetSets, 0)
  return { exercises, done, total, complete: done >= total }
}

/** Canonical names of the exercises logged on `date` (any set kind). */
export function loggedExerciseNames(strengthLog: readonly StrengthLogEntry[], date: IsoDate): Set<string> {
  return new Set(
    strengthLog.filter((e) => e.date === date).map((e) => canonicalExerciseName(e.exerciseName)),
  )
}
