import { beforeEach, describe, expect, it } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { realStrengthLog } from '@/components/exercise/__fixtures__/realStrengthLog'
import { useStore } from '@/store'
import { useGarminDailyStore } from '@/store/garminDaily'
import type { StrengthLogEntry } from '@/types/userData'
import { ExercisesScreen } from './ExercisesScreen'

function renderList() {
  return render(
    <MemoryRouter initialEntries={['/exercises']}>
      <ExercisesScreen />
    </MemoryRouter>,
  )
}

const row = (name: string) => screen.getByRole('link', { name: new RegExp(`^${name}`) })
const queryRow = (name: string) => screen.queryByRole('link', { name: new RegExp(`^${name}`) })

describe('ExercisesScreen', () => {
  beforeEach(() => {
    useStore.setState({ strengthLog: realStrengthLog(), activeSession: undefined })
    useGarminDailyStore.setState({ days: {} })
  })

  it('lists Machine Chest Press once with its last top set and effort', () => {
    renderList()
    const rows = screen.getAllByRole('link', { name: /^Machine Chest Press/ })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('40 kg × 12 · RPE 7 · 16 Kas')
    expect(rows[0]).toHaveAttribute('href', `/exercises/${encodeURIComponent('Machine Chest Press')}`)
  })

  it('shows the aliased "Pull Up / Lat Pulldown" history under Lat Pulldown in Sırt', () => {
    renderList()
    expect(queryRow('Pull Up / Lat Pulldown')).toBeNull()
    const back = screen.getByRole('region', { name: 'Sırt' })
    const lat = within(back).getByRole('link', { name: /^Lat Pulldown/ })
    expect(lat).toHaveTextContent('60 kg × 10 · RPE 9')
  })

  it('lists plan exercises without history, after the logged ones of their region', () => {
    renderList()
    expect(row('Bench Press')).toHaveTextContent('Henüz kayıt yok')
    const chest = within(screen.getByRole('region', { name: 'Göğüs' }))
      .getAllByRole('link')
      .map((l) => l.textContent ?? '')
    const index = (name: string) => chest.findIndex((t) => t.startsWith(name))
    expect(index('Incline Dumbbell Press')).toBeLessThan(index('Bench Press'))
    expect(index('Machine Chest Press')).toBeLessThan(index('Bench Press'))
    expect(index('Bench Press')).toBeLessThan(index('Push Up'))
  })

  it('filters by search text, ignoring case', async () => {
    const user = userEvent.setup()
    renderList()
    await user.type(screen.getByLabelText('Hareket ara'), 'BENCH')
    expect(row('Bench Press')).toBeInTheDocument()
    expect(queryRow('Squat')).toBeNull()
    expect(queryRow('Machine Chest Press')).toBeNull()

    await user.clear(screen.getByLabelText('Hareket ara'))
    await user.type(screen.getByLabelText('Hareket ara'), 'zzz')
    expect(screen.getByText('Sonuç yok')).toBeInTheDocument()
  })

  it('filters by region and only offers regions that have exercises', async () => {
    const user = userEvent.setup()
    renderList()
    const chips = screen.getByRole('radiogroup', { name: 'Bölge' })
    expect(within(chips).queryByRole('radio', { name: /Diğer/ })).toBeNull()

    await user.click(within(chips).getByRole('radio', { name: /Bacak/ }))
    expect(row('Squat')).toBeInTheDocument()
    expect(queryRow('Bench Press')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Göğüs' })).toBeNull()

    await user.click(within(chips).getByRole('radio', { name: /Tümü/ }))
    expect(row('Bench Press')).toBeInTheDocument()
  })

  it('badges only what changes the next decision: raise, 10% lighter, a record on the last day', () => {
    const day = (id: string, date: string, exerciseName: string, weightKg: number, reps: number, rpe: number): StrengthLogEntry => ({
      id,
      date,
      exerciseName,
      sets: [{ weightKg, reps, rpe }],
      createdAt: `${date}T06:00:00.000Z`,
    })
    useStore.setState({
      strengthLog: [
        ...realStrengthLog(),
        // A heavier pushdown at RPE 8: a record, but no raise.
        day('p2', '2026-11-17', 'Rope Pushdown', 37.5, 12, 8),
        // Three hard days without a new best: stalled.
        day('f1', '2026-11-09', 'Face Pull', 20, 15, 8),
        day('f2', '2026-11-11', 'Face Pull', 20, 15, 9),
        day('f3', '2026-11-13', 'Face Pull', 20, 15, 9),
        day('f4', '2026-11-15', 'Face Pull', 20, 15, 9),
      ],
    })
    renderList()

    expect(row('Machine Chest Press')).toHaveTextContent('Artır +2,5 kg')
    expect(row('Rope Pushdown')).toHaveTextContent('Rekor')
    expect(row('Face Pull')).toHaveTextContent('%10 hafif')
    expect(row('Incline Dumbbell Press')).toHaveTextContent(/^Incline Dumbbell Press30 kg × 7 · RPE 8 · 16 Kas$/)
    for (const word of ['yeni', 'aynı', 'düştü', 'arttı']) expect(screen.queryByText(word)).toBeNull()
  })

  it("does not badge a raise from the running session's own sets", () => {
    useStore.setState({
      strengthLog: [
        ...realStrengthLog(),
        {
          id: 's1',
          date: '2026-11-17',
          exerciseName: 'Incline Dumbbell Press',
          sets: [{ weightKg: 30, reps: 8, rpe: 6 }],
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
    renderList()
    expect(row('Incline Dumbbell Press')).toHaveTextContent('30 kg × 8 · RPE 6 · 17 Kas')
    expect(row('Incline Dumbbell Press')).not.toHaveTextContent('Artır')

    act(() => useStore.setState({ activeSession: undefined }))
    expect(row('Incline Dumbbell Press')).toHaveTextContent('Artır +2,5 kg')
  })

  it('without any log leads to Bugün', () => {
    useStore.setState({ strengthLog: [] })
    renderList()
    expect(screen.getByText(/^Henüz kayıt yok\. İlk seansı/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: "Bugün'e git" })).toHaveAttribute('href', '/')
  })

  it('puts exercises logged outside the plan in Diğer', () => {
    useStore.setState({
      strengthLog: [
        ...realStrengthLog(),
        {
          id: 'x1',
          date: '2026-11-17',
          exerciseName: 'Dips',
          sets: [{ weightKg: 0, reps: 10, rpe: 8 }],
          createdAt: '2026-11-17T06:00:00.000Z',
        },
      ],
    })
    renderList()
    const other = screen.getByRole('region', { name: 'Diğer' })
    expect(within(other).getByRole('link', { name: /^Dips/ })).toHaveTextContent('0 kg × 10 · RPE 8')
  })
})
