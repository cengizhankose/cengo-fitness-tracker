import { describe, expect, it } from 'vitest'
import { exerciseRecords, setKey } from '@/lib/records'
import { sessionSummary } from '@/lib/sessionSummary'
import type { FinishedSession, StrengthLogEntry, StrengthSet } from '@/types/userData'

let seq = 0
function entry(
  exerciseName: string,
  date: string,
  sets: StrengthSet[],
  over: Partial<StrengthLogEntry> = {},
): StrengthLogEntry {
  seq += 1
  return {
    id: over.id ?? `e${seq}`,
    date,
    exerciseName,
    sets,
    createdAt: `${date}T07:${String(seq % 60).padStart(2, '0')}:00.000Z`,
    ...over,
  }
}
const W = (weightKg: number, reps: number): StrengthSet => ({ weightKg, reps, kind: 'working' })

describe('exerciseRecords', () => {
  const day1 = entry('Bench Press', '2026-12-01', [W(80, 5), W(85, 3)], { id: 'd1' })

  it('the first training day holds no record, even when a later set beats an earlier one', () => {
    expect(exerciseRecords([day1], 'Bench Press').size).toBe(0)
  })

  it('compares with everything before, earlier sets of the same session included; equal is no record', () => {
    const day2 = entry('Bench Press', '2026-12-03', [W(85, 3), W(85, 4), W(87.5, 1), { ...W(100, 1), kind: 'warmup' }], {
      id: 'd2',
      sessionId: 's2',
    })
    const recs = exerciseRecords([day2, day1], 'Bench Press')
    // 85 × 3 equals the best weight (85) and best e1RM (93,5): nothing.
    expect(recs.get(setKey('d2', 0))).toBeUndefined()
    // 85 × 4 → e1RM 96,3 beats 93,5; weight 85 only equals.
    expect(recs.get(setKey('d2', 1))).toEqual([{ kind: 'e1rm', value: 96.3 }])
    // 87,5 × 1 → heavier, e1RM 87,5 is not.
    expect(recs.get(setKey('d2', 2))).toEqual([{ kind: 'weight', value: 87.5 }])
    // A warmup never counts.
    expect(recs.get(setKey('d2', 3))).toBeUndefined()
  })

  it('follows edits and deletes because it is derived', () => {
    const day2 = entry('Bench Press', '2026-12-03', [W(90, 5)], { id: 'd2' })
    expect(exerciseRecords([day2, day1], 'Bench Press').get(setKey('d2', 0))).toEqual([
      { kind: 'weight', value: 90 },
      { kind: 'e1rm', value: 105 },
    ])
    // Edited down to below the old best: no badge.
    const edited = { ...day2, sets: [W(80, 5)] }
    expect(exerciseRecords([edited, day1], 'Bench Press').size).toBe(0)
    // The old best deleted: day 2 becomes the first training day, so still no badge.
    expect(exerciseRecords([day2], 'Bench Press').size).toBe(0)
    // A record set deleted: the next one is measured against what is left.
    const day3 = entry('Bench Press', '2026-12-05', [W(87.5, 5)], { id: 'd3' })
    expect(exerciseRecords([day3, day2, day1], 'Bench Press').get(setKey('d3', 0))).toBeUndefined()
    expect(exerciseRecords([day3, day1], 'Bench Press').get(setKey('d3', 0))).toEqual([
      { kind: 'weight', value: 87.5 },
      { kind: 'e1rm', value: 102.1 },
    ])
  })

  it('bodyweight: most reps, and heaviest added load; seconds: longest', () => {
    const pu = [
      entry('Push Up', '2026-12-01', [W(0, 15)], { id: 'p1' }),
      entry('Push Up', '2026-12-03', [W(0, 16), W(0, 16)], { id: 'p2' }),
      entry('Push Up', '2026-12-05', [W(5, 10)], { id: 'p3' }),
    ]
    const recs = exerciseRecords(pu, 'Push Up')
    expect(recs.get(setKey('p2', 0))).toEqual([{ kind: 'reps', value: 16 }])
    expect(recs.get(setKey('p2', 1))).toBeUndefined()
    expect(recs.get(setKey('p3', 0))).toEqual([{ kind: 'weight', value: 5 }])

    const plank = [
      entry('Plank', '2026-12-01', [W(0, 45)], { id: 'k1' }),
      entry('Plank', '2026-12-03', [W(0, 50)], { id: 'k2' }),
    ]
    expect(exerciseRecords(plank, 'Plank').get(setKey('k2', 0))).toEqual([{ kind: 'reps', value: 50 }])
  })
})

describe('sessionSummary', () => {
  const finished = (id: string, date: string, planSessionId: string, start: string, end: string): FinishedSession => ({
    id,
    date,
    planSessionId,
    startedAt: `${date}T${start}:00.000Z`,
    finishedAt: `${date}T${end}:00.000Z`,
  })

  const log = [
    entry('Bench Press', '2026-12-01', [W(80, 5)], { sessionId: 'a' }),
    entry('Lateral Raise', '2026-12-01', [W(10, 15), W(10, 15)], { sessionId: 'a' }),
    entry('Bench Press', '2026-12-08', [{ ...W(40, 8), kind: 'warmup' }, W(82.5, 5)], { sessionId: 'b' }),
    entry('Lateral Raise', '2026-12-08', [W(10, 15), W(10, 15)], { sessionId: 'b' }),
    entry('Push Up', '2026-12-08', [W(0, 15)], { sessionId: 'b' }),
    entry('Squat', '2026-12-04', [W(100, 5)], { sessionId: 'legs-1' }),
  ]
  const records = {
    a: finished('a', '2026-12-01', 'push', '06:00', '06:50'),
    b: finished('b', '2026-12-08', 'push', '06:00', '06:47'),
  }

  it('derives sets, volume, exercises, records and the change against the previous same plan session', () => {
    expect(sessionSummary(log, records, 'b')).toEqual({
      sessionId: 'b',
      date: '2026-12-08',
      planSessionId: 'push',
      startedAt: '2026-12-08T06:00:00.000Z',
      finishedAt: '2026-12-08T06:47:00.000Z',
      durationMin: 47,
      workingSets: 4,
      volumeKg: 712.5,
      exercises: [
        { name: 'Bench Press', unit: 'kg', workingSets: 1, volumeKg: 412.5 },
        { name: 'Lateral Raise', unit: 'kg', workingSets: 2, volumeKg: 300 },
        { name: 'Push Up', unit: 'bodyweight', workingSets: 1, volumeKg: 0 },
      ],
      records: [
        { exerciseName: 'Bench Press', unit: 'kg', kind: 'weight', value: 82.5 },
        { exerciseName: 'Bench Press', unit: 'kg', kind: 'e1rm', value: 96.3 },
      ],
      previous: { sessionId: 'a', date: '2026-12-01', volumeKg: 700, changeKg: 12.5 },
    })
  })

  it('survives without a record: no duration, plan session inferred when only one plan session fits', () => {
    const summary = sessionSummary(log, undefined, 'b')!
    expect(summary.durationMin).toBeUndefined()
    // Bench Press + Lateral Raise + Push Up: no plan session lists all three.
    expect(summary.planSessionId).toBeUndefined()
    expect(summary.previous).toBeUndefined()
    expect(sessionSummary(log, undefined, 'legs-1')!.planSessionId).toBe('legs')
  })

  it('has no comparison for the first session of a plan session, and nothing for an unknown id', () => {
    expect(sessionSummary(log, records, 'a')!.previous).toBeUndefined()
    expect(sessionSummary(log, records, 'nope')).toBeUndefined()
  })
})
