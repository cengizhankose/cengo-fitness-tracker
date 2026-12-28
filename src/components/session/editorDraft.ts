import type { SetDraft } from '@/components/strength/setDraft'
import { setKind } from '@/lib/exerciseStats'
import type { ExerciseSummary, NextTarget } from '@/lib/exerciseStats'
import type { PlanExercise } from '@/types/plan'
import type { StrengthSet } from '@/types/userData'

/** The next set being entered for one exercise: its numbers and whether it is a warmup. */
export interface EditorDraft {
  set: SetDraft
  warmup: boolean
}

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
