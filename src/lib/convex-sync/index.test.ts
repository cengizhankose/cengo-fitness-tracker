import { afterEach, describe, expect, it, vi } from 'vitest'
import { useStore } from '@/store'
import { initConvexSync, stopConvexSync, watchForeground } from './index'
import type { SyncClient } from './client'

const client = vi.hoisted(() => ({
  pull: vi.fn<SyncClient['pull']>(),
  push: vi.fn<SyncClient['push']>(),
  syncStateCursor: vi.fn<SyncClient['syncStateCursor']>(),
}))

vi.mock('./client', () => ({
  createSyncClient: () => client,
  // No URL: the pull-only activity and Garmin clients stay disabled.
  getConvexUrl: () => undefined,
  getSyncSecret: () => undefined,
}))

afterEach(() => {
  stopConvexSync()
  localStorage.clear()
  useStore.getState().resetAll()
})

describe('initConvexSync', () => {
  it('pushes what was logged while the backend was unreachable, once the startup pull is done', async () => {
    client.pull.mockResolvedValue([])
    client.push.mockResolvedValue(undefined)
    // Logged in an earlier app run whose pushes all failed: nothing changes the store again.
    useStore.getState().addStrengthEntry({
      date: '2026-12-01',
      exerciseName: 'Bench Press',
      sets: [{ weightKg: 80, reps: 5 }],
    })

    initConvexSync()

    await vi.waitFor(() =>
      expect(client.push).toHaveBeenCalledWith('strengthLog', [
        expect.objectContaining({ exerciseName: 'Bench Press' }),
      ]),
    )
    const lastPull = Math.max(...client.pull.mock.invocationCallOrder)
    const firstPush = Math.min(...client.push.mock.invocationCallOrder)
    expect(lastPull).toBeLessThan(firstPush)
  })
})

describe('watchForeground', () => {
  let visibility: DocumentVisibilityState = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)

  it('pulls on return to the foreground or coming online, at most once a minute', () => {
    let now = 1_000_000
    const pull = vi.fn()
    const stop = watchForeground(pull, () => now)
    const foreground = () => document.dispatchEvent(new Event('visibilitychange'))
    const online = () => window.dispatchEvent(new Event('online'))

    // Right after the startup pull: nothing.
    now += 30_000
    foreground()
    online()
    expect(pull).not.toHaveBeenCalled()

    now += 30_000
    foreground()
    expect(pull).toHaveBeenCalledTimes(1)
    online()
    expect(pull).toHaveBeenCalledTimes(1)

    // Going to the background never pulls.
    now += 120_000
    visibility = 'hidden'
    foreground()
    expect(pull).toHaveBeenCalledTimes(1)
    visibility = 'visible'
    online()
    expect(pull).toHaveBeenCalledTimes(2)

    stop()
    now += 120_000
    foreground()
    expect(pull).toHaveBeenCalledTimes(2)
  })
})
