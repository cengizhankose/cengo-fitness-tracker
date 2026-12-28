import { describe, expect, it } from 'vitest'
import { addDays } from '@/lib/dates'
import { readiness, sessionRecovery } from '@/lib/readiness'
import type { GarminDaily } from '@/types/garminDaily'

const TODAY = '2026-12-28'

/** 20 baseline days before today: sleep score 76–80, HRV 60–66, resting HR 50–52, 7 h sleep. */
function baselineDays(count = 20, over: Partial<GarminDaily> = {}): GarminDaily[] {
  return Array.from({ length: count }, (_, i) => ({
    date: addDays(TODAY, -(i + 1)),
    sleepMin: 420,
    sleepScore: 76 + (i % 5),
    hrvNightAvg: 60 + (i % 7),
    restingHr: 50 + (i % 3),
    updatedAt: `${addDays(TODAY, -(i + 1))}T08:00:00.000Z`,
    ...over,
  }))
}

const todayRow = (over: Partial<GarminDaily>): GarminDaily => ({
  date: TODAY,
  sleepMin: 430,
  sleepScore: 79,
  hrvNightAvg: 63,
  restingHr: 51,
  updatedAt: `${TODAY}T08:00:00.000Z`,
  ...over,
})

describe('readiness', () => {
  it('is normal when today matches the personal baseline', () => {
    expect(readiness([...baselineDays(), todayRow({})], TODAY)).toEqual({ level: 'normal', reasons: [] })
  })

  it('is unknown without a row for today: a stale row never counts', () => {
    const stale = todayRow({ date: addDays(TODAY, -1), hrvNightAvg: 30, sleepMin: 200 })
    expect(readiness([...baselineDays().slice(1), stale], TODAY)).toEqual({ level: 'unknown', reasons: [] })
  })

  it('is unknown when today has nothing that can be compared', () => {
    // Only 9 baseline values per metric and no sleep duration today.
    const row = todayRow({ sleepMin: undefined, hrvNightAvg: 30, restingHr: 70, sleepScore: 40 })
    expect(readiness([...baselineDays(9), row], TODAY).level).toBe('unknown')
  })

  it('one signal → hold, with the numbers in the reason', () => {
    const r = readiness([...baselineDays(), todayRow({ hrvNightAvg: 48 })], TODAY)
    expect(r).toEqual({ level: 'hold', reasons: ['HRV 48 ms, normalin 63'] })
    expect(sessionRecovery(r)).toEqual({ level: 'hold', reasons: ['HRV 48 ms, normalin 63'] })
  })

  it('two or more signals → light', () => {
    const r = readiness([...baselineDays(), todayRow({ hrvNightAvg: 48, restingHr: 58 })], TODAY)
    expect(r.level).toBe('light')
    expect(r.reasons).toEqual(['HRV 48 ms, normalin 63', 'Dinlenik nabız 58, normalin 51'])
  })

  it('short sleep and a low sleep score are one sleep signal together', () => {
    const r = readiness([...baselineDays(), todayRow({ sleepMin: 280, sleepScore: 40 })], TODAY)
    expect(r).toEqual({ level: 'hold', reasons: ['Uyku 4 sa 40 dk, 5 saatin altında'] })
    const score = readiness([...baselineDays(), todayRow({ sleepScore: 60 })], TODAY)
    expect(score).toEqual({ level: 'hold', reasons: ['Uyku skoru 60, normalin 78'] })
  })

  it('short sleep needs no baseline', () => {
    expect(readiness([todayRow({ sleepMin: 250 })], TODAY).level).toBe('hold')
  })

  it('resting HR needs both mean + 1 SD and at least 3 bpm above the mean', () => {
    // Flat baseline (SD 0): 52 is above mean + SD but only 2 bpm up.
    const flat = baselineDays(20, { restingHr: 50 })
    expect(readiness([...flat, todayRow({ restingHr: 52 })], TODAY).level).toBe('normal')
    expect(readiness([...flat, todayRow({ restingHr: 53 })], TODAY).level).toBe('hold')
  })

  it('ignores baseline days older than 28 days and needs 10 values per metric', () => {
    const old = baselineDays(40).slice(28) // days 29–40 before today
    const recent = baselineDays(9)
    expect(readiness([...old, ...recent, todayRow({ hrvNightAvg: 30, sleepMin: undefined })], TODAY).level).toBe(
      'unknown',
    )
    expect(sessionRecovery({ level: 'normal', reasons: [] })).toBeUndefined()
  })
})
