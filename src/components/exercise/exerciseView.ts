// Display helpers shared by the exercise list and detail screens. Data shaping lives in
// lib/exerciseStats; this file only turns those results into short Turkish strings.

import { DAY_LABEL_TR, addDays, dayNameOf, formatDayMonth } from '@/lib/dates'
import { EASY_RPE } from '@/lib/exerciseStats'
import type { ExerciseDay, ExerciseSummary, NextTarget } from '@/lib/exerciseStats'
import { formatNumber, formatSet, formatSetsReps, kg } from '@/lib/format'
import { blocksForDate, canonicalExerciseName, plan, sessionExercises } from '@/lib/plan'
import type { DayName, ExerciseUnit, PlanExercise, Session } from '@/types/plan'
import type { IsoDate, StrengthSet } from '@/types/userData'

/** "80 kg × 5 · RPE 9" — a set with its effort when recorded. */
export function formatSetWithEffort(set: StrengthSet, unit: ExerciseUnit): string {
  const text = formatSet(set, unit)
  return set.rpe != null ? `${text} · RPE ${formatNumber(set.rpe)}` : text
}

/**
 * A set split for a big Stat number: 42,5 + "kg × 12" · 8 + "tekrar · +10 kg" · 45 + "sn".
 * Keeps the large numerals short enough for a half-width cell at 390 px.
 */
export function setStatParts(set: StrengthSet, unit: ExerciseUnit): { value: number; unit: string } {
  switch (unit) {
    case 'kg':
      return { value: set.weightKg, unit: `kg × ${set.reps}` }
    case 'bodyweight':
      return { value: set.reps, unit: set.weightKg > 0 ? `tekrar · +${kg(set.weightKg)}` : 'tekrar' }
    case 'seconds':
      return { value: set.reps, unit: 'sn' }
  }
}

/** "80 kg × 5 · RPE 9 · 16 Kas", or "Henüz kayıt yok" without a training day. */
export function lastTopSetLine(summary: ExerciseSummary): string {
  const top = summary.last?.topSet
  if (!summary.last || !top) return 'Henüz kayıt yok'
  return `${formatSetWithEffort(top, summary.unit)} · ${formatDayMonth(summary.last.date)}`
}

/** What the progress charts and sparklines plot for a unit. */
export interface Metric {
  /** Chart title. */
  title: string
  /** Series name in the tooltip. */
  series: string
  /** Unit suffix. */
  unit: string
}

/** Top-set load for kg exercises; reps (seconds) for bodyweight (timed) exercises. */
export function metricFor(unit: ExerciseUnit): Metric {
  switch (unit) {
    case 'kg':
      return { title: 'Ağırlık', series: 'En ağır set', unit: 'kg' }
    case 'bodyweight':
      return { title: 'Tekrar', series: 'En iyi set', unit: 'tekrar' }
    case 'seconds':
      return { title: 'Süre', series: 'En uzun set', unit: 'sn' }
  }
}

/** The plotted value of a day's top set (see metricFor); undefined for warmup-only days. */
export function dayMetric(day: ExerciseDay): number | undefined {
  const top = day.topSet
  if (!top) return undefined
  return day.unit === 'kg' ? top.weightKg : top.reps
}

/** Training days (with a top set) oldest first — the x axis of every progress view. */
export function trainingDaysOldestFirst(summary: ExerciseSummary): ExerciseDay[] {
  return summary.history.filter((d) => d.topSet).reverse()
}

/** "880 kg", "24 tekrar" or "90 sn", matching how lib/exerciseStats sums the day. */
export function formatVolume(day: ExerciseDay): string {
  if (day.unit === 'seconds') return `${formatNumber(day.volume)} sn`
  if (day.workingSets.some((s) => s.weightKg > 0)) return kg(day.volume)
  return `${formatNumber(day.volume)} tekrar`
}

/** One session of the plan that contains an exercise, with the weekdays it is scheduled on. */
export interface PlanPlacement {
  session: Session
  exercise: PlanExercise
  days: { day: DayName; optional: boolean }[]
}

/** Every plan session containing the exercise (aliases resolved), in plan order. */
export function planPlacements(name: string): PlanPlacement[] {
  const canonical = canonicalExerciseName(name)
  return plan.sessions.flatMap((session) => {
    const exercise = sessionExercises(session).find((e) => e.name === canonical)
    if (!exercise) return []
    const days = plan.weeklyTemplate.flatMap((d) =>
      d.blocks
        .filter((b) => b.type === 'strength' && b.sessionId === session.id)
        .map((b) => ({ day: d.day, optional: b.optional === true })),
    )
    return [{ session, exercise, days }]
  })
}

/** "Push · Salı", "Üst vücut superset · Perşembe, Cumartesi (isteğe bağlı)". */
export function placementLabel({ session, days }: PlanPlacement): string {
  if (days.length === 0) return session.title
  const when = days
    .map((d) => (d.optional ? `${DAY_LABEL_TR[d.day]} (isteğe bağlı)` : DAY_LABEL_TR[d.day]))
    .join(', ')
  return `${session.title} · ${when}`
}

/** "1 × 5" from the plan prescription; "12 tekrar" for exercises outside the plan. */
export function targetPrescription(target: NextTarget, planExercise: PlanExercise | undefined): string {
  const reps = target.reps ?? planExercise?.reps
  if (target.sets != null && reps != null) return formatSetsReps(target.sets, reps, target.unit)
  if (target.reps == null) return '—'
  return target.unit === 'seconds' ? `${target.reps} sn` : `${target.reps} tekrar`
}

/** "80 kg", "+10 kg", "Vücut ağırlığı", "Sen seç"; undefined for timed exercises. */
export function targetLoad(target: NextTarget): string | undefined {
  switch (target.unit) {
    case 'seconds':
      return undefined
    case 'bodyweight':
      return target.weightKg != null && target.weightKg > 0 ? `+${kg(target.weightKg)}` : 'Vücut ağırlığı'
    case 'kg':
      return target.weightKg != null ? kg(target.weightKg) : 'Sen seç'
  }
}

/** One short sentence explaining the target: first time, hold, or raise it. */
export function targetHint(target: NextTarget): string {
  switch (target.hint) {
    case 'first':
      if (target.unit === 'kg') {
        return target.weightKg != null
          ? `İlk kez: ${kg(target.weightKg)} ile başla.`
          : 'İlk kez: rahat bir ağırlıkla başla.'
      }
      return target.unit === 'seconds' ? 'İlk kez: hedef süreyi dene.' : 'İlk kez: vücut ağırlığıyla başla.'
    case 'hold':
      return target.reason
        ? `${target.reason}.`
        : `Aynı yükle devam; hedefi RPE ${EASY_RPE} veya altında yapınca artır.`
    case 'deload':
    case 'light':
      return `${target.reason}.`
    case 'increase': {
      const by = target.increaseBy ?? 0
      if (target.unit === 'kg') return `Kolay geldi: +${kg(by)}, ${kg(target.weightKg)} dene.`
      if (target.unit === 'seconds') return `Kolay geldi: +${by} sn dene.`
      return `Kolay geldi: +${by} tekrar dene.`
    }
  }
}

/** Where the next target of an exercise applies. */
export interface UpcomingSession {
  /** Undefined for a free session or an exercise outside the plan. */
  placement?: PlanPlacement
  /** "Sürüyor", "Bugün", "Yarın", "Salı", "Cumartesi · isteğe bağlı"; undefined when unscheduled. */
  when?: string
  /** The day it applies to; undefined when unscheduled. */
  date?: IsoDate
  /** The running session contains the exercise. */
  running: boolean
}

/** Days ahead (today included) searched for the next planned session. */
const LOOKAHEAD_DAYS = 7

/**
 * The session the exercise's next target is for: the running session when it contains the
 * exercise, else the next day of the weekly template (today first, unless the exercise was
 * already done today) with a non-optional session containing it, else an optional one, else
 * the first plan session without a day.
 */
export function upcomingSession(
  placements: readonly PlanPlacement[],
  today: IsoDate,
  { runningPlanSessionId, doneToday }: { runningPlanSessionId?: string; doneToday: boolean },
): UpcomingSession {
  if (runningPlanSessionId != null) {
    const placement = placements.find((p) => p.session.id === runningPlanSessionId)
    return { placement, when: 'Sürüyor', date: today, running: true }
  }
  for (const optional of [false, true]) {
    const first = doneToday ? 1 : 0
    for (let i = first; i < first + LOOKAHEAD_DAYS; i++) {
      const date = addDays(today, i)
      for (const block of blocksForDate(date)) {
        if (block.type !== 'strength' || (block.optional === true) !== optional) continue
        const placement = placements.find((p) => p.session.id === block.sessionId)
        if (!placement) continue
        const day = i === 0 ? 'Bugün' : i === 1 ? 'Yarın' : DAY_LABEL_TR[dayNameOf(date)]
        return { placement, when: optional ? `${day} · isteğe bağlı` : day, date, running: false }
      }
    }
  }
  return { placement: placements[0], running: false }
}

/**
 * A day's sets on one line: working sets grouped by load ("10 kg × 15, 15, 12"), their RPEs
 * and the warmup count. Every set stays in the day view behind the row.
 */
export function compactSets(day: ExerciseDay): { sets: string; effort?: string } {
  const groups: string[] = []
  if (day.unit === 'kg') {
    let weight: number | undefined
    let reps: number[] = []
    const flush = () => {
      if (weight != null) groups.push(`${kg(weight)} × ${reps.join(', ')}`)
    }
    for (const set of day.workingSets) {
      if (set.weightKg !== weight) {
        flush()
        weight = set.weightKg
        reps = []
      }
      reps.push(set.reps)
    }
    flush()
  } else {
    for (const set of day.workingSets) groups.push(formatSet(set, day.unit))
  }
  const warmups = day.sets.length - day.workingSets.length
  if (warmups > 0) groups.push(`${warmups} ısınma`)
  const rpes = day.workingSets.map((s) => s.rpe)
  const effort = rpes.some((r) => r != null)
    ? `RPE ${rpes.map((r) => (r != null ? formatNumber(r) : '–')).join(', ')}`
    : undefined
  return { sets: groups.join(' · '), effort }
}

/** A catalog row's badge: only what changes the next decision. */
export type RowDecision =
  | { kind: 'raise'; target: NextTarget }
  | { kind: 'lighter'; text: string }
  | { kind: 'record' }

/** "+2,5 kg", "+1 tekrar", "+5 sn". */
export function formatIncreaseBy(target: NextTarget): string {
  const by = target.increaseBy ?? 0
  if (target.unit === 'kg') return `+${kg(by)}`
  return target.unit === 'seconds' ? `+${by} sn` : `+${by} tekrar`
}

/**
 * The badge for a catalog row: a stall's back-off ("%10 hafif") first, then a raise, then a
 * record set on the last training day. A lighter load from today's recovery is not per
 * exercise and is said once above the list instead.
 */
export function rowDecision(target: NextTarget, recordOnLastDay: boolean): RowDecision | undefined {
  if (target.hint === 'deload') return { kind: 'lighter', text: target.unit === 'kg' ? '%10 hafif' : '%20 az' }
  if (target.hint === 'increase') return { kind: 'raise', target }
  if (recordOnLastDay) return { kind: 'record' }
  return undefined
}
