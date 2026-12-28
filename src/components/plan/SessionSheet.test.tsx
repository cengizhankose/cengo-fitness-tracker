import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { realStrengthLog } from '@/components/exercise/__fixtures__/realStrengthLog'
import { useStore } from '@/store'
import { useGarminDailyStore } from '@/store/garminDaily'
import { SessionSheet } from './SessionSheet'

const exerciseRow = (name: string) => screen.getByRole('listitem', { name })

describe('SessionSheet', () => {
  beforeEach(() => {
    useGarminDailyStore.setState({ days: {} })
    useStore.setState({
      strengthLog: [
        ...realStrengthLog(),
        {
          id: 's1',
          date: '2026-11-17',
          exerciseName: 'Incline Dumbbell Press',
          sets: [{ id: 'k1', weightKg: 30, reps: 8, rpe: 6, kind: 'working' }],
          sessionId: 'session-1',
          createdAt: '2026-11-17T06:10:00.000Z',
        },
      ],
      activeSession: {
        id: 'session-1',
        date: '2026-11-17',
        planSessionId: 'push',
        exerciseNames: ['Bench Press', 'Incline Dumbbell Press'],
        currentIndex: 1,
        startedAt: '2026-11-17T06:00:00.000Z',
      },
    })
  })

  it("does not let a set of the running session raise that session's own target", () => {
    render(
      <MemoryRouter>
        <SessionSheet sessionId="push" date="2026-11-17" onClose={() => {}} />
      </MemoryRouter>,
    )
    const row = within(exerciseRow('Incline Dumbbell Press'))
    expect(row.getByText('30 kg × 8')).toBeInTheDocument()
    expect(row.queryByText('+2,5 kg')).toBeNull()
    expect(row.getByText(/Geçen sefer/)).toHaveTextContent('Geçen sefer 30 kg × 7 · RPE 8 · Pzt 16 Kas')
  })
})
