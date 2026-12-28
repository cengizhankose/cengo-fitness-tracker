import { useMemo } from 'react'
import { groupStrengthByDay } from '@/lib/exerciseStats'
import type { ExerciseDay } from '@/lib/exerciseStats'
import { useStrengthLog } from '@/store/selectors'
import type { IsoDate } from '@/types/userData'

/** Today's exercises (canonical names, logged order) with at least one working set. */
export function useLoggedToday(today: IsoDate): ExerciseDay[] {
  const strengthLog = useStrengthLog()
  return useMemo(
    () => groupStrengthByDay(strengthLog).filter((d) => d.date === today && d.workingSets.length > 0),
    [strengthLog, today],
  )
}
