// Whether today's training should be lighter, from this morning's Garmin numbers against the
// person's own last four weeks. Only today's row counts: a row's sleep and HRV are the night
// that ended that morning, so an older row says nothing about today.

import { formatActivityDuration } from '@/lib/activities'
import { addDays } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import type { GarminDaily } from '@/types/garminDaily'
import type { IsoDate, SessionRecovery } from '@/types/userData'

/** Days before today the personal baseline is taken from. */
export const BASELINE_DAYS = 28
/** Values a metric needs in the baseline before it is compared at all. */
export const MIN_BASELINE_VALUES = 10
/** Sleep shorter than this is a signal on its own, whatever the baseline. */
export const SHORT_SLEEP_MIN = 5 * 60
/** A resting HR signal also needs at least this many bpm above the mean. */
export const MIN_RESTING_HR_RISE = 3

/**
 * - `normal`: nothing off (0 signals);
 * - `hold`: one signal, no weight increases today;
 * - `light`: two or more, working loads × 0.9 and no increases;
 * - `unknown`: no row for today, or nothing in it that can be compared. Never a guess.
 */
export type ReadinessLevel = 'normal' | 'hold' | 'light' | 'unknown'

export interface Readiness {
  level: ReadinessLevel
  /** One readable line with numbers per signal, e.g. "HRV 48 ms, normalin 63". Empty unless hold/light. */
  reasons: string[]
}

interface Baseline {
  mean: number
  sd: number
}

/** Mean and sample SD of `metric` over the baseline window; undefined below 10 values. */
function baseline(
  days: readonly GarminDaily[],
  metric: 'sleepScore' | 'hrvNightAvg' | 'restingHr',
  today: IsoDate,
): Baseline | undefined {
  const from = addDays(today, -BASELINE_DAYS)
  const values: number[] = []
  for (const day of days) {
    const value = day[metric]
    if (value != null && day.date >= from && day.date < today) values.push(value)
  }
  if (values.length < MIN_BASELINE_VALUES) return undefined
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const variance = values.reduce((a, v) => a + (v - mean) ** 2, 0) / (values.length - 1)
  return { mean, sd: Math.sqrt(variance) }
}

const whole = (n: number) => formatNumber(Math.round(n), 0)

/**
 * Today's readiness from Garmin (`days` = every pulled day, any order). Signals, each against
 * the mean and SD of the 28 days before today (today excluded, at least 10 values per metric):
 * - sleep (one signal in total): under 5 h, or sleep score below mean − 1 SD;
 * - HRV night average below mean − 1 SD;
 * - resting HR above mean + 1 SD and at least 3 bpm above the mean.
 */
export function readiness(days: readonly GarminDaily[], today: IsoDate): Readiness {
  const row = days.find((d) => d.date === today)
  if (!row) return { level: 'unknown', reasons: [] }

  const reasons: string[] = []
  let compared = false

  const sleepScore = row.sleepScore != null ? baseline(days, 'sleepScore', today) : undefined
  if (row.sleepMin != null || sleepScore) compared = true
  if (row.sleepMin != null && row.sleepMin < SHORT_SLEEP_MIN) {
    reasons.push(`Uyku ${formatActivityDuration(row.sleepMin)}, 5 saatin altında`)
  } else if (sleepScore && row.sleepScore! < sleepScore.mean - sleepScore.sd) {
    reasons.push(`Uyku skoru ${whole(row.sleepScore!)}, normalin ${whole(sleepScore.mean)}`)
  }

  const hrv = baseline(days, 'hrvNightAvg', today)
  if (row.hrvNightAvg != null && hrv) {
    compared = true
    if (row.hrvNightAvg < hrv.mean - hrv.sd) {
      reasons.push(`HRV ${whole(row.hrvNightAvg)} ms, normalin ${whole(hrv.mean)}`)
    }
  }

  const rhr = baseline(days, 'restingHr', today)
  if (row.restingHr != null && rhr) {
    compared = true
    if (row.restingHr > rhr.mean + rhr.sd && row.restingHr - rhr.mean >= MIN_RESTING_HR_RISE) {
      reasons.push(`Dinlenik nabız ${whole(row.restingHr)}, normalin ${whole(rhr.mean)}`)
    }
  }

  if (reasons.length >= 2) return { level: 'light', reasons }
  if (reasons.length === 1) return { level: 'hold', reasons }
  return { level: compared ? 'normal' : 'unknown', reasons: [] }
}

/** What a session started now stores: the adjustment for hold/light, nothing otherwise. */
export function sessionRecovery({ level, reasons }: Readiness): SessionRecovery | undefined {
  return level === 'hold' || level === 'light' ? { level, reasons } : undefined
}

/** The effect of a recovery level in a few words. */
export const RECOVERY_EFFECT: Record<SessionRecovery['level'], string> = {
  hold: 'bugün artış yok',
  light: 'bugün ağırlıklar %10 hafif',
}
