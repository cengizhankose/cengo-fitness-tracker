import { describe, it, expect, beforeEach } from 'vitest'
import { useStore, SCHEMA_VERSION } from '@/store'
import { setKind } from '@/lib/exerciseStats'
import type { StrengthLogEntry, StrengthSet } from '@/types/userData'

const DATE = '2026-08-03'
const NAMES = ['Bench', 'Row', 'Curl']

const s = () => useStore.getState()

beforeEach(() => {
  s().resetAll()
})

describe('session cursor', () => {
  it('starts, moves and clears', () => {
    const id = s().startSession(DATE, 'pull', NAMES)

    expect(s().activeSession).toMatchObject({
      id,
      date: DATE,
      planSessionId: 'pull',
      exerciseNames: NAMES,
      currentIndex: 0,
    })

    s().setSessionIndex(2)
    expect(s().activeSession?.currentIndex).toBe(2)

    s().finishSession()
    expect(s().activeSession).toBeUndefined()
  })

  it('clamps the index to the snapshotted exercise list', () => {
    s().startSession(DATE, 'pull', NAMES)

    s().setSessionIndex(99)
    expect(s().activeSession?.currentIndex).toBe(2)

    s().setSessionIndex(-5)
    expect(s().activeSession?.currentIndex).toBe(0)
  })
})

describe('upsertSessionSets', () => {
  it('creates one entry and then updates it in place', () => {
    const id = s().startSession(DATE, 'pull', NAMES)

    const entryId = s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench',
      sets: [{ weightKg: 30, reps: 10, kind: 'warmup' }],
    })
    expect(s().strengthLog).toHaveLength(1)

    const sameId = s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench',
      sets: [
        { weightKg: 30, reps: 10, kind: 'warmup' },
        { weightKg: 60, reps: 8, kind: 'working' },
      ],
    })

    expect(sameId).toBe(entryId)
    expect(s().strengthLog).toHaveLength(1)
    expect(s().strengthLog[0]?.sets).toHaveLength(2)
    expect(s().strengthLog[0]?.updatedAt).toBeTruthy()
  })

  it('stamps every set with an id and keeps ids across updates', () => {
    const id = s().startSession(DATE, 'pull', NAMES)
    s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench',
      sets: [{ weightKg: 30, reps: 10, kind: 'warmup' }],
    })

    const first = s().strengthLog[0]?.sets[0]
    expect(first?.id).toBeTruthy()

    s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench',
      sets: [{ ...first!, reps: 12 }],
    })

    expect(s().strengthLog[0]?.sets[0]?.id).toBe(first?.id)
    expect(s().strengthLog[0]?.sets[0]?.reps).toBe(12)
  })

  it('keeps a separate entry per exercise', () => {
    const id = s().startSession(DATE, 'pull', NAMES)
    s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench',
      sets: [{ weightKg: 60, reps: 8 }],
    })
    s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Row',
      sets: [{ weightKg: 50, reps: 10 }],
    })

    expect(s().strengthLog).toHaveLength(2)
  })

  it('never marks the workout complete on its own', () => {
    const id = s().startSession(DATE, 'pull', NAMES)

    s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench',
      sets: [{ weightKg: 60, reps: 8, kind: 'working' }],
    })

    expect(s().checklist[DATE]?.items.completedWorkout).toBeUndefined()
  })

  it('removes the entry when the last set is deleted', () => {
    const id = s().startSession(DATE, 'pull', NAMES)
    s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench',
      sets: [{ weightKg: 60, reps: 8 }],
    })

    const result = s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench',
      sets: [],
    })

    expect(result).toBeUndefined()
    expect(s().strengthLog).toHaveLength(0)
  })

  it('never touches an ad-hoc entry that has no sessionId', () => {
    s().addStrengthEntry({
      date: DATE,
      exerciseName: 'Bench',
      sets: [{ weightKg: 45, reps: 12 }],
    })
    const id = s().startSession(DATE, 'pull', NAMES)

    s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench',
      sets: [{ weightKg: 60, reps: 8, kind: 'working' }],
    })
    s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench',
      sets: [],
    })

    const legacy = s().strengthLog.filter((e) => !e.sessionId)
    expect(legacy).toHaveLength(1)
    expect(legacy[0]?.sets).toEqual([{ weightKg: 45, reps: 12 }])
  })
})

describe('workout completion', () => {
  function logSet(sessionId: string, exerciseName: string, kind: 'warmup' | 'working') {
    s().upsertSessionSets({
      sessionId,
      date: DATE,
      exerciseName,
      sets: [{ weightKg: 60, reps: 8, kind }],
    })
  }

  it('completes on finishSession when at least one working set was saved', () => {
    const id = s().startSession(DATE, 'pull', NAMES)
    logSet(id, 'Bench', 'working')

    expect(s().finishSession()).toBe(true)
    expect(s().checklist[DATE]?.items.completedWorkout).toBe(true)
    expect(s().activeSession).toBeUndefined()
  })

  it('counts a legacy set with no kind as a working set', () => {
    const id = s().startSession(DATE, 'pull', NAMES)
    s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench',
      sets: [{ weightKg: 60, reps: 8 }],
    })

    expect(s().finishSession()).toBe(true)
    expect(s().checklist[DATE]?.items.completedWorkout).toBe(true)
  })

  it('does not complete a warmup-only session', () => {
    const id = s().startSession(DATE, 'pull', NAMES)
    logSet(id, 'Bench', 'warmup')

    expect(s().finishSession()).toBe(false)
    expect(s().checklist[DATE]?.items.completedWorkout).toBeUndefined()
  })

  it('does not complete an empty session', () => {
    s().startSession(DATE, 'pull', NAMES)

    expect(s().finishSession()).toBe(false)
    expect(s().checklist[DATE]).toBeUndefined()
  })

  it('does not complete a session whose every exercise was skipped', () => {
    const id = s().startSession(DATE, 'pull', NAMES)
    logSet(id, 'Bench', 'working')
    // The user then deletes the only set again before finishing.
    s().upsertSessionSets({ sessionId: id, date: DATE, exerciseName: 'Bench', sets: [] })

    expect(s().finishSession()).toBe(false)
    expect(s().checklist[DATE]?.items.completedWorkout).toBeUndefined()
  })

  it('ignores sets belonging to a different session', () => {
    logSet('another-session', 'Bench', 'working')

    s().startSession(DATE, 'pull', NAMES)
    expect(s().finishSession()).toBe(false)
    expect(s().checklist[DATE]?.items.completedWorkout).toBeUndefined()
  })

  it('leaves a manual tick alone when the session does not qualify', () => {
    s().setChecklistItem(DATE, 'completedWorkout', true)
    const id = s().startSession(DATE, 'pull', NAMES)
    logSet(id, 'Bench', 'warmup')

    expect(s().finishSession()).toBe(false)
    expect(s().checklist[DATE]?.items.completedWorkout).toBe(true)
  })

  it('finishSession without an active session is a no-op', () => {
    expect(s().finishSession()).toBe(false)
    expect(s().checklist[DATE]).toBeUndefined()
  })

  it('keeps the ad-hoc addStrengthEntry completion behaviour', () => {
    s().addStrengthEntry({ date: DATE, exerciseName: 'Bench', sets: [{ weightKg: 60, reps: 8 }] })
    expect(s().checklist[DATE]?.items.completedWorkout).toBe(true)
  })

  it('keeps the addRunEntry completion behaviour', () => {
    s().addRunEntry({ date: DATE, distanceKm: 5 })
    expect(s().checklist[DATE]?.items.completedWorkout).toBe(true)
  })
})

describe('addSessionExercise', () => {
  it('appends a new exercise name', () => {
    s().startSession(DATE, 'pull', NAMES)
    s().addSessionExercise('Face Pull')
    expect(s().activeSession?.exerciseNames).toEqual([...NAMES, 'Face Pull'])
  })

  it('ignores a name that is already listed', () => {
    s().startSession(DATE, 'pull', NAMES)
    s().addSessionExercise('Row')
    expect(s().activeSession?.exerciseNames).toEqual(NAMES)
  })

  it('is a no-op without a running session', () => {
    s().addSessionExercise('Face Pull')
    expect(s().activeSession).toBeUndefined()
  })

  it('does not move currentIndex, and setSessionIndex can then reach the new exercise', () => {
    s().startSession(DATE, 'pull', NAMES)
    s().setSessionIndex(1)
    s().addSessionExercise('Face Pull')
    expect(s().activeSession?.currentIndex).toBe(1)

    s().setSessionIndex(3)
    expect(s().activeSession?.currentIndex).toBe(3)
    expect(s().activeSession?.exerciseNames[3]).toBe('Face Pull')
  })

  it('lets a free session started with no exercises grow', () => {
    s().startSession(DATE, 'free', [])
    expect(s().activeSession?.exerciseNames).toEqual([])

    s().addSessionExercise('Bench')
    s().addSessionExercise('Dip')
    expect(s().activeSession).toMatchObject({
      planSessionId: 'free',
      exerciseNames: ['Bench', 'Dip'],
      currentIndex: 0,
    })
  })
})

describe('setSupersetSplit', () => {
  const PAIR = ['Row', 'Curl']
  const OLD = '2026-08-01T00:00:00.000Z'
  const entryOf = (sessionId: string, name: string) =>
    s().strengthLog.find((e) => e.sessionId === sessionId && e.exerciseName === name)
  const logSet = (sessionId: string, name: string) =>
    s().upsertSessionSets({
      sessionId,
      date: DATE,
      exerciseName: name,
      sets: [{ weightKg: 40, reps: 10, kind: 'working' }],
    })
  /** Back-dates every entry so a fresh stamp is observable. */
  const backdate = () =>
    useStore.setState((st) => ({ strengthLog: st.strengthLog.map((e) => ({ ...e, updatedAt: OLD })) }))

  it('marks logged and later entries as split and records the names', () => {
    const id = s().startSession(DATE, 'pull', NAMES)
    logSet(id, 'Row')
    backdate()

    s().setSupersetSplit(PAIR, true)

    expect(s().activeSession?.splitExercises).toEqual(PAIR)
    expect(entryOf(id, 'Row')).toMatchObject({ splitFromSuperset: true })
    expect(entryOf(id, 'Row')?.updatedAt).not.toBe(OLD)

    logSet(id, 'Curl')
    expect(entryOf(id, 'Curl')?.splitFromSuperset).toBe(true)
  })

  it('rejoining writes false on the entries and clears splitExercises', () => {
    const id = s().startSession(DATE, 'pull', NAMES)
    s().setSupersetSplit(PAIR, true)
    logSet(id, 'Row')
    logSet(id, 'Curl')

    s().setSupersetSplit(PAIR, false)

    expect(s().activeSession?.splitExercises).toBeUndefined()
    expect(entryOf(id, 'Row')?.splitFromSuperset).toBe(false)
    expect(entryOf(id, 'Curl')?.splitFromSuperset).toBe(false)
  })

  it('leaves entries of another session untouched', () => {
    const earlier = s().startSession(DATE, 'pull', NAMES)
    logSet(earlier, 'Row')
    s().finishSession()
    backdate()
    const before = entryOf(earlier, 'Row')

    s().startSession(DATE, 'pull', NAMES)
    s().setSupersetSplit(PAIR, true)

    expect(entryOf(earlier, 'Row')).toBe(before)
    expect(before?.splitFromSuperset).toBeUndefined()
  })
})

describe('updateStrengthEntry inside a running session', () => {
  it('refuses to move an entry of the running session to another date', () => {
    const NEW = '2026-08-02'
    const id = s().startSession(DATE, 'pull', NAMES)
    const entryId = s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench',
      sets: [{ weightKg: 60, reps: 8, kind: 'working' }],
    })

    expect(s().updateStrengthEntry(entryId!, { date: NEW })).toBe(false)
    expect(s().strengthLog[0]?.date).toBe(DATE)
    // Its sets can still be corrected.
    expect(s().updateStrengthEntry(entryId!, { sets: [{ weightKg: 62.5, reps: 8, kind: 'working' }] })).toBe(true)

    // Once finished it is an ordinary entry again.
    expect(s().finishSession()).toBe(true)
    expect(s().updateStrengthEntry(entryId!, { date: NEW })).toBe(true)
    expect(s().strengthLog[0]?.date).toBe(NEW)
  })

  it('new sets stay on the session date when an older entry of it sits on another day', () => {
    const id = s().startSession(DATE, 'pull', NAMES)
    const moved: StrengthLogEntry = {
      id: 'moved',
      date: '2026-08-02',
      exerciseName: 'Bench',
      sessionId: id,
      sets: [{ id: 'a', weightKg: 60, reps: 8, kind: 'working' }],
      createdAt: '2026-08-03T06:00:00.000Z',
    }
    useStore.setState({ strengthLog: [moved] })

    s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench',
      sets: [{ weightKg: 62.5, reps: 8, kind: 'working' }],
    })

    expect(s().strengthLog.find((e) => e.id === 'moved')?.sets).toHaveLength(1)
    const today = s().strengthLog.find((e) => e.date === DATE)
    expect(today).toMatchObject({ sessionId: id, exerciseName: 'Bench' })
    expect(today?.sets).toEqual([expect.objectContaining({ weightKg: 62.5 })])
  })
})

describe('recovery-adjusted session', () => {
  const LIGHT = { level: 'light' as const, reasons: ['HRV 48 ms, normalin 63', 'Dinlenik nabız 58, normalin 51'] }
  const W = (weightKg: number): StrengthSet => ({ weightKg, reps: 5, kind: 'working' })
  const write = (sessionId: string, exerciseName: string, sets: StrengthSet[]) =>
    s().upsertSessionSets({ sessionId, date: DATE, exerciseName, sets })
  const entry = (name: string) => s().strengthLog.find((e) => e.exerciseName === name)

  it('stores the level decided at start, and a normal start stores none', () => {
    s().startSession(DATE, 'pull', NAMES, LIGHT)
    expect(s().activeSession?.recovery).toEqual(LIGHT)
    s().finishSession()
    s().startSession(DATE, 'pull', NAMES)
    expect(s().activeSession).not.toHaveProperty('recovery')
  })

  it('marks entries written while light; switching back to normal leaves logged sets untouched', () => {
    const id = s().startSession(DATE, 'pull', NAMES, LIGHT)
    write(id, 'Bench', [W(70)])
    expect(entry('Bench')?.lightened).toBe(true)
    const before = entry('Bench')

    s().clearSessionRecovery()
    expect(s().activeSession).not.toHaveProperty('recovery')
    expect(entry('Bench')).toBe(before)

    // A correction keeps the mark; new entries are normal.
    write(id, 'Bench', [W(72.5)])
    expect(entry('Bench')?.lightened).toBe(true)
    write(id, 'Row', [W(50)])
    expect(entry('Row')).not.toHaveProperty('lightened')
    // An added normal set makes the entry normal work, written as an explicit false.
    write(id, 'Bench', [W(72.5), W(80)])
    expect(entry('Bench')?.lightened).toBe(false)
  })

  it('a hold session marks nothing', () => {
    const id = s().startSession(DATE, 'pull', NAMES, { level: 'hold', reasons: ['HRV 48 ms, normalin 63'] })
    write(id, 'Bench', [W(80)])
    expect(entry('Bench')).not.toHaveProperty('lightened')
  })
})

describe('finished session record', () => {
  it('keeps plan session, start and finish of a session that logged a set', () => {
    const id = s().startSession(DATE, 'pull', NAMES)
    const startedAt = s().activeSession!.startedAt
    s().upsertSessionSets({ sessionId: id, date: DATE, exerciseName: 'Bench', sets: [{ weightKg: 40, reps: 8, kind: 'warmup' }] })
    s().finishSession()
    expect(s().finishedSessions?.[id]).toMatchObject({ id, date: DATE, planSessionId: 'pull', startedAt })
    expect(s().finishedSessions![id]!.finishedAt >= startedAt).toBe(true)
  })

  it('leaves nothing for a session without sets', () => {
    s().startSession(DATE, 'pull', NAMES)
    s().finishSession()
    expect(s().finishedSessions).toBeUndefined()
  })
})

describe('rest timer', () => {
  it('remembers the saved set it started from, keeps it when moved, and persists it', () => {
    s().startSession(DATE, 'pull', NAMES)
    const setRef = { exerciseName: 'Bench', setId: 'set-1' }
    s().startRest(120, setRef)
    const { startedAt, endsAt } = s().activeSession!.rest!
    expect(Date.parse(endsAt) - Date.parse(startedAt)).toBe(120_000)
    expect(s().activeSession?.rest?.setRef).toEqual(setRef)

    s().adjustRest(15)
    expect(s().activeSession?.rest?.setRef).toEqual(setRef)
    const persisted = JSON.parse(localStorage.getItem('cengo-cut')!).state
    expect(persisted.activeSession.rest.setRef).toEqual(setRef)

    s().skipRest()
    expect(s().activeSession?.rest).toBeUndefined()
  })

  it('a rest without a set reference stores none', () => {
    s().startSession(DATE, 'pull', NAMES)
    s().startRest(60)
    expect(s().activeSession?.rest).not.toHaveProperty('setRef')
  })

  it('can run from an earlier save time', () => {
    s().startSession(DATE, 'pull', NAMES)
    const savedAt = Date.parse('2026-08-03T07:00:00.000Z')
    s().startRest(60, undefined, savedAt)
    expect(s().activeSession?.rest).toMatchObject({
      startedAt: '2026-08-03T07:00:00.000Z',
      endsAt: '2026-08-03T07:01:00.000Z',
    })
  })
})

describe('backwards compatibility with persisted v1 data', () => {
  it('rehydrates entries that predate set kinds, session ids and the cursor into v3', async () => {
    localStorage.setItem(
      'cengo-cut',
      JSON.stringify({
        state: {
          settings: { programStartDate: '2026-07-27' },
          checklist: {},
          checkIns: {},
          strengthLog: [
            {
              id: 'old-1',
              date: '2026-07-28',
              exerciseName: 'Bench',
              sets: [{ weightKg: 50, reps: 8, rpe: 9 }],
              createdAt: '2026-07-28T18:00:00.000Z',
            },
          ],
          runLog: [],
          _schemaVersion: 1,
        },
        version: 1,
      }),
    )

    await useStore.persist.rehydrate()

    const old = s().strengthLog[0]
    expect(old?.id).toBe('old-1')
    expect(old?.sessionId).toBeUndefined()
    expect(old?.sets[0]).toEqual({ weightKg: 50, reps: 8, rpe: 9 })
    expect(setKind(old!.sets[0]!)).toBe('working')
    expect(s().activeSession).toBeUndefined()
    expect(SCHEMA_VERSION).toBe(3)
    expect(s()._schemaVersion).toBe(3)
  })
})
