import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useNutritionDailyStore } from '@/store/nutritionDaily'
import { pullNutritionDaily, type NutritionDailyClient } from './nutritionDaily'

const day = (date: string, kcal: number) => ({
  date,
  kcal,
  meals: [{ time: '12:30', name: 'Meal', kcal }],
  updatedAt: `${date}T20:00:00.000Z`,
})

function makeClient(pullAll: NutritionDailyClient['pullAll']): NutritionDailyClient {
  return { pullAll }
}

describe('pullNutritionDaily', () => {
  beforeEach(() => {
    useNutritionDailyStore.getState().resetAll()
  })

  it('is a no-op when sync is disabled (no client)', async () => {
    await expect(pullNutritionDaily(undefined)).resolves.toBeUndefined()
    expect(useNutritionDailyStore.getState().days).toEqual({})
  })

  it('makes the local copy equal to the server: a day deleted there disappears here', async () => {
    useNutritionDailyStore.getState().replaceAll([day('2026-12-20', 1800), day('2026-12-21', 2000)])

    await pullNutritionDaily(makeClient(vi.fn().mockResolvedValue([day('2026-12-21', 2100), day('2026-12-22', 900)])))

    expect(useNutritionDailyStore.getState().days).toEqual({
      '2026-12-21': day('2026-12-21', 2100),
      '2026-12-22': day('2026-12-22', 900),
    })
  })

  it('a failed pull changes nothing and never throws', async () => {
    useNutritionDailyStore.getState().replaceAll([day('2026-12-20', 1800)])
    const before = useNutritionDailyStore.getState().days

    await expect(
      pullNutritionDaily(makeClient(vi.fn().mockRejectedValue(new Error('offline')))),
    ).resolves.toBeUndefined()
    expect(useNutritionDailyStore.getState().days).toBe(before)
  })
})
