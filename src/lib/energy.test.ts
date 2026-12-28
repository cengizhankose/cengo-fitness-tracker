import { describe, expect, it } from 'vitest'
import { addDays } from '@/lib/dates'
import { garminBurnAverage, isCompleteDay, maintenanceEstimate, missingText } from '@/lib/energy'
import type { GarminDaily } from '@/types/garminDaily'
import type { NutritionDay } from '@/types/nutritionDaily'
import type { CheckIn } from '@/types/userData'

const TODAY = '2026-12-28'
const FIRST = addDays(TODAY, -20)

const weighIns = (points: Array<[offsetFromFirst: number, kg: number]>): Record<string, CheckIn> =>
  Object.fromEntries(
    points.map(([offset, kg]) => {
      const date = addDays(FIRST, offset)
      return [date, { date, weightKg: kg, createdAt: `${date}T06:00:00.000Z`, updatedAt: `${date}T06:00:00.000Z` }]
    }),
  )

const nutritionDay = (date: string, kcal: number, meals = 3): NutritionDay => ({
  date,
  kcal,
  meals: Array.from({ length: meals }, (_, i) => ({ time: `${10 + i}:00`, name: `Meal ${i + 1}`, kcal: kcal / meals })),
  updatedAt: `${date}T21:00:00.000Z`,
})

/** `count` complete 2000-kcal days starting at the first weigh-in. */
const intake = (count: number, kcal = 2000) =>
  Array.from({ length: count }, (_, i) => nutritionDay(addDays(FIRST, i), kcal))

/** Exactly the minimum: 5 weigh-ins over exactly 14 days, losing 0,05 kg a day on a straight line. */
const LINE = weighIns([0, 4, 7, 11, 14].map((x) => [x, 90 - 0.05 * x]))

describe('maintenanceEstimate', () => {
  it('with one weigh-in says calmly what is missing', () => {
    const one = weighIns([[20, 92.4]])
    const est = maintenanceEstimate([], one, TODAY)
    expect(est).toEqual({ status: 'missing', missing: { weighIns: 4, spanDays: 14, completeDays: 10 } })
    if (est.status !== 'missing') return
    expect(missingText(est.missing)).toBe('Hesap için 4 tartı ve 10 öğün günü daha gerekli, tartılar en az 14 güne yayılmalı')
  })

  it('at the threshold gives intake − trend × 7700, rounded to 50, with the widest range', () => {
    const est = maintenanceEstimate(intake(10), LINE, TODAY)
    // 2000 + 0,05 × 7700 = 2385 → 2400; a perfect line and flat intake leave only the floor (±150).
    expect(est).toEqual({
      status: 'ready',
      kcal: 2400,
      low: 2250,
      high: 2550,
      intakeKcal: 2000,
      trendKgPerWeek: -0.35,
      weighIns: 5,
      completeDays: 10,
    })
  })

  it('one short on any requirement gives no number, only what is missing', () => {
    expect(maintenanceEstimate(intake(9), LINE, TODAY)).toEqual({
      status: 'missing',
      missing: { weighIns: 0, spanDays: 0, completeDays: 1 },
    })
    expect(missingText({ weighIns: 0, spanDays: 0, completeDays: 1 })).toBe('Hesap için 1 öğün günü daha gerekli')

    const shortSpan = weighIns([0, 4, 7, 11, 13].map((x) => [x, 90 - 0.05 * x]))
    expect(maintenanceEstimate(intake(13), shortSpan, TODAY)).toEqual({
      status: 'missing',
      missing: { weighIns: 0, spanDays: 1, completeDays: 0 },
    })
    expect(missingText({ weighIns: 0, spanDays: 1, completeDays: 0 })).toBe('Hesap için tartılar en az 14 güne yayılmalı')

    const four = weighIns([0, 4, 7, 14].map((x) => [x, 90 - 0.05 * x]))
    expect(maintenanceEstimate(intake(10), four, TODAY)).toMatchObject({ missing: { weighIns: 1 } })
  })

  it('counts only complete days before today inside the weigh-in span', () => {
    const days = [
      ...intake(9),
      nutritionDay(addDays(FIRST, 9), 1900, 1), // one meal
      nutritionDay(addDays(FIRST, 10), 1100), // under 1200 kcal
      nutritionDay(addDays(FIRST, 15), 2000), // after the last weigh-in
      nutritionDay(addDays(FIRST, -1), 2000), // before the first weigh-in
    ]
    expect(maintenanceEstimate(days, LINE, TODAY)).toMatchObject({ missing: { completeDays: 1 } })
    expect(isCompleteDay(nutritionDay(TODAY, 2500), TODAY)).toBe(false)
  })

  it('ignores weigh-ins older than 28 days', () => {
    const withOld = { ...weighIns([[-30, 95]]), ...weighIns([[20, 92]]) }
    expect(maintenanceEstimate([], withOld, TODAY)).toMatchObject({ missing: { weighIns: 4 } })
  })

  it('the range narrows with more data and widens with noise', () => {
    // A weigh-in every day for 3 weeks and 20 complete days: ±100 instead of ±150.
    const many = weighIns(Array.from({ length: 21 }, (_, x) => [x, 90 - 0.05 * x]))
    const more = maintenanceEstimate(intake(20), many, TODAY)
    expect(more).toMatchObject({ status: 'ready', kcal: 2400, low: 2300, high: 2500, weighIns: 21, completeDays: 20 })

    const noisy = maintenanceEstimate(
      intake(10).map((d, i) => ({ ...d, kcal: i % 2 ? 2600 : 1400 })),
      LINE,
      TODAY,
    )
    if (noisy.status !== 'ready') throw new Error('expected an estimate')
    expect(noisy.high - noisy.low).toBeGreaterThan(300)
  })
})

describe('garminBurnAverage', () => {
  const garmin = (offset: number, totalKcal?: number): GarminDaily => ({
    date: addDays(TODAY, offset),
    totalKcal,
    updatedAt: `${addDays(TODAY, offset)}T21:00:00.000Z`,
  })

  it('averages the 14 days before today, leaving out days under 1600 kcal (watch not worn)', () => {
    const days = [
      garmin(0, 9000), // today
      garmin(-1, 2600),
      garmin(-2, 2700),
      garmin(-3, 1200), // not worn all day
      garmin(-4, 2800),
      garmin(-5),
      garmin(-14, 2500),
      garmin(-15, 9000), // too old
    ]
    expect(garminBurnAverage(days, TODAY)).toBeUndefined()
    expect(garminBurnAverage([...days, garmin(-6, 2900)], TODAY)).toEqual({ kcal: 2700, days: 5 })
  })
})
