import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type { ChecklistKey } from '@/types/plan'
import type {
  Settings,
  DailyChecklist,
  DailyChecklistRecord,
  CheckIn,
  StrengthLogEntry,
  StrengthSet,
  ActiveSession,
  FinishedSession,
  SavedSetRef,
  SessionRecovery,
  RunLogEntry,
  IsoDate,
} from '@/types/userData'
import type { PhotoSlot } from '@/lib/photos'
import { setKind } from '@/lib/exerciseStats'

export const SCHEMA_VERSION = 3

/** localStorage key holding the persist envelope `{ state, version }`. */
export const STORAGE_KEY = 'cengo-cut'

/** The exact keys `persist` writes to localStorage. Single source of truth —
 *  `partialize` and the backup exporter both derive from this, so they can't drift. */
export const PERSISTED_KEYS = [
  'settings',
  'checklist',
  'checkIns',
  'strengthLog',
  'runLog',
  'activeSession',
  'finishedSessions',
  '_schemaVersion',
] as const

const nowISO = (): string => new Date().toISOString()

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`
}

type ChecklistMap = Record<IsoDate, DailyChecklistRecord>

/** Record-level fields (outside `items`) a write may patch. */
type ChecklistMeta = Pick<DailyChecklistRecord, 'autoWorkout'>

function writeChecklist(
  map: ChecklistMap,
  date: IsoDate,
  patch: (items: DailyChecklist) => DailyChecklist,
  meta?: ChecklistMeta,
): ChecklistMap {
  const prev = map[date]
  return {
    ...map,
    [date]: { ...prev, ...meta, date, items: patch(prev?.items ?? {}), updatedAt: nowISO() },
  }
}

/** Auto-tick the workout box for a date if not already set, remembering we set it. */
function tickWorkout(map: ChecklistMap, date: IsoDate): ChecklistMap {
  if (map[date]?.items.completedWorkout === true) return map
  return writeChecklist(map, date, (items) => ({ ...items, completedWorkout: true }), {
    autoWorkout: true,
  })
}

/** Revert an auto-tick once the day's last real log is gone. Manual ticks are left alone. */
function untickWorkout(map: ChecklistMap, date: IsoDate): ChecklistMap {
  if (map[date]?.autoWorkout !== true) return map
  return writeChecklist(map, date, (items) => ({ ...items, completedWorkout: false }), {
    autoWorkout: undefined,
  })
}

/** Does the date still hold a real workout log? */
function hasWorkoutOn(
  date: IsoDate,
  strengthLog: StrengthLogEntry[],
  runLog: RunLogEntry[],
): boolean {
  return strengthLog.some((e) => e.date === date) || runLog.some((e) => e.date === date)
}

/** A manual set/toggle of the workout box hands ownership to the user. */
const ownershipMeta = (key: ChecklistKey): ChecklistMeta | undefined =>
  key === 'completedWorkout' ? { autoWorkout: undefined } : undefined

export interface SessionSetsInput {
  sessionId: string
  date: IsoDate
  exerciseName: string
  sets: StrengthSet[]
  progressionNote?: string
}

/** Fields of a logged strength entry that can be corrected after the fact. */
export interface StrengthEntryPatch {
  sets?: StrengthSet[]
  date?: IsoDate
  exerciseName?: string
  /** An empty string clears the note. */
  progressionNote?: string
}

export interface AppState {
  settings: Settings
  checklist: ChecklistMap
  checkIns: Record<IsoDate, CheckIn>
  strengthLog: StrengthLogEntry[]
  runLog: RunLogEntry[]
  activeSession?: ActiveSession
  /** Start/finish times and plan session of every finished session that logged a set, by session id. */
  finishedSessions?: Record<string, FinishedSession>
  _schemaVersion: number

  // actions
  setChecklistItem: (date: IsoDate, key: ChecklistKey, value: boolean) => void
  toggleChecklistItem: (date: IsoDate, key: ChecklistKey) => void
  /** Upserts the check-in keyed by `date` (any calendar day). Photos stay local-only. */
  saveCheckIn: (input: Partial<CheckIn> & { date: IsoDate }) => void
  attachPhotoRef: (date: IsoDate, slot: PhotoSlot, key: string) => void
  addStrengthEntry: (e: Omit<StrengthLogEntry, 'id' | 'createdAt'>) => string
  /**
   * Corrects a logged entry. Bumps `updatedAt` and re-evaluates the automatic workout tick
   * for the old and the new date. An empty `sets` removes the entry. Returns false when no
   * entry has that id, or when it asks to move an entry of the running session to another date.
   */
  updateStrengthEntry: (id: string, patch: StrengthEntryPatch) => boolean
  removeStrengthEntry: (id: string) => void
  addRunEntry: (e: Omit<RunLogEntry, 'id' | 'createdAt'>) => string
  removeRunEntry: (id: string) => void
  /**
   * `planSessionId` is a plan SessionId or 'free'. `recovery` is the readiness adjustment
   * decided now and kept for the whole session. Returns the new session id.
   */
  startSession: (
    date: IsoDate,
    planSessionId: string,
    exerciseNames: string[],
    recovery?: SessionRecovery,
  ) => string
  /** Switches the running session back to normal targets. Sets already logged are not touched. */
  clearSessionRecovery: () => void
  setSessionIndex: (index: number) => void
  /** Appends an exercise to the running session unless it is already listed. No-op without one. */
  addSessionExercise: (name: string) => void
  /**
   * Takes `names` (one whole superset) out of their superset for the running session
   * (`split`), or puts them back. Marks this session's log entries of those exercises
   * `splitFromSuperset: split`. No-op without a session.
   */
  setSupersetSplit: (names: string[], split: boolean) => void
  upsertSessionSets: (input: SessionSetsInput) => string | undefined
  /**
   * Starts (or restarts) the running session's rest countdown, remembering the set that started
   * it when given. `startedAtMs` (default now) lets a corrected set keep its original save time.
   * No-op without a session.
   */
  startRest: (seconds: number, setRef?: SavedSetRef, startedAtMs?: number) => void
  /** Moves the end of the running rest by `seconds` (negative shortens), never before now. */
  adjustRest: (seconds: number) => void
  /** Ends the rest countdown early. */
  skipRest: () => void
  /**
   * Ends the session. Returns whether it counted as a completed workout. A session that
   * logged any set leaves a FinishedSession record (its summary survives a reload).
   */
  finishSession: () => boolean
  resetAll: () => void
}

/** The slice of AppState that actually reaches storage. */
export type PersistedState = Pick<AppState, (typeof PERSISTED_KEYS)[number]>

export function pickPersisted(s: AppState): PersistedState {
  return {
    settings: s.settings,
    checklist: s.checklist,
    checkIns: s.checkIns,
    strengthLog: s.strengthLog,
    runLog: s.runLog,
    activeSession: s.activeSession,
    finishedSessions: s.finishedSessions,
    _schemaVersion: s._schemaVersion,
  }
}

/** User data that every schema version shares and that migration carries over untouched. */
const KEPT_SLICES = ['settings', 'checklist', 'checkIns', 'strengthLog', 'runLog'] as const

/**
 * v1/v2 -> v3.
 * - The two retired client slices (the race-plan day status and the one-off 5K result) are
 *   dropped: those features no longer exist on the client (their server tables keep the history).
 * - `activeSession` is dropped: its shape changed (`dayName` -> `planSessionId`), and it is only a
 *   cursor — every set it wrote already lives in `strengthLog`, so nothing is lost.
 * - `settings`, `checklist`, `checkIns`, `strengthLog`, `runLog` are kept as the very same objects,
 *   including legacy checklist keys and the now-unused `settings.programStartDate`.
 *
 * Provenance is never inferred: v1 records carry no `autoWorkout`, and a same-day log does not
 * prove a tick was automatic, so legacy ticks stay user-owned (deleting a log never revokes them).
 *
 * Slices absent from the persisted state are left absent rather than set to undefined, so the
 * persist middleware's shallow merge keeps the store's own defaults for them.
 */
export function migrateState(persisted: unknown, version: number): PersistedState {
  if (version >= SCHEMA_VERSION) return persisted as PersistedState
  const old = (typeof persisted === 'object' && persisted !== null ? persisted : {}) as Record<
    string,
    unknown
  >
  const next: Record<string, unknown> = {}
  for (const key of KEPT_SLICES) {
    if (old[key] !== undefined) next[key] = old[key]
  }
  next._schemaVersion = SCHEMA_VERSION
  return next as unknown as PersistedState
}

export const useStore = create<AppState>()(
  persist(
    (set, get) => ({
      settings: {},
      checklist: {},
      checkIns: {},
      strengthLog: [],
      runLog: [],
      activeSession: undefined,
      _schemaVersion: SCHEMA_VERSION,

      setChecklistItem: (date, key, value) =>
        set((s) => ({
          checklist: writeChecklist(
            s.checklist,
            date,
            (items) => ({ ...items, [key]: value }),
            ownershipMeta(key),
          ),
        })),

      toggleChecklistItem: (date, key) =>
        set((s) => ({
          checklist: writeChecklist(
            s.checklist,
            date,
            (items) => ({ ...items, [key]: !items[key] }),
            ownershipMeta(key),
          ),
        })),

      saveCheckIn: (input) =>
        set((s) => {
          const existing = s.checkIns[input.date]
          const base: CheckIn = existing ?? {
            date: input.date,
            createdAt: nowISO(),
            updatedAt: nowISO(),
          }
          const merged: CheckIn = { ...base, ...input, updatedAt: nowISO() }
          return { checkIns: { ...s.checkIns, [input.date]: merged } }
        }),

      attachPhotoRef: (date, slot, key) =>
        set((s) => {
          const existing: CheckIn = s.checkIns[date] ?? {
            date,
            createdAt: nowISO(),
            updatedAt: nowISO(),
          }
          const field = slot === 'front' ? 'frontPhotoKey' : 'sidePhotoKey'
          return {
            checkIns: { ...s.checkIns, [date]: { ...existing, [field]: key, updatedAt: nowISO() } },
          }
        }),

      addStrengthEntry: (e) => {
        const id = newId()
        set((s) => ({
          strengthLog: [{ ...e, id, createdAt: nowISO() }, ...s.strengthLog],
          checklist: tickWorkout(s.checklist, e.date),
        }))
        return id
      },

      updateStrengthEntry: (id, patch) => {
        const prev = get().strengthLog.find((x) => x.id === id)
        if (!prev) return false
        // A running session writes to its own date; moving its entry would split it from new sets.
        const running = prev.sessionId !== undefined && prev.sessionId === get().activeSession?.id
        if (patch.date && patch.date !== prev.date && running) return false
        if (patch.sets !== undefined && patch.sets.length === 0) {
          get().removeStrengthEntry(id)
          return true
        }

        const next: StrengthLogEntry = { ...prev, updatedAt: nowISO() }
        // Legacy sets carry no id; stamp one so the edited set can be keyed like session sets.
        if (patch.sets !== undefined) {
          next.sets = patch.sets.map((x) => ({ ...x, id: x.id ?? newId() }))
        }
        if (patch.date) next.date = patch.date
        if (patch.exerciseName) next.exerciseName = patch.exerciseName
        if (patch.progressionNote !== undefined) {
          if (patch.progressionNote) next.progressionNote = patch.progressionNote
          else delete next.progressionNote
        }

        set((s) => {
          const strengthLog = s.strengthLog.map((x) => (x.id === id ? next : x))
          let checklist = s.checklist
          if (next.date !== prev.date) {
            if (!hasWorkoutOn(prev.date, strengthLog, s.runLog)) {
              checklist = untickWorkout(checklist, prev.date)
            }
            checklist = tickWorkout(checklist, next.date)
          }
          return { strengthLog, checklist }
        })
        return true
      },

      removeStrengthEntry: (id) =>
        set((s) => {
          const gone = s.strengthLog.find((x) => x.id === id)
          if (!gone) return {}
          const strengthLog = s.strengthLog.filter((x) => x.id !== id)
          if (hasWorkoutOn(gone.date, strengthLog, s.runLog)) return { strengthLog }
          return { strengthLog, checklist: untickWorkout(s.checklist, gone.date) }
        }),

      addRunEntry: (e) => {
        const id = newId()
        set((s) => ({
          runLog: [{ ...e, id, createdAt: nowISO() }, ...s.runLog],
          checklist: tickWorkout(s.checklist, e.date),
        }))
        return id
      },

      removeRunEntry: (id) =>
        set((s) => {
          const gone = s.runLog.find((x) => x.id === id)
          if (!gone) return {}
          const runLog = s.runLog.filter((x) => x.id !== id)
          if (hasWorkoutOn(gone.date, s.strengthLog, runLog)) return { runLog }
          return { runLog, checklist: untickWorkout(s.checklist, gone.date) }
        }),

      // ---- Workout session ----

      startSession: (date, planSessionId, exerciseNames, recovery) => {
        const id = newId()
        set(() => ({
          activeSession: {
            id,
            date,
            planSessionId,
            exerciseNames: [...exerciseNames],
            currentIndex: 0,
            startedAt: nowISO(),
            ...(recovery && { recovery }),
          },
        }))
        return id
      },

      clearSessionRecovery: () =>
        set((s) => {
          const cur = s.activeSession
          if (!cur?.recovery) return {}
          const next = { ...cur }
          delete next.recovery
          return { activeSession: next }
        }),

      setSessionIndex: (index) =>
        set((s) => {
          const cur = s.activeSession
          if (!cur) return {}
          const last = Math.max(cur.exerciseNames.length - 1, 0)
          return { activeSession: { ...cur, currentIndex: Math.min(Math.max(index, 0), last) } }
        }),

      addSessionExercise: (name) =>
        set((s) => {
          const cur = s.activeSession
          if (!cur || cur.exerciseNames.includes(name)) return {}
          return { activeSession: { ...cur, exerciseNames: [...cur.exerciseNames, name] } }
        }),

      setSupersetSplit: (names, split) =>
        set((s) => {
          const cur = s.activeSession
          if (!cur) return {}
          const rest = (cur.splitExercises ?? []).filter((n) => !names.includes(n))
          const splitExercises = split ? [...rest, ...names] : rest
          return {
            activeSession: { ...cur, splitExercises: splitExercises.length > 0 ? splitExercises : undefined },
            strengthLog: s.strengthLog.map((e) =>
              e.sessionId === cur.id && names.includes(e.exerciseName) && (e.splitFromSuperset === true) !== split
                ? { ...e, splitFromSuperset: split, updatedAt: nowISO() }
                : e,
            ),
          }
        }),

      startRest: (seconds, setRef, startedAtMs) =>
        set((s) => {
          const cur = s.activeSession
          if (!cur) return {}
          const now = startedAtMs ?? Date.now()
          const rest = {
            startedAt: new Date(now).toISOString(),
            endsAt: new Date(now + seconds * 1000).toISOString(),
            ...(setRef && { setRef }),
          }
          return { activeSession: { ...cur, rest } }
        }),

      adjustRest: (seconds) =>
        set((s) => {
          const cur = s.activeSession
          if (!cur?.rest) return {}
          const endsAt = Math.max(Date.parse(cur.rest.endsAt) + seconds * 1000, Date.now())
          return { activeSession: { ...cur, rest: { ...cur.rest, endsAt: new Date(endsAt).toISOString() } } }
        }),

      skipRest: () =>
        set((s) => {
          const cur = s.activeSession
          if (!cur?.rest) return {}
          return { activeSession: { ...cur, rest: undefined } }
        }),

      /**
       * The one and only completion trigger for a session. A workout counts as done only
       * once at least one working set is on record — warmup-only, empty and fully-skipped
       * sessions end without ticking anything.
       */
      finishSession: () => {
        const current = get().activeSession
        if (!current) return false
        const entries = get().strengthLog.filter((e) => e.sessionId === current.id)
        const completed = entries.some((e) => e.sets.some((x) => setKind(x) === 'working'))
        set((s) => ({
          activeSession: undefined,
          checklist: completed ? tickWorkout(s.checklist, current.date) : s.checklist,
          ...(entries.length > 0 && {
            finishedSessions: {
              ...s.finishedSessions,
              [current.id]: {
                id: current.id,
                date: current.date,
                planSessionId: current.planSessionId,
                startedAt: current.startedAt,
                finishedAt: nowISO(),
              },
            },
          }),
        }))
        return completed
      },

      /**
       * Idempotent per (sessionId, exerciseName, date): replaces that entry's sets, or creates
       * the entry. An entry of the session that sits on another date (moved there before moves
       * were refused) is never matched, so new sets stay on the session's day. An empty `sets`
       * removes it. Entries without a sessionId (ad-hoc ones) are never matched, so they can't be
       * overwritten from a session.
       *
       * A write while the running session is lightened marks the entry `lightened`. Once the
       * session is back to normal, a write that adds a set to such an entry marks it
       * `lightened: false` (it now holds normal work); a correction or removal keeps the mark.
       *
       * Deliberately does NOT touch the checklist — completion is finishSession's job alone.
       */
      upsertSessionSets: ({ sessionId, date, exerciseName, sets, progressionNote }) => {
        const existing = get().strengthLog.find(
          (e) => e.sessionId === sessionId && e.exerciseName === exerciseName && e.date === date,
        )

        if (sets.length === 0) {
          if (existing) {
            set((s) => ({ strengthLog: s.strengthLog.filter((x) => x.id !== existing.id) }))
          }
          return undefined
        }

        const stamped = sets.map((x) => ({ ...x, id: x.id ?? newId() }))
        const id = existing?.id ?? newId()

        set((s) => {
          const running = s.activeSession?.id === sessionId ? s.activeSession : undefined
          const split = running?.splitExercises?.includes(exerciseName) === true
          let lightened: boolean | undefined
          if (running?.recovery?.level === 'light') lightened = true
          else if (existing?.lightened === true && stamped.length > existing.sets.length) lightened = false
          return {
            strengthLog: existing
              ? s.strengthLog.map((e) =>
                  e.id === id
                    ? {
                        ...e,
                        sets: stamped,
                        progressionNote,
                        ...(lightened !== undefined && { lightened }),
                        updatedAt: nowISO(),
                      }
                    : e,
                )
              : [
                  {
                    id,
                    date,
                    exerciseName,
                    sets: stamped,
                    sessionId,
                    progressionNote,
                    ...(split && { splitFromSuperset: true }),
                    ...(lightened && { lightened: true }),
                    createdAt: nowISO(),
                    updatedAt: nowISO(),
                  },
                  ...s.strengthLog,
                ],
          }
        })
        return id
      },

      resetAll: () =>
        set(() => ({
          checklist: {},
          checkIns: {},
          strengthLog: [],
          runLog: [],
          activeSession: undefined,
          finishedSessions: undefined,
        })),
    }),
    {
      name: STORAGE_KEY,
      version: SCHEMA_VERSION,
      storage: createJSONStorage(() => localStorage),
      partialize: pickPersisted,
      migrate: (state, version) => migrateState(state, version),
    },
  ),
)
