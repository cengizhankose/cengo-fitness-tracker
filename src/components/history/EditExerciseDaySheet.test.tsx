import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { exerciseHistory } from '@/lib/exerciseStats'
import { useStore } from '@/store'
import { EditExerciseDaySheet } from './EditExerciseDaySheet'

const DATE = '2026-11-17'

function seedEntry(sessionId?: string) {
  useStore.setState({
    strengthLog: [
      {
        id: 'e1',
        date: DATE,
        exerciseName: 'Bench Press',
        sets: [{ id: 's1', weightKg: 80, reps: 5, kind: 'working' }],
        ...(sessionId && { sessionId }),
        createdAt: `${DATE}T06:00:00.000Z`,
      },
    ],
  })
  return exerciseHistory(useStore.getState().strengthLog, 'Bench Press')[0]!
}

describe('EditExerciseDaySheet', () => {
  it('keeps the date of a running session fixed and says why', () => {
    const id = useStore.getState().startSession(DATE, 'push', ['Bench Press'])
    render(<EditExerciseDaySheet exerciseDay={seedEntry(id)} onClose={() => {}} />)

    expect(screen.getByLabelText('Tarih')).toBeDisabled()
    expect(screen.getByText(/Seans sürüyor; tarihi seans bitince değiştirebilirsin/)).toBeInTheDocument()
  })

  it('lets the date of a finished entry change', () => {
    render(<EditExerciseDaySheet exerciseDay={seedEntry()} onClose={() => {}} />)
    expect(screen.getByLabelText('Tarih')).toBeEnabled()
  })
})
