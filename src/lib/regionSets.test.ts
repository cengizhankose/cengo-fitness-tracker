import { describe, expect, it } from 'vitest'
import { plannedSetsByRegion, weeklySetsByRegion } from '@/lib/regionSets'
import type { StrengthLogEntry, StrengthSet } from '@/types/userData'

let seq = 0
function entry(exerciseName: string, date: string, sets: StrengthSet[]): StrengthLogEntry {
  seq += 1
  return { id: `e${seq}`, date, exerciseName, sets, createdAt: `${date}T07:00:00.000Z` }
}

const W = { weightKg: 50, reps: 10 }

describe('plannedSetsByRegion', () => {
  it('sums the sets of the non-optional strength blocks of the weekly template per region', () => {
    // Mon pull · Tue push · Wed shoulders-arms · Thu upper-superset · Fri short; the Saturday
    // upper-superset is optional and the legs session is not in the template.
    expect(plannedSetsByRegion()).toEqual({
      chest: 7,
      back: 10,
      shoulders: 18,
      biceps: 11,
      triceps: 11,
      legs: 0,
      core: 4,
    })
  })
})

describe('weeklySetsByRegion', () => {
  // 2026-12-28 is a Monday.
  const log = [
    entry('Bench Press', '2026-12-29', [{ ...W, kind: 'warmup' }, W, W]),
    entry('Pull Up / Lat Pulldown', '2026-12-31', [W]), // alias → Lat Pulldown → back
    entry('Weighted Chin Up', '2027-01-03', [W]), // legacy name → back
    entry('Squat', '2027-01-01', [W, W, W]),
    entry('Bench Press', '2026-12-27', [W, W]), // Sunday before: another week
    entry('Bench Press', '2027-01-04', [W]), // Monday after: another week
  ]

  it('counts working sets (no warmups) in the Monday–Sunday week, all seven regions in order', () => {
    const weeks = weeklySetsByRegion(log, '2026-12-30')
    expect(weeks.map((w) => w.region)).toEqual(['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'core'])
    expect(weeks.find((w) => w.region === 'chest')).toEqual({ region: 'chest', done: 2, planned: 7 })
    expect(weeks.find((w) => w.region === 'back')).toEqual({ region: 'back', done: 2, planned: 10 })
    // Nothing planned, more done than planned.
    expect(weeks.find((w) => w.region === 'legs')).toEqual({ region: 'legs', done: 3, planned: 0 })
    expect(weeks.find((w) => w.region === 'core')).toEqual({ region: 'core', done: 0, planned: 4 })
  })

  it('adds `other` only when an exercise outside the plan has working sets', () => {
    expect(weeklySetsByRegion(log, '2026-12-30').some((w) => w.region === 'other')).toBe(false)
    const withOther = [
      ...log,
      entry('Farmer Carry', '2026-12-30', [W, W]),
      entry('Sled Push', '2026-12-30', [{ ...W, kind: 'warmup' }]),
    ]
    expect(weeklySetsByRegion(withOther, '2026-12-30').at(-1)).toEqual({ region: 'other', done: 2, planned: 0 })
    const warmupOnly = [...log, entry('Sled Push', '2026-12-30', [{ ...W, kind: 'warmup' }])]
    expect(weeklySetsByRegion(warmupOnly, '2026-12-30')).toHaveLength(7)
  })
})
