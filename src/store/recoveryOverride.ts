import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type { IsoDate } from '@/types/userData'

/** localStorage key holding the persist envelope `{ state, version }`. */
export const RECOVERY_OVERRIDE_STORAGE_KEY = 'cengo-recovery-override'

export interface RecoveryOverrideState {
  /**
   * The one day "Normal plana dön" was chosen: on that date sessions start without the Garmin
   * recovery adjustment. Any other date (tomorrow included) follows Garmin again.
   */
  date?: IsoDate
  /** Switches the recovery adjustment off for `date`, replacing any earlier day. */
  setNormal: (date: IsoDate) => void
  /** Follows Garmin again. */
  clear: () => void
}

/** The owner's "train normally today anyway" choice; device-local, never synced or backed up. */
export const useRecoveryOverrideStore = create<RecoveryOverrideState>()(
  persist(
    (set) => ({
      date: undefined,
      setNormal: (date) => set({ date }),
      clear: () => set({ date: undefined }),
    }),
    {
      name: RECOVERY_OVERRIDE_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ date: s.date }),
    },
  ),
)

/** Whether the normal plan was chosen for `date` (outside React). */
export function isNormalPlanChosen(date: IsoDate): boolean {
  return useRecoveryOverrideStore.getState().date === date
}
