import { create } from 'zustand'
import type { SetDraft } from '@/components/strength/setDraft'
import { setKind, warmupWeight } from '@/lib/exerciseStats'
import type { ExerciseSummary, NextTarget } from '@/lib/exerciseStats'
import type { ExerciseUnit, PlanExercise } from '@/types/plan'
import type { StrengthSet } from '@/types/userData'

/** The next set being entered for one exercise: its numbers and whether it is a warmup. */
export interface EditorDraft {
  set: SetDraft
  warmup: boolean
}

/**
 * What the user changed on the next set of one exercise, field by field. Anything absent
 * follows the prefill, so a new target (back to the normal plan) moves only untouched fields.
 */
export type DraftEdits = Partial<SetDraft> & { warmup?: boolean }

/**
 * The draft a fresh set of this exercise starts from: the load of this session's last working
 * set, else today's target; the planned reps, else last time's.
 */
export function prefillDraft(
  planExercise: PlanExercise | undefined,
  sets: readonly StrengthSet[],
  summary: ExerciseSummary,
  target: NextTarget,
): EditorDraft {
  const lastWorking = sets.filter((s) => setKind(s) === 'working').at(-1)
  const weightKg = lastWorking?.weightKg ?? target.weightKg ?? ''
  const reps =
    typeof planExercise?.reps === 'number' ? (target.reps ?? planExercise.reps) : (summary.last?.topSet?.reps ?? '')
  return { set: { weightKg, reps }, warmup: false }
}

/**
 * The draft shown: the prefill with the user's edits on top. A warmup with an untouched kg load
 * takes the warmup load of the prefill.
 */
export function applyEdits(prefill: EditorDraft, edits: DraftEdits | undefined, unit: ExerciseUnit): EditorDraft {
  const { warmup = prefill.warmup, ...set } = edits ?? {}
  const merged: SetDraft = { ...prefill.set, ...set }
  const base = prefill.set.weightKg
  if (warmup && !('weightKg' in set) && unit === 'kg' && base !== '' && base > 0) merged.weightKg = warmupWeight(base)
  return { set: merged, warmup }
}

interface DraftEditsState {
  /** The session the edits belong to; another session starts clean. */
  sessionId?: string
  byExercise: Record<string, DraftEdits>
  edit: (sessionId: string, exerciseName: string, patch: DraftEdits) => void
  /** Forgets one exercise's edits (its set was saved). */
  clear: (sessionId: string, exerciseName: string) => void
}

/**
 * The running session's draft edits, kept outside the screen so a trip to "Geçmişi gör" and
 * back loses nothing. In memory only: a draft is not worth a reload.
 */
export const useDraftEdits = create<DraftEditsState>()((set) => ({
  sessionId: undefined,
  byExercise: {},
  edit: (sessionId, exerciseName, patch) =>
    set((s) => {
      const own = s.sessionId === sessionId ? s.byExercise : {}
      return { sessionId, byExercise: { ...own, [exerciseName]: { ...own[exerciseName], ...patch } } }
    }),
  clear: (sessionId, exerciseName) =>
    set((s) => {
      if (s.sessionId !== sessionId || !(exerciseName in s.byExercise)) return {}
      const byExercise = { ...s.byExercise }
      delete byExercise[exerciseName]
      return { byExercise }
    }),
}))
