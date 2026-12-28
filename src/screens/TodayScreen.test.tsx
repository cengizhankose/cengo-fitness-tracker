import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { TodayScreen } from '@/screens/TodayScreen'
import { addDays } from '@/lib/dates'
import { sessionById, sessionExercises } from '@/lib/plan'
import { useStore } from '@/store'
import { useActivitiesStore } from '@/store/activities'
import { useGarminDailyStore } from '@/store/garminDaily'
import { useNutritionDailyStore } from '@/store/nutritionDaily'
import { useRecoveryOverrideStore } from '@/store/recoveryOverride'
import type { GarminDaily } from '@/types/garminDaily'
import type { StrengthLogEntry } from '@/types/userData'

const startSession = vi.hoisted(() => vi.fn())
vi.mock('@/components/session/useStartSession', () => ({ useStartSession: () => startSession }))

/** Pins "today" to a local calendar date (only Date is faked; timers stay real for user-event). */
function setToday(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(y!, m! - 1, d!, 8, 30))
}

function renderToday() {
  return render(
    <MemoryRouter>
      <TodayScreen />
    </MemoryRouter>,
  )
}

/** The block of the first exercise inside the session block. */
const firstExercise = () => screen.getByText('İlk hareket').parentElement!

/** The 8 single-set entries logged on 2026-11-16 from the old Log screen (no sessionId). */
const REAL_2026_11_16: StrengthLogEntry[] = (
  [
    ['Incline Dumbbell Press', 30, 7, 8],
    ['Pull Up / Lat Pulldown', 60, 10, 9],
    ['Machine Chest Press', 40, 10, 7],
    ['Machine Chest Press', 40, 12, 7],
    ['Seated Cable Row', 50, 10, 9],
    ['Lateral Raise', 10, 20, 8],
    ['Cable Curl', 25, 12, 8],
    ['Rope Pushdown', 35, 12, 7],
  ] as const
).map(([exerciseName, weightKg, reps, rpe], i) => ({
  id: `real-${i}`,
  date: '2026-11-16',
  exerciseName,
  sets: [{ weightKg, reps, rpe }],
  createdAt: `2026-11-16T07:${String(10 + i * 3).padStart(2, '0')}:00.000Z`,
}))

beforeEach(() => {
  startSession.mockClear()
  useActivitiesStore.setState({ activities: {} })
  useGarminDailyStore.setState({ days: {} })
  useNutritionDailyStore.setState({ days: {} })
  useRecoveryOverrideStore.setState({ date: undefined })
})

describe('TodayScreen — plan of the day', () => {
  it('Tuesday: Push with its first exercise and target, started from the footer by name', async () => {
    setToday('2026-11-17')
    renderToday()

    const push = sessionById('push')!
    expect(screen.getByRole('heading', { name: 'Push' }).closest('section')).toHaveTextContent(
      `${push.durationMin} dk · ${sessionExercises(push).length} hareket`,
    )
    expect(firstExercise()).toHaveTextContent('Bench Press')
    expect(firstExercise()).toHaveTextContent('80 kg × 5')

    await userEvent.click(screen.getByRole('button', { name: 'Push başlat' }))
    expect(startSession).toHaveBeenCalledWith('push')
  })

  it('"Seansı gör" opens the whole session, "Başka seans" the picker', async () => {
    setToday('2026-11-17')
    renderToday()

    await userEvent.click(screen.getByRole('button', { name: 'Seansı gör' }))
    const sheet = screen.getByRole('dialog', { name: 'Push' })
    expect(within(sheet).getByText('Machine Chest Press')).toBeInTheDocument()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Kapat' }))

    await userEvent.click(screen.getByRole('button', { name: 'Başka seans' }))
    expect(screen.getByRole('dialog', { name: 'Seans seç' })).toBeInTheDocument()
  })

  it('Sunday shows the run with its target and pulse rule and no strength button in the footer', () => {
    setToday('2026-11-22')
    renderToday()

    const runCard = screen.getByRole('heading', { name: 'Grup koşusu' }).closest('section')!
    expect(runCard).toHaveTextContent('8 km')
    expect(runCard).toHaveTextContent("Nabız 155 altı; 162'yi geçerse yürü")
    expect(screen.queryByRole('button', { name: /başlat$/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Antrenman ekle' })).toBeInTheDocument()
  })

  it('Thursday lists the easy run under the session and starts the superset by name', () => {
    setToday('2026-11-19')
    renderToday()

    expect(screen.getByRole('heading', { name: 'Üst vücut superset' })).toBeInTheDocument()
    expect(screen.getByText('Kolay koşu · 20 dk')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Üst vücut superset başlat' })).toBeInTheDocument()
  })

  it('Friday shows the evening football next to the short session', () => {
    setToday('2026-11-20')
    renderToday()

    expect(screen.getByRole('button', { name: 'Kısa seans başlat' })).toBeInTheDocument()
    expect(screen.getByText('Halısaha')).toBeInTheDocument()
    expect(screen.getByText('Akşam')).toBeInTheDocument()
  })

  it('Saturday offers both alternatives without a start button; a row opens its session', async () => {
    setToday('2026-11-21')
    renderToday()

    expect(screen.getByRole('heading', { name: 'Seçmeli gün' })).toBeInTheDocument()
    expect(screen.getByText('Kolay koşu · 30 dk')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /başlat$/ })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /Üst vücut superset/ }))
    const sheet = screen.getByRole('dialog', { name: 'Üst vücut superset' })
    await userEvent.click(within(sheet).getByRole('button', { name: 'Bu seansı başlat' }))
    expect(startSession).toHaveBeenCalledWith('upper-superset')
  })

  it('the week strip and the latest Garmin activity are gone', () => {
    setToday('2026-11-17')
    renderToday()
    expect(screen.queryByText('Bu hafta')).not.toBeInTheDocument()
    expect(screen.queryByText('Son aktivite')).not.toBeInTheDocument()
  })
})

describe('TodayScreen — recovery', () => {
  function seedGarmin(today: string, todayRow: Partial<GarminDaily> | undefined) {
    const days: Record<string, GarminDaily> = {}
    for (let i = 1; i <= 20; i++) {
      const d = addDays(today, -i)
      days[d] = { date: d, hrvNightAvg: 60 + (i % 7), restingHr: 50 + (i % 3), updatedAt: `${d}T08:00:00.000Z` }
    }
    if (todayRow) days[today] = { date: today, updatedAt: `${today}T08:00:00.000Z`, ...todayRow }
    useGarminDailyStore.setState({ days })
  }

  it('hold: says what changes, with the reasons in a fold', async () => {
    setToday('2026-11-17')
    seedGarmin('2026-11-17', { hrvNightAvg: 48, restingHr: 51 })
    renderToday()

    expect(screen.getByText('bugün artış yok')).toBeInTheDocument()
    expect(screen.queryByText('HRV 48 ms, normalin 63')).not.toBeInTheDocument()
    const why = screen.getByRole('button', { name: 'Neden?' })
    expect(why).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(why)
    expect(why).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('HRV 48 ms, normalin 63')).toBeInTheDocument()
  })

  it('light: lighter first target; "Normal plana dön" restores it for today only and can be undone', async () => {
    setToday('2026-11-17')
    seedGarmin('2026-11-17', { hrvNightAvg: 48, restingHr: 58 })
    renderToday()

    expect(screen.getByText('bugün ağırlıklar %10 hafif')).toBeInTheDocument()
    expect(firstExercise()).toHaveTextContent('70 kg × 5')

    await userEvent.click(screen.getByRole('button', { name: 'Normal plana dön' }))
    expect(firstExercise()).toHaveTextContent('80 kg × 5')
    expect(useRecoveryOverrideStore.getState().date).toBe('2026-11-17')
    expect(screen.queryByText('bugün ağırlıklar %10 hafif')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Öneriye dön' }))
    expect(firstExercise()).toHaveTextContent('70 kg × 5')
    expect(useRecoveryOverrideStore.getState().date).toBeUndefined()
  })

  it("a normal-plan choice from another day doesn't carry over", () => {
    setToday('2026-11-17')
    seedGarmin('2026-11-17', { hrvNightAvg: 48, restingHr: 58 })
    useRecoveryOverrideStore.setState({ date: '2026-11-16' })
    renderToday()
    expect(firstExercise()).toHaveTextContent('70 kg × 5')
    expect(screen.getByRole('button', { name: 'Normal plana dön' })).toBeInTheDocument()
  })

  it('stays quiet when normal or when only an older row exists', () => {
    setToday('2026-11-17')
    seedGarmin('2026-11-17', { hrvNightAvg: 63, restingHr: 51 })
    const { unmount } = renderToday()
    expect(screen.queryByRole('button', { name: 'Normal plana dön' })).not.toBeInTheDocument()
    unmount()

    seedGarmin('2026-11-17', undefined)
    useGarminDailyStore.setState((s) => ({
      days: { ...s.days, '2026-11-16': { date: '2026-11-16', hrvNightAvg: 30, updatedAt: '2026-11-16T08:00:00.000Z' } },
    }))
    renderToday()
    expect(screen.queryByRole('button', { name: 'Normal plana dön' })).not.toBeInTheDocument()
  })
})

describe('TodayScreen — before, during and after the session', () => {
  it('during: "Devam et" in the footer with exercise progress, no start button', () => {
    setToday('2026-11-16')
    const names = sessionExercises(sessionById('pull')!).map((ex) => ex.name)
    useStore.setState({
      activeSession: {
        id: 'run-1',
        date: '2026-11-16',
        planSessionId: 'pull',
        exerciseNames: names,
        currentIndex: 1,
        startedAt: '2026-11-16T07:00:00.000Z',
      },
      strengthLog: [
        {
          id: 'e1',
          date: '2026-11-16',
          exerciseName: 'Deadlift',
          sessionId: 'run-1',
          sets: [
            { id: 's0', weightKg: 70, reps: 5, kind: 'warmup' },
            { id: 's1', weightKg: 120, reps: 5, rpe: 9, kind: 'working' },
          ],
          createdAt: '2026-11-16T07:05:00.000Z',
        },
      ],
    })
    renderToday()

    expect(screen.getByRole('link', { name: 'Devam et' })).toHaveAttribute('href', '/session')
    expect(screen.getByRole('progressbar', { name: 'Hareket' }).closest('section')).toHaveTextContent(
      `1/${names.length}`,
    )
    expect(screen.getByText(names[1]!)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pull başlat' })).not.toBeInTheDocument()
  })

  it('after: what was done, the next planned day, and only a quiet "Başka seans ekle"', async () => {
    setToday('2026-11-17')
    useStore.getState().addStrengthEntry({
      date: '2026-11-17',
      exerciseName: 'Bench Press',
      sets: [{ weightKg: 80, reps: 5, rpe: 9 }],
    })
    renderToday()

    expect(screen.queryByRole('button', { name: 'Push başlat' })).not.toBeInTheDocument()
    const card = screen.getByRole('heading', { name: 'Push' }).closest('section')!
    expect(within(card).getByText('Yapıldı')).toBeInTheDocument()
    expect(card).toHaveTextContent('Yarın · Omuz + kol · 40 dk')
    expect(within(card).getByRole('button', { name: 'Başka seans ekle' })).toBeInTheDocument()

    await userEvent.click(within(card).getByRole('button', { name: /1 hareket · 1 set/ }))
    const logged = screen.getByRole('list', { name: 'Bugün kaydedilenler' })
    expect(within(logged).getByRole('link', { name: /Bench Press/ })).toHaveTextContent('80 kg × 5 · RPE 9')
  })

  it('after on Thursday: the run still to do is the next thing, not tomorrow', () => {
    setToday('2026-11-19')
    useStore.getState().addStrengthEntry({
      date: '2026-11-19',
      exerciseName: 'Machine Chest Press',
      sets: [{ weightKg: 45, reps: 12, rpe: 8 }],
    })
    renderToday()

    expect(screen.getByText('Kolay koşu · 20 dk')).toBeInTheDocument()
    expect(screen.queryByText(/^Yarın/)).not.toBeInTheDocument()
  })
})

describe('TodayScreen — Günlük', () => {
  it('one folded row with the count; unfolding shows the checks and ticking writes today', async () => {
    setToday('2026-11-17')
    renderToday()

    const row = screen.getByRole('button', { name: /Günlük · 0\/3/ })
    expect(row).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    await userEvent.click(row)

    const protein = screen.getByRole('checkbox', { name: 'Protein tuttu' })
    await userEvent.click(protein)
    expect(useStore.getState().checklist['2026-11-17']?.items.hitProteinTarget).toBe(true)
    expect(screen.getByRole('button', { name: /Günlük · 1\/3/ })).toHaveTextContent('Antrenman, Uyku')
  })

  it('the workout tick reflects the auto-tick from logging and stays toggleable', async () => {
    setToday('2026-11-17')
    useStore.getState().addStrengthEntry({
      date: '2026-11-17',
      exerciseName: 'Bench Press',
      sets: [{ weightKg: 80, reps: 5, rpe: 8 }],
    })
    renderToday()

    await userEvent.click(screen.getByRole('button', { name: /Günlük · 1\/3/ }))
    const workout = screen.getByRole('checkbox', { name: /Antrenman yapıldı/ })
    expect(workout).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(workout)
    expect(useStore.getState().checklist['2026-11-17']?.items.completedWorkout).toBe(false)
  })
})

describe('TodayScreen — real 2026-11-16 data', () => {
  it('titles the done block "Bugünkü antrenman" (not Pull) and unfolds the 8 logged sets with RPE', async () => {
    setToday('2026-11-16')
    useStore.setState({
      strengthLog: REAL_2026_11_16,
      checklist: {
        '2026-11-16': {
          date: '2026-11-16',
          items: { completedWorkout: true },
          autoWorkout: true,
          updatedAt: '2026-11-16T07:40:00.000Z',
        },
      },
    })
    renderToday()

    expect(screen.queryByRole('heading', { name: 'Pull' })).not.toBeInTheDocument()
    const card = screen.getByRole('heading', { name: 'Bugünkü antrenman' }).closest('section')!
    expect(within(card).getByText('Yapıldı')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Pull başlat' })).not.toBeInTheDocument()

    await userEvent.click(within(card).getByRole('button', { name: /7 hareket · 8 set/ }))
    const logged = screen.getByRole('list', { name: 'Bugün kaydedilenler' })
    const rows = within(logged).getAllByRole('link')
    expect(rows.map((r) => r.getAttribute('href'))).toEqual(
      [
        'Incline Dumbbell Press',
        'Lat Pulldown',
        'Machine Chest Press',
        'Seated Cable Row',
        'Lateral Raise',
        'Cable Curl',
        'Rope Pushdown',
      ].map((n) => `/exercises/${encodeURIComponent(n)}`),
    )
    const chest = within(logged).getByRole('link', { name: /Machine Chest Press/ })
    expect(chest).toHaveTextContent('40 kg × 10 · RPE 7')
    expect(chest).toHaveTextContent('40 kg × 12 · RPE 7')
  })
})

describe('TodayScreen — food', () => {
  it("kcal and protein against the targets with what is left, opening /nutrition", () => {
    setToday('2026-11-17')
    useNutritionDailyStore.setState({
      days: {
        '2026-11-17': {
          date: '2026-11-17',
          kcal: 1250,
          proteinG: 95.4,
          meals: [
            { time: '08:10', name: 'Yulaf', kcal: 450, proteinG: 30 },
            { time: '13:05', name: 'Tavuk pilav', kcal: 800, proteinG: 65.4 },
          ],
          updatedAt: '2026-11-17T10:10:00.000Z',
        },
      },
    })
    renderToday()
    const link = screen.getByRole('link', { name: /Beslenme/ })
    expect(link).toHaveAttribute('href', '/nutrition')
    expect(screen.getByRole('progressbar', { name: 'Kalori' })).toHaveAttribute(
      'aria-valuetext',
      '1.250 / 2.400 kcal, 1.150 kalan',
    )
    expect(screen.getByRole('progressbar', { name: 'Protein' })).toHaveAttribute(
      'aria-valuetext',
      '95 / 190 g, 95 kalan',
    )
  })

  it('over the kcal target says how much, reached protein says done', () => {
    setToday('2026-11-17')
    useNutritionDailyStore.setState({
      days: {
        '2026-11-17': {
          date: '2026-11-17',
          kcal: 2550,
          proteinG: 200,
          meals: [{ time: '20:00', name: 'Akşam', kcal: 2550, proteinG: 200 }],
          updatedAt: '2026-11-17T20:10:00.000Z',
        },
      },
    })
    renderToday()
    expect(screen.getByText(/150 fazla/)).toBeInTheDocument()
    expect(screen.getByText(/Hedef tamam/)).toBeInTheDocument()
  })

  it('no meal yet is a normal state with the targets', () => {
    setToday('2026-11-17')
    renderToday()
    expect(screen.getByRole('link', { name: /Beslenme.*Henüz öğün yok.*Hedef 2\.400 kcal · 190 g protein/ })).toHaveAttribute(
      'href',
      '/nutrition',
    )
  })
})

describe('TodayScreen — weight', () => {
  it('one row with the dated last weigh-in and "Tartı gir"', async () => {
    setToday('2026-11-17')
    useStore.setState({
      checkIns: {
        '2026-11-14': {
          date: '2026-11-14',
          weightKg: 80.4,
          createdAt: '2026-11-14T06:00:00.000Z',
          updatedAt: '2026-11-14T06:00:00.000Z',
        },
      },
    })
    renderToday()
    expect(screen.getByRole('heading', { name: /Son tartı · Cmt 14 Kas.*80,4/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Tartı gir' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('TodayScreen — done block title', () => {
  it("uses the day's planned title when every logged exercise belongs to it", () => {
    setToday('2026-11-16')
    useStore.setState({
      strengthLog: REAL_2026_11_16.filter((e) => ['Seated Cable Row', 'Cable Curl'].includes(e.exerciseName)),
    })
    renderToday()
    expect(screen.getByRole('heading', { name: 'Pull' })).toBeInTheDocument()
  })

  it('uses the finished session matching the logged exercises when entries carry a sessionId', () => {
    setToday('2026-11-16')
    useStore.setState({
      strengthLog: REAL_2026_11_16.filter((e) =>
        ['Pull Up / Lat Pulldown', 'Machine Chest Press', 'Seated Cable Row'].includes(e.exerciseName),
      ).map((e) => ({ ...e, sessionId: 'session-1' })),
    })
    renderToday()
    expect(screen.getByRole('heading', { name: 'Üst vücut superset' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Pull' })).not.toBeInTheDocument()
  })

  it("uses the finished session's own record when there is one", () => {
    setToday('2026-11-16')
    useStore.setState({
      strengthLog: REAL_2026_11_16.filter((e) => e.exerciseName === 'Cable Curl').map((e) => ({
        ...e,
        sessionId: 'session-2',
      })),
      finishedSessions: {
        'session-2': {
          id: 'session-2',
          date: '2026-11-16',
          planSessionId: 'shoulders-arms',
          startedAt: '2026-11-16T07:00:00.000Z',
          finishedAt: '2026-11-16T07:40:00.000Z',
        },
      },
    })
    renderToday()
    expect(screen.getByRole('heading', { name: 'Omuz + kol' })).toBeInTheDocument()
  })
})
