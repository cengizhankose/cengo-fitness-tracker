// Small view-model helpers for the Bugün screen: which state the session block is in, target
// labels, the run line, the active session's progress and what comes next. Data shaping itself
// lives in the pure libs (plan, exerciseStats, week, weight); these only turn their results into
// what the blocks display.

import { addDays, formatShortDate } from '@/lib/dates'
import { formatSet, kg } from '@/lib/format'
import { blocksForDate, longRunTargetKm, plan, sessionById, sessionExercises } from '@/lib/plan'
import { sessionEntries, setKind } from '@/lib/exerciseStats'
import type { ExerciseDay, NextTarget } from '@/lib/exerciseStats'
import { describeBlock } from '@/components/plan/blockText'
import type { WeekDayOverview } from '@/lib/week'
import type { ChecklistKey, DayBlock, RunBlock, Session } from '@/types/plan'
import type { ActiveSession, FinishedSession, IsoDate, StrengthLogEntry } from '@/types/userData'

/** Whether a planned block already has a matching activity logged today. */
export function doneToday(day: WeekDayOverview | undefined, block: DayBlock): boolean {
  if (block.type === 'run') return day?.runDone ?? false
  if (block.type === 'football') return day?.otherActivityDone ?? false
  return day?.strengthDone ?? false
}

/**
 * What the session block shows. A running session always wins, then strength already logged
 * today, then the day's plan: its strength session, an optional day (Saturday), a run as the
 * day's only block (Sunday), or rest.
 */
export type TodayMode =
  | { kind: 'active' }
  | { kind: 'done' }
  | { kind: 'planned'; session: Session }
  | { kind: 'optional' }
  | { kind: 'run'; run: RunBlock }
  | { kind: 'rest' }

export function todayMode(blocks: readonly DayBlock[], hasActive: boolean, loggedToday: boolean): TodayMode {
  if (hasActive) return { kind: 'active' }
  if (loggedToday) return { kind: 'done' }
  const strength = blocks.find((b) => b.type === 'strength' && !b.optional)
  const session = strength?.type === 'strength' ? sessionById(strength.sessionId) : undefined
  if (session) return { kind: 'planned', session }
  if (blocks.length > 0 && blocks.every((b) => b.optional)) return { kind: 'optional' }
  const run = blocks.find((b): b is RunBlock => b.type === 'run')
  return run ? { kind: 'run', run } : { kind: 'rest' }
}

/** The day's blocks shown as their own rows under the session block (not part of it). */
export function otherBlocks(blocks: readonly DayBlock[], mode: TodayMode): DayBlock[] {
  if (mode.kind === 'optional') return []
  return blocks.filter((b) => b.type !== 'strength' && !(mode.kind === 'run' && b === mode.run))
}

/** Days ahead searched for the next planned day. */
const LOOKAHEAD_DAYS = 7

/**
 * The next planned day after `today` as one line: "Yarın · Push · 45 dk",
 * "Paz 3 Oca · Grup koşusu · 8 km", "Yarın · Seçmeli gün".
 */
export function nextPlannedText(today: IsoDate): string | undefined {
  for (let i = 1; i <= LOOKAHEAD_DAYS; i++) {
    const date = addDays(today, i)
    const blocks = blocksForDate(date)
    if (blocks.length === 0) continue
    const when = i === 1 ? 'Yarın' : formatShortDate(date)
    if (blocks.every((b) => b.optional)) return `${when} · Seçmeli gün`
    const main = blocks.find((b) => !b.optional)!
    const { title, detail } = describeBlock(main, longRunTargetKm(date))
    return [when, title, detail].filter(Boolean).join(' · ')
  }
  return undefined
}

/** Short names of the daily ticks for the folded "Günlük" row. */
export const CHECK_SHORT: Record<ChecklistKey, string> = {
  completedWorkout: 'Antrenman',
  hitProteinTarget: 'Protein',
  inBedByMidnight: 'Uyku',
}

/** Today's target as "80 kg × 5" / "+5 kg × 8" / "max tekrar" / "45 sn"; "—" for an unknown load. */
export function formatTarget(target: NextTarget): string {
  const { unit, weightKg, reps } = target
  if (unit === 'seconds') return reps == null ? '— sn' : `${reps} sn`
  if (unit === 'bodyweight') {
    if (reps == null) return (weightKg ?? 0) > 0 ? `+${kg(weightKg)} × max` : 'max tekrar'
    return formatSet({ weightKg: weightKg ?? 0, reps }, 'bodyweight')
  }
  if (weightKg == null || reps == null) return `${kg(weightKg)} × ${reps ?? 'max'}`
  return formatSet({ weightKg, reps }, 'kg')
}

/** Suggested raise as a short badge text ("+2,5 kg", "+1 tekrar", "+5 sn"). */
export function formatIncrease(target: NextTarget): string | undefined {
  if (target.hint !== 'increase' || target.increaseBy == null) return undefined
  if (target.unit === 'kg') return `+${kg(target.increaseBy)}`
  return target.unit === 'seconds' ? `+${target.increaseBy} sn` : `+${target.increaseBy} tekrar`
}

/** The HR rule every run follows, from the plan's numbers. */
export const RUN_HR_RULE = `Nabız ${plan.runRule.hrEasyMax} altı; ${plan.runRule.hrWalkAbove}'yi geçerse yürü`

/** What a run block asks for on `date`: this week's long-run distance ("8 km", "12–14 km") or its duration. */
export function runTargetLabel(block: RunBlock, date: IsoDate): string | undefined {
  return describeBlock(block, longRunTargetKm(date)).detail
}

/** Exercises of the running session with all target working sets logged, out of all listed. */
export function activeSessionProgress(
  active: ActiveSession,
  strengthLog: readonly StrengthLogEntry[],
): { done: number; total: number } {
  const session = sessionById(active.planSessionId)
  const targetSets = new Map(session ? sessionExercises(session).map((ex) => [ex.name, ex.sets]) : [])
  const done = active.exerciseNames.filter((name) => {
    const working = sessionEntries(strengthLog, active.id, name)
      .flatMap((e) => e.sets)
      .filter((s) => setKind(s) === 'working').length
    return working >= (targetSets.get(name) ?? 1)
  }).length
  return { done, total: active.exerciseNames.length }
}

/** Title of the done card when nothing matches a plan session. */
export const LOGGED_FALLBACK_TITLE = 'Bugünkü antrenman'

/**
 * Title for what was logged today. When every set comes from one finished session, its
 * FinishedSession record names the plan session. Otherwise it is derived from the exercise
 * set: a plan session listing every logged name, preferring the day's planned one. Without
 * session ids the day's planned title is used only when every logged exercise belongs to it.
 */
export function loggedTitle(
  days: readonly ExerciseDay[],
  daySession: Session | undefined,
  finished?: Readonly<Record<string, FinishedSession>>,
): string {
  const ids = new Set(days.flatMap((d) => d.sets.map((s) => s.sessionId)))
  if (ids.size === 1) {
    const [id] = ids
    const recorded = id ? finished?.[id] : undefined
    if (recorded) return sessionById(recorded.planSessionId)?.title ?? 'Serbest antrenman'
  }
  const names = days.map((d) => d.exerciseName)
  const covers = (session: Session) => {
    const listed = new Set(sessionExercises(session).map((ex) => ex.name))
    return names.every((n) => listed.has(n))
  }
  if (daySession && covers(daySession)) return daySession.title
  const fromSession = days.length > 0 && days.every((d) => d.sets.every((s) => s.sessionId != null))
  if (fromSession) {
    const match = plan.sessions.find(covers)
    if (match) return match.title
  }
  return LOGGED_FALLBACK_TITLE
}
