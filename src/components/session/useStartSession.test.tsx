import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { addDays } from '@/lib/dates'
import { useStore } from '@/store'
import { useGarminDailyStore } from '@/store/garminDaily'
import { useRecoveryOverrideStore } from '@/store/recoveryOverride'
import type { GarminDaily } from '@/types/garminDaily'
import { useStartSession } from './useStartSession'

const TODAY = '2026-11-17'

/** 20 ordinary days, then a morning with low HRV and high resting pulse (light). */
function seedPoorRecovery() {
  const days: Record<string, GarminDaily> = {}
  for (let i = 1; i <= 20; i++) {
    const d = addDays(TODAY, -i)
    days[d] = { date: d, hrvNightAvg: 60 + (i % 7), restingHr: 50 + (i % 3), updatedAt: `${d}T08:00:00.000Z` }
  }
  days[TODAY] = { date: TODAY, hrvNightAvg: 48, restingHr: 58, updatedAt: `${TODAY}T08:00:00.000Z` }
  useGarminDailyStore.setState({ days })
}

const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter>{children}</MemoryRouter>

describe('useStartSession — recovery', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 17, 8, 30))
    seedPoorRecovery()
    useRecoveryOverrideStore.setState({ date: undefined })
  })

  it("fixes today's lighter session from Garmin", () => {
    const { result } = renderHook(() => useStartSession(), { wrapper })
    result.current('push')
    expect(useStore.getState().activeSession?.recovery?.level).toBe('light')
  })

  it('starts the normal plan when "Normal plana dön" was chosen today', () => {
    useRecoveryOverrideStore.getState().setNormal(TODAY)
    const { result } = renderHook(() => useStartSession(), { wrapper })
    result.current('push')
    expect(useStore.getState().activeSession).toBeDefined()
    expect(useStore.getState().activeSession?.recovery).toBeUndefined()
  })

  it('a choice made on an earlier day does not apply', () => {
    useRecoveryOverrideStore.getState().setNormal(addDays(TODAY, -1))
    const { result } = renderHook(() => useStartSession(), { wrapper })
    result.current('push')
    expect(useStore.getState().activeSession?.recovery?.level).toBe('light')
  })
})
