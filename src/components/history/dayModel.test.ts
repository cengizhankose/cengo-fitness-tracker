import { describe, expect, it } from 'vitest'
import { buildTimeline } from '@/lib/timeline'
import { countRecords, formatVolume, sessionSummary } from '@/lib/sessionSummary'
import type { FinishedSession, StrengthLogEntry } from '@/types/userData'
import { buildLookups, formatTotals, strengthTotals } from './dayModel'

describe('Geçmiş day totals', () => {
  // After a 70 kg × 5 day, a session with only 72,5 kg × 5: Seans özeti and Geçmiş must agree.
  const log: StrengthLogEntry[] = [
    { id: 'a', date: '2026-11-10', exerciseName: 'Bench Press', sets: [{ weightKg: 70, reps: 5, rpe: 8 }], createdAt: '2026-11-10T07:00:00.000Z' },
    {
      id: 'b',
      date: '2026-11-12',
      exerciseName: 'Bench Press',
      sets: [{ id: 's', weightKg: 72.5, reps: 5, rpe: 8, kind: 'working' }],
      sessionId: 'sess',
      createdAt: '2026-11-12T07:00:00.000Z',
    },
  ]
  const finished: Record<string, FinishedSession> = {
    sess: { id: 'sess', date: '2026-11-12', planSessionId: 'push', startedAt: '2026-11-12T06:50:00.000Z', finishedAt: '2026-11-12T07:30:00.000Z' },
  }

  it('shows the same one-decimal volume and record count as the session summary', () => {
    const day = buildTimeline({ strengthLog: log, runLog: [], activities: [], checkIns: {} })[0]!
    const totals = strengthTotals(day, buildLookups(log, finished))
    const summary = sessionSummary(log, finished, 'sess')!

    expect(formatTotals(totals)).toBe('1 set · 362,5 kg · 2 rekor')
    expect(formatVolume(summary.volumeKg)).toBe('362,5')
    expect(countRecords(summary.records)).toBe(2)
  })

  it('counts each exercise and record kind once, however many sets broke it', () => {
    expect(
      countRecords([
        { exerciseName: 'Bench Press', kind: 'weight' },
        { exerciseName: 'Bench Press', kind: 'weight' },
        { exerciseName: 'Bench Press', kind: 'e1rm' },
      ]),
    ).toBe(2)
  })
})
