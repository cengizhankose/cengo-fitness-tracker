import { useMemo } from 'react'
import { readiness, sessionRecovery } from '@/lib/readiness'
import { useGarminDailyStore } from '@/store/garminDaily'
import { useRecoveryOverrideStore } from '@/store/recoveryOverride'
import type { IsoDate, SessionRecovery } from '@/types/userData'

export interface TodayRecovery {
  /** What Garmin suggests today (hold/light), whether or not the normal plan was chosen. */
  suggested?: SessionRecovery
  /** "Normal plana dön" was chosen for today. */
  normalChosen: boolean
  /** The adjustment that applies: the suggestion unless the normal plan was chosen. */
  effective?: SessionRecovery
}

/** Today's recovery adjustment as the preview and `useStartSession` apply it. */
export function useTodayRecovery(today: IsoDate): TodayRecovery {
  const garminDays = useGarminDailyStore((s) => s.days)
  const normalChosen = useRecoveryOverrideStore((s) => s.date === today)
  const suggested = useMemo(
    () => sessionRecovery(readiness(Object.values(garminDays), today)),
    [garminDays, today],
  )
  return { suggested, normalChosen, effective: normalChosen ? undefined : suggested }
}
