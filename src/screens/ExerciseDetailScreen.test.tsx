import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { realStrengthLog } from '@/components/exercise/__fixtures__/realStrengthLog'
import { useStore } from '@/store'
import { useGarminDailyStore } from '@/store/garminDaily'
import type { StrengthLogEntry } from '@/types/userData'
import { ExerciseDetailScreen } from './ExerciseDetailScreen'

function renderDetail(name: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>Bugün</p> },
      { path: '/exercises', element: <p>Liste</p> },
      { path: '/exercises/:name', element: <ExerciseDetailScreen /> },
      { path: '/history', element: <p>Zaman çizelgesi</p> },
    ],
    { initialEntries: [`/exercises/${encodeURIComponent(name)}`] },
  )
  const user = userEvent.setup()
  render(<RouterProvider router={router} />)
  return user
}

const card = (title: string) => {
  const heading = screen.getByRole('heading', { name: title })
  const section = heading.closest('section')
  if (!section) throw new Error(`no card for ${title}`)
  return within(section)
}

const historyRows = () => screen.queryByRole('list', { name: 'Antrenman günleri' })?.querySelectorAll('li') ?? []

describe('ExerciseDetailScreen', () => {
  beforeEach(() => {
    // Tuesday: the Push day of the weekly template.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 17, 9, 0))
    useStore.setState({ strengthLog: realStrengthLog(), activeSession: undefined })
    useGarminDailyStore.setState({ days: {} })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it("leads with today's session target and the first-time hint for Bench Press without history", () => {
    renderDetail('Bench Press')
    expect(screen.getByRole('heading', { level: 1, name: 'Bench Press' })).toBeInTheDocument()
    const target = card('Sıradaki hedef')
    expect(target.getByText('Push · Bugün')).toBeInTheDocument()
    expect(target.getByText('1 × 5')).toBeInTheDocument()
    expect(target.getByText('80 kg')).toBeInTheDocument()
    expect(target.getByText('İlk kez: 80 kg ile başla.')).toBeInTheDocument()
    expect(screen.queryByText(/^Son ·/)).toBeNull()
    expect(historyRows()).toHaveLength(0)
    expect(card('Geçmiş').getByText('Henüz kayıt yok')).toBeInTheDocument()
    expect(card('Geçmiş').getByRole('link', { name: "Bugün'e git" })).toHaveAttribute('href', '/')
  })

  it('merges both Machine Chest Press entries into one dated row that opens the day', () => {
    renderDetail('Machine Chest Press')
    const rows = historyRows()
    expect(rows).toHaveLength(1)
    const row = within(rows[0] as HTMLElement).getByRole('link')
    expect(row).toHaveTextContent('Pzt 16 Kas')
    expect(row).toHaveTextContent('40 kg × 10, 12')
    expect(row).toHaveTextContent('RPE 7, 7')
    expect(row).toHaveTextContent('880 kg')
    expect(row).toHaveAttribute('href', '/history?date=2026-11-16')

    expect(screen.getByText('Son · 16 Kas').parentElement).toHaveTextContent('40kg × 12')
    expect(screen.getByText(/^Tahmini 1TM/)).toHaveTextContent('Tahmini 1TM 56 kg · 16 Kas')

    // A single training day is told in a sentence, not drawn as one dot.
    expect(
      screen.getByText('Tek kayıt var: 40 kg (16 Kas). Grafik ikinci antrenman gününden sonra çıkar.'),
    ).toBeInTheDocument()
  })

  it('folds the other sessions containing the exercise with their own targets', async () => {
    const user = renderDetail('Machine Chest Press')
    const target = card('Sıradaki hedef')
    expect(target.getByText('Push · Bugün')).toBeInTheDocument()
    expect(target.getByText('1 × 12')).toBeInTheDocument()
    expect(target.getByText('42,5 kg')).toBeInTheDocument()
    expect(target.getByText('Kolay geldi: +2,5 kg, 42,5 kg dene.')).toBeInTheDocument()

    const fold = target.getByRole('button', { name: /Diğer seanslar/ })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    await user.click(fold)
    const other = target.getByText('Üst vücut superset · Perşembe, Cumartesi (isteğe bağlı)').closest('li')!
    expect(other).toHaveTextContent('2 × 12')
    expect(other).toHaveTextContent('42,5 kg')
  })

  it("follows the running session's target and its recovery adjustment", () => {
    useStore.setState({
      activeSession: {
        id: 'session-1',
        date: '2026-11-17',
        planSessionId: 'upper-superset',
        exerciseNames: ['Machine Chest Press', 'Lat Pulldown'],
        currentIndex: 0,
        startedAt: '2026-11-17T06:00:00.000Z',
        recovery: { level: 'light', reasons: ['HRV 40 ms, normalin 60'] },
      },
    })
    renderDetail('Machine Chest Press')
    const target = card('Sıradaki hedef')
    expect(target.getByText('Üst vücut superset · Sürüyor')).toBeInTheDocument()
    expect(target.getByText('2 × 12')).toBeInTheDocument()
    expect(target.getByText('35 kg')).toBeInTheDocument()
    expect(target.getByText('Toparlanma düşük, bugün %10 hafif.')).toBeInTheDocument()
  })

  it("does not let a set of the running session raise that session's own target", () => {
    const running: StrengthLogEntry = {
      id: 's1',
      date: '2026-11-17',
      exerciseName: 'Incline Dumbbell Press',
      sets: [{ id: 'k1', weightKg: 30, reps: 8, rpe: 6, kind: 'working' }],
      sessionId: 'session-1',
      createdAt: '2026-11-17T06:10:00.000Z',
    }
    useStore.setState({
      strengthLog: [...realStrengthLog(), running],
      activeSession: {
        id: 'session-1',
        date: '2026-11-17',
        planSessionId: 'push',
        exerciseNames: ['Bench Press', 'Incline Dumbbell Press'],
        currentIndex: 1,
        startedAt: '2026-11-17T06:00:00.000Z',
      },
    })
    renderDetail('Incline Dumbbell Press')
    const target = card('Sıradaki hedef')
    expect(target.getByText('Push · Sürüyor')).toBeInTheDocument()
    expect(target.getByText('30 kg')).toBeInTheDocument()
    expect(target.getByText(/^Aynı yükle devam/)).toBeInTheDocument()
    // History and the last set still include it.
    expect(screen.getByText('Son · 17 Kas').parentElement).toHaveTextContent('30kg × 8RPE 6')
  })

  it('holds the load when the target reps were missed', () => {
    renderDetail('Incline Dumbbell Press')
    const target = card('Sıradaki hedef')
    expect(target.getByText('1 × 8')).toBeInTheDocument()
    expect(target.getByText('30 kg')).toBeInTheDocument()
    expect(target.getByText(/^Aynı yükle devam/)).toBeInTheDocument()
  })

  it('resolves the "Pull Up / Lat Pulldown" alias to Lat Pulldown', () => {
    renderDetail('Pull Up / Lat Pulldown')
    expect(screen.getByRole('heading', { level: 1, name: 'Lat Pulldown' })).toBeInTheDocument()
    const rows = historyRows()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toHaveTextContent('60 kg × 10')
  })

  it('charts two days, raises an easy target and keeps the remaining stats folded', async () => {
    vi.setSystemTime(new Date(2026, 10, 20, 9, 0))
    const nextDay: StrengthLogEntry = {
      id: 'n1',
      date: '2026-11-19',
      exerciseName: 'Lat Pulldown',
      sets: [
        { id: 'w1', weightKg: 35, reps: 10, kind: 'warmup' },
        { id: 'k1', weightKg: 62.5, reps: 10, rpe: 7, kind: 'working' },
      ],
      sessionId: 'session-2',
      createdAt: '2026-11-19T06:10:00.000Z',
    }
    useStore.setState({ strengthLog: [...realStrengthLog(), nextDay] })
    const user = renderDetail('Lat Pulldown')

    const target = card('Sıradaki hedef')
    expect(target.getByText('Üst vücut superset · Perşembe')).toBeInTheDocument()
    expect(target.getByText('2 × 10')).toBeInTheDocument()
    expect(target.getByText('65 kg')).toBeInTheDocument()
    expect(target.getByText('Kolay geldi: +2,5 kg, 65 kg dene.')).toBeInTheDocument()

    expect(screen.getByText('Son · 19 Kas').parentElement).toHaveTextContent('62,5kg × 10RPE 7')
    expect(screen.getByText('En iyi · 19 Kas')).toBeInTheDocument()

    const rows = [...historyRows()].map((li) => li.textContent)
    expect(rows[0]).toContain('Per 19 Kas62,5 kg × 10 · 1 ısınmaRPE 7')
    expect(rows[1]).toContain('Pzt 16 Kas')

    const chart = card('Gelişim')
    expect(chart.getByRole('img', { name: 'En ağır set: 60 kg → 62,5 kg, 2 gün.' })).toBeInTheDocument()
    await user.click(chart.getByRole('radio', { name: 'Efor (RPE)' }))
    expect(chart.getByRole('img', { name: 'RPE: RPE 9 → RPE 7, 2 gün.' })).toBeInTheDocument()

    const stats = screen.getByRole('button', { name: 'Diğer istatistikler' })
    expect(stats).toHaveAttribute('aria-expanded', 'false')
    await user.click(stats)
    expect(screen.getByText('Önceki güne göre').parentElement).toHaveTextContent('arttı · önce 60 kg × 10 · RPE 9')
    expect(screen.getByText('Antrenman günü').parentElement).toHaveTextContent('2')
  })

  it('says so instead of drawing a flat line when the load never changed', () => {
    const again: StrengthLogEntry = {
      id: 'n2',
      date: '2026-11-17',
      exerciseName: 'Rope Pushdown',
      sets: [{ weightKg: 35, reps: 12, rpe: 8 }],
      createdAt: '2026-11-17T06:40:00.000Z',
    }
    useStore.setState({ strengthLog: [...realStrengthLog(), again] })
    renderDetail('Rope Pushdown')
    expect(card('Gelişim').getByText('2 antrenman gününün hepsinde 35 kg (16 Kas – 17 Kas).')).toBeInTheDocument()
    expect(card('Gelişim').queryByRole('img')).toBeNull()
  })

  it('shows an empty state for an unknown exercise', () => {
    renderDetail('Nope Press')
    expect(screen.getByText('Bu hareket yok')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Hareketlere dön' })).toHaveAttribute('href', '/exercises')
  })
})
