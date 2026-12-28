import type { ChecklistKey, DayName } from '@/types/plan'

/** Local civil date 'YYYY-MM-DD'. Always produced via toLocalISODate(). */
export type IsoDate = string
/** Full ISO timestamp for "recorded at" fields. */
export type IsoTimestamp = string

// ---- Daily checklist ----
/**
 * Keys of the retired checklist. Records written before plan v2 may still carry them; they
 * are kept verbatim when a record is round-tripped but never rendered or counted.
 */
export type LegacyChecklistKey =
  | 'completedMorningMobility'
  | 'completedStretching'
  | 'hitCalorieTarget'
  | 'steps10000Plus'
  | 'sleep75Plus'
  | 'noAlcohol'

export type DailyChecklist = Partial<Record<ChecklistKey | LegacyChecklistKey, boolean>>
export interface DailyChecklistRecord {
  date: IsoDate
  items: DailyChecklist
  /** completedWorkout was ticked by a strength/run log, not by the user. */
  autoWorkout?: boolean
  updatedAt: IsoTimestamp
}

// ---- Check-in (measurements + photo refs) ----
export interface CheckIn {
  date: IsoDate // any calendar day (key)
  weightKg?: number
  waistCm?: number
  chestCm?: number
  hipCm?: number
  frontPhotoKey?: string // photos live in IndexedDB; record holds only the key
  sidePhotoKey?: string
  notes?: string
  createdAt: IsoTimestamp
  updatedAt: IsoTimestamp
}

// ---- Strength log ----
/** Warmup vs working set. Absent on pre-session entries -> treat as 'working'. */
export type SetKind = 'warmup' | 'working'

export interface StrengthSet {
  id?: string // absent on legacy sets; fall back to the array index
  weightKg: number
  reps: number
  rpe?: number
  kind?: SetKind // absent => 'working' (see setKind() in lib/exerciseStats)
}
export interface StrengthLogEntry {
  id: string
  date: IsoDate
  exerciseName: string
  sets: StrengthSet[]
  /** Set when the entry was written by the workout-session flow. Legacy/ad-hoc entries have none. */
  sessionId?: string
  updatedAt?: IsoTimestamp
  progressionNote?: string
  /**
   * The plan lists this exercise in a superset, but in this session it was done on its own
   * (all its sets, then the next exercise). `false` = split and then rejoined: written
   * explicitly because a sync upsert patches fields and never removes one. Absent = as planned.
   */
  splitFromSuperset?: boolean
  /**
   * Written while the running session was lightened for poor recovery (ActiveSession.recovery
   * level 'light'). Progression ignores such entries: they are neither a stall day nor the
   * reference load. `false` = the entry was written again in a normal session, written explicitly
   * because a sync upsert patches fields and never removes one. Absent = normal.
   */
  lightened?: boolean
  createdAt: IsoTimestamp
}

// ---- In-progress workout session ----
/**
 * Cursor only — the sets themselves are written straight to `strengthLog`, so a
 * half-finished session can never lose data. `exerciseNames` is snapshotted at
 * start (and only ever appended to) so a plan edit mid-session can't shift the cursor.
 */
export interface ActiveSession {
  id: string
  date: IsoDate
  /** A plan `SessionId`, or 'free' for a session built exercise by exercise. */
  planSessionId: string
  exerciseNames: string[]
  /**
   * Exercises taken out of their plan superset for this session ("Ayır"): laid out and stepped
   * through as single exercises. Always whole supersets; absent when nothing is split.
   */
  splitExercises?: string[]
  currentIndex: number
  startedAt: IsoTimestamp
  /** The rest countdown after the last logged set; absent when not resting. */
  rest?: RestTimer
  /**
   * Recovery adjustment decided once when the session started (Garmin readiness), so it
   * cannot change mid-workout. Absent = normal; the user can switch back to normal.
   */
  recovery?: SessionRecovery
}

/** 'hold' = no weight increases today; 'light' = also working loads × 0.9 (kg exercises). */
export type RecoveryLevel = 'hold' | 'light'

export interface SessionRecovery {
  level: RecoveryLevel
  /** Readable reasons with numbers, e.g. "HRV 48 ms, normalin 63". */
  reasons: string[]
}

/** A rest countdown on wall-clock times, so it survives a reload or a backgrounded PWA. */
export interface RestTimer {
  startedAt: IsoTimestamp
  endsAt: IsoTimestamp
  /** The set whose save started this rest, so "Düzelt" can still open it after a reload. */
  setRef?: SavedSetRef
}

/** One logged set of the running session, by exercise and set id. */
export interface SavedSetRef {
  exerciseName: string
  setId: string
}

/**
 * What a finished session leaves behind beyond its log entries: the part of its summary that
 * cannot be derived from `strengthLog` (which plan session it was, when it started and ended).
 * Keyed by the session id the entries carry.
 */
export interface FinishedSession {
  id: string
  date: IsoDate
  /** A plan `SessionId`, or 'free'. */
  planSessionId: string
  startedAt: IsoTimestamp
  finishedAt: IsoTimestamp
}

// ---- Run log ----
export interface RunLogEntry {
  id: string
  date: IsoDate
  distanceKm: number
  durationMin?: number
  averagePace?: string // "5:45/km"
  averageHeartRate?: number
  maxHeartRate?: number
  rpe?: number
  notes?: string
  scheduleDay?: DayName
  createdAt: IsoTimestamp
}

// ---- Settings ----
/** No user-editable settings yet (the plan start is a constant in plan data). The slice stays
 *  so persisted envelopes and backups keep their shape. */
export type Settings = Record<string, never>
