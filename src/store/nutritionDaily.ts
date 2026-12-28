import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type { StateStorage } from 'zustand/middleware'
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval'
import type { NutritionDay } from '@/types/nutritionDaily'
import type { IsoDate } from '@/types/userData'

/** IndexedDB key holding the persist envelope `{ state, version }`. */
export const NUTRITION_DAILY_STORAGE_KEY = 'cengo-nutrition-daily'

/** One row per day with every meal grows without bound, so like garminDaily it lives in IndexedDB. */
const idbStorage: StateStorage = {
  getItem: async (name) => (await idbGet<string>(name)) ?? null,
  setItem: async (name, value) => {
    await idbSet(name, value)
  },
  removeItem: async (name) => {
    await idbDel(name)
  },
}

export interface NutritionDailyState {
  /** Keyed by NutritionDay.date. A full copy of the server table. */
  days: Record<IsoDate, NutritionDay>
  /**
   * Replaces every day with a successful full pull: a day deleted on the server (its meals
   * removed in kaloli-bot) disappears here too.
   */
  replaceAll: (pulled: NutritionDay[]) => void
  resetAll: () => void
}

/** The owner's daily food log (kaloli-bot), pulled from Convex. */
export const useNutritionDailyStore = create<NutritionDailyState>()(
  persist(
    (set) => ({
      days: {},
      replaceAll: (pulled) => set({ days: Object.fromEntries(pulled.map((day) => [day.date, day])) }),
      resetAll: () => set({ days: {} }),
    }),
    {
      name: NUTRITION_DAILY_STORAGE_KEY,
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({ days: s.days }),
    },
  ),
)
