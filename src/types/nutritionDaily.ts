import type { IsoDate, IsoTimestamp } from './userData'

/** One meal as kaloli-bot estimated it. */
export interface NutritionMeal {
  /** Local wall-clock "HH:mm" (Europe/Istanbul) the meal was posted. */
  time: string
  name: string
  kcal: number
  proteinG?: number
}

/**
 * One calendar day of the owner's food log from kaloli-bot, pushed into Convex by
 * kalori_sync.py and pulled read-only into this app. A macro total is absent when no meal of
 * the day has it. Mirrors convex/validators.ts `nutritionDayFields` (+ the server's `updatedAt`).
 */
export interface NutritionDay {
  date: IsoDate
  kcal: number
  proteinG?: number
  carbsG?: number
  fatG?: number
  meals: NutritionMeal[]
  updatedAt: IsoTimestamp
}
