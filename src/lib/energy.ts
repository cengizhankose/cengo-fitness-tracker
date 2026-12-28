// Real maintenance calories from what was eaten (kaloli-bot) and how the weight moved, with
// Garmin's burn estimate as context. A number is only given when the data supports it.

import { addDays, diffDays } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { weightSeries } from '@/lib/weight'
import type { GarminDaily } from '@/types/garminDaily'
import type { NutritionDay } from '@/types/nutritionDaily'
import type { CheckIn, IsoDate } from '@/types/userData'

/** Days before today the estimate looks back over. */
export const ENERGY_WINDOW_DAYS = 28
export const MIN_WEIGH_INS = 5
/** Days between the first and the last weigh-in. */
export const MIN_SPAN_DAYS = 14
export const MIN_COMPLETE_DAYS = 10
/** A complete day: before today, at least this many meals and this many kcal logged. */
export const COMPLETE_DAY_MIN_MEALS = 2
export const COMPLETE_DAY_MIN_KCAL = 1200
/** Energy in one kg of body weight change. */
export const KCAL_PER_KG = 7700
/** Smallest half-width of the range, at the minimum data (5 weigh-ins + 10 days); narrows with more. */
const BASE_HALF_WIDTH_KCAL = 150
const ROUND_TO_KCAL = 50

const roundTo = (n: number, step: number) => Math.round(n / step) * step

/** Whether a logged day is complete enough to stand for a whole day's intake. */
export function isCompleteDay(day: NutritionDay, today: IsoDate): boolean {
  return day.date < today && day.meals.length >= COMPLETE_DAY_MIN_MEALS && day.kcal >= COMPLETE_DAY_MIN_KCAL
}

/** How much is still missing before an estimate can be given; every field ≥ 0. */
export interface EnergyMissing {
  weighIns: number
  /** Days the weigh-ins still have to spread over. */
  spanDays: number
  completeDays: number
}

export type MaintenanceEstimate =
  | {
      status: 'ready'
      /** Rounded to 50 kcal. */
      kcal: number
      low: number
      high: number
      /** Average intake on the complete days. */
      intakeKcal: number
      /** Least-squares weight trend, kg per week (negative = losing). */
      trendKgPerWeek: number
      weighIns: number
      completeDays: number
    }
  | { status: 'missing'; missing: EnergyMissing }

/**
 * Maintenance over the last 28 days: average intake on complete days minus the weight trend
 * (kg/day, least squares over the weigh-ins) × 7700. Weigh-ins count from 28 days ago through
 * today; complete days are the days before today inside the weigh-in span. Needs ≥ 5 weigh-ins
 * spanning ≥ 14 days and ≥ 10 complete days; otherwise says exactly what is missing. The range
 * is ±2 standard errors (weight slope and intake combined), never narrower than 150 kcal at the
 * minimum data, narrowing with the square root of the data, rounded out to 50 kcal.
 */
export function maintenanceEstimate(
  nutrition: readonly NutritionDay[],
  checkIns: Readonly<Record<IsoDate, CheckIn>>,
  today: IsoDate,
): MaintenanceEstimate {
  const from = addDays(today, -ENERGY_WINDOW_DAYS)
  const weighIns = weightSeries(checkIns).filter((p) => p.date >= from && p.date <= today)
  const first = weighIns[0]?.date
  const last = weighIns.at(-1)?.date
  const span = first && last ? diffDays(last, first) : 0
  const complete =
    first && last
      ? nutrition.filter((d) => d.date >= first && d.date <= last && isCompleteDay(d, today))
      : []

  const missing: EnergyMissing = {
    weighIns: Math.max(0, MIN_WEIGH_INS - weighIns.length),
    spanDays: Math.max(0, MIN_SPAN_DAYS - span),
    completeDays: Math.max(0, MIN_COMPLETE_DAYS - complete.length),
  }
  if (missing.weighIns || missing.spanDays || missing.completeDays) return { status: 'missing', missing }

  // Weight trend: least squares of kg on days since the first weigh-in.
  const n = weighIns.length
  const xs = weighIns.map((p) => diffDays(p.date, first!))
  const ys = weighIns.map((p) => p.value)
  const mx = xs.reduce((a, b) => a + b, 0) / n
  const my = ys.reduce((a, b) => a + b, 0) / n
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0)
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (ys[i]! - my), 0) / sxx
  const ssr = xs.reduce((a, x, i) => a + (ys[i]! - (my + slope * (x - mx))) ** 2, 0)
  const slopeSe = Math.sqrt(ssr / (n - 2) / sxx)

  const m = complete.length
  const intake = complete.reduce((a, d) => a + d.kcal, 0) / m
  const intakeSd = Math.sqrt(complete.reduce((a, d) => a + (d.kcal - intake) ** 2, 0) / (m - 1))

  const maintenance = intake - slope * KCAL_PER_KG
  const statistical = 2 * Math.hypot(slopeSe * KCAL_PER_KG, intakeSd / Math.sqrt(m))
  const floor = BASE_HALF_WIDTH_KCAL * Math.sqrt((MIN_WEIGH_INS + MIN_COMPLETE_DAYS) / (n + m))
  const halfWidth = Math.ceil(Math.max(statistical, floor) / ROUND_TO_KCAL) * ROUND_TO_KCAL
  const kcal = roundTo(maintenance, ROUND_TO_KCAL)

  return {
    status: 'ready',
    kcal,
    low: kcal - halfWidth,
    high: kcal + halfWidth,
    intakeKcal: Math.round(intake),
    trendKgPerWeek: Math.round(slope * 7 * 100) / 100,
    weighIns: n,
    completeDays: m,
  }
}

/** "Hesap için 4 tartı ve 2 öğün günü daha gerekli", plus the span when that is short too. */
export function missingText({ weighIns, spanDays, completeDays }: EnergyMissing): string {
  const parts: string[] = []
  if (weighIns > 0) parts.push(`${weighIns} tartı`)
  if (completeDays > 0) parts.push(`${completeDays} öğün günü`)
  const spread = `tartılar en az ${MIN_SPAN_DAYS} güne yayılmalı`
  if (parts.length === 0) return `Hesap için ${spread}`
  const base = `Hesap için ${parts.join(' ve ')} daha gerekli`
  return spanDays > 0 ? `${base}, ${spread}` : base
}

/** Days back the Garmin context average looks at (today excluded). */
export const GARMIN_WINDOW_DAYS = 14
/** Days under this many kcal are left out: the watch was not worn all day. */
export const GARMIN_MIN_DAY_KCAL = 1600
export const GARMIN_MIN_DAYS = 5

/**
 * Garmin's own estimate of daily burn, as context only: the average `totalKcal` of the 14
 * days before today, leaving out days under 1600 kcal. Undefined with fewer than 5 such days.
 */
export function garminBurnAverage(
  days: readonly GarminDaily[],
  today: IsoDate,
): { kcal: number; days: number } | undefined {
  const from = addDays(today, -GARMIN_WINDOW_DAYS)
  const values = days
    .filter((d) => d.date >= from && d.date < today && d.totalKcal != null && d.totalKcal >= GARMIN_MIN_DAY_KCAL)
    .map((d) => d.totalKcal!)
  if (values.length < GARMIN_MIN_DAYS) return undefined
  return { kcal: roundTo(values.reduce((a, b) => a + b, 0) / values.length, ROUND_TO_KCAL), days: values.length }
}

/** "2.650 kcal". */
export function formatKcal(kcal: number): string {
  return `${formatNumber(kcal, 0)} kcal`
}
