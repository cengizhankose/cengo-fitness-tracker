import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { UserEvent } from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { HistoryScreen } from '@/screens/HistoryScreen'
import { dayAnchorId } from '@/components/history/format'
import { addDays } from '@/lib/dates'
import { useStore } from '@/store'
import { useActivitiesStore } from '@/store/activities'
import type { Activity } from '@/types/activities'
import type { CheckIn, FinishedSession, RunLogEntry, StrengthLogEntry } from '@/types/userData'

/** A Wednesday; its week starts on 2026-11-16. */
const TODAY = '2026-11-18'

/** Made-up log: an older Bench Press day, then today's finished Push session with a record. */
const STRENGTH_LOG: StrengthLogEntry[] = [
  {
    id: 'old-bench',
    date: '2026-11-04',
    exerciseName: 'Bench Press',
    sets: [{ weightKg: 80, reps: 5, rpe: 8 }],
    createdAt: '2026-11-04T07:00:00.000Z',
  },
  {
    id: 'bench',
    date: TODAY,
    exerciseName: 'Bench Press',
    sets: [
      { id: 'w', weightKg: 40, reps: 5, kind: 'warmup' },
      { id: 'x', weightKg: 85, reps: 5, rpe: 8, kind: 'working' },
    ],
    sessionId: 'sess-1',
    progressionNote: 'Omuz rahattı.',
    createdAt: `${TODAY}T07:00:00.000Z`,
  },
  {
    id: 'incline',
    date: TODAY,
    exerciseName: 'Incline Dumbbell Press',
    sets: [{ id: 'y', weightKg: 30, reps: 8, rpe: 8, kind: 'working' }],
    sessionId: 'sess-1',
    createdAt: `${TODAY}T07:20:00.000Z`,
  },
]

const FINISHED: Record<string, FinishedSession> = {
  'sess-1': {
    id: 'sess-1',
    date: TODAY,
    planSessionId: 'push',
    startedAt: `${TODAY}T06:55:00.000Z`,
    finishedAt: `${TODAY}T07:40:00.000Z`,
  },
}

const RUN_LOG: RunLogEntry[] = [
  { id: 'run-1', date: '2026-11-12', distanceKm: 3, rpe: 5, notes: 'Sahil yolu.', createdAt: '2026-11-12T18:00:00.000Z' },
  // Mirror of the Garmin activity: never listed.
  { id: 'garmin-901', date: '2026-11-12', distanceKm: 5, durationMin: 30, createdAt: '2026-11-12T08:00:00.000Z' },
]

const RUN: Activity = {
  id: 'garmin-901',
  garminId: 901,
  type: 'running',
  sportGroup: 'run',
  name: 'Sabah koşusu',
  date: '2026-11-12',
  startTimeLocal: '2026-11-12 08:00:00',
  durationMin: 30,
  movingDurationMin: 30,
  distanceKm: 5,
  avgHr: 140,
  maxHr: 160,
  comment: 'Kolay tempoda dengeli bir koşu.',
  createdAt: '2026-11-12T20:00:00.000Z',
  updatedAt: '2026-11-12T20:00:00.000Z',
}

const CHECK_INS: Record<string, CheckIn> = {
  '2026-11-14': { date: '2026-11-14', weightKg: 90, createdAt: '2026-11-14T06:30:00.000Z', updatedAt: '2026-11-14T06:30:00.000Z' },
}

function seed() {
  useStore.setState({
    strengthLog: STRENGTH_LOG,
    runLog: RUN_LOG,
    checklist: {},
    checkIns: CHECK_INS,
    finishedSessions: FINISHED,
  })
  useActivitiesStore.setState({ activities: { [RUN.id]: RUN } })
}

function renderHistory(path = '/history') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/history" element={<HistoryScreen />} />
        <Route path="/exercises/:name" element={<p>detay</p>} />
        <Route path="/session/summary/:id" element={<p>özet</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

function dayRow(date: string): HTMLElement {
  const el = document.getElementById(dayAnchorId(date))
  if (!el) throw new Error(`no day row for ${date}`)
  return el
}

async function replaceNumber(user: UserEvent, input: HTMLElement, value: string) {
  await user.clear(input)
  await user.type(input, value)
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`))
  useStore.setState({ strengthLog: [], runLog: [], checkIns: {}, finishedSessions: undefined })
  useActivitiesStore.setState({ activities: {} })
})

describe('HistoryScreen', () => {
  it('groups days by week: this week, last week, then the date range', () => {
    seed()
    renderHistory()
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'Bu hafta',
      'Geçen hafta',
      '2–8 Kas',
    ])
  })

  it("opens today with the session name, totals with records, sets, warmups, notes and its summary", () => {
    seed()
    renderHistory()

    const today = dayRow(TODAY)
    const toggle = within(today).getByRole('button', { name: /^Bugün/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveTextContent('Push')
    expect(toggle).toHaveTextContent('2 set · 665 kg · 1 rekor')

    const bench = within(today).getByRole('link', { name: 'Bench Press' }).closest('li')!
    expect(bench).toHaveTextContent('85 kg × 5 · RPE 8')
    expect(bench).toHaveTextContent('Rekor · 85 kg × 5')
    expect(bench).toHaveTextContent('Isınma: 40 kg × 5')
    expect(bench).toHaveTextContent('Omuz rahattı.')
    expect(within(today).getByRole('link', { name: /Seans özetini aç/ })).toHaveAttribute(
      'href',
      '/session/summary/sess-1',
    )
  })

  it('keeps older days folded to one summary with the Garmin activity and manual run as sibling lines', async () => {
    seed()
    const user = userEvent.setup()
    renderHistory()

    const toggle = within(dayRow('2026-11-12')).getByRole('button')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveTextContent('Sabah koşusu')
    expect(toggle).toHaveTextContent('5 km · 30 dk · 6:00/km')
    expect(toggle).toHaveTextContent('Koşu3 km · RPE 5')
    expect(screen.queryByText('Kolay tempoda dengeli bir koşu.')).not.toBeInTheDocument()
    // The older strength day has no matching session: a plain name.
    expect(within(dayRow('2026-11-04')).getByRole('button')).toHaveTextContent('Antrenman1 set · 400 kg')

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    // Unfolded, the activity is named once (by its block), not again in the summary.
    expect(within(dayRow('2026-11-12')).getAllByText('Sabah koşusu')).toHaveLength(1)
    const comment = screen.getByText('Kolay tempoda dengeli bir koşu.')
    const distance = within(dayRow('2026-11-12')).getByText('Mesafe')
    // The coach comment reads before the numbers.
    expect(comment.compareDocumentPosition(distance) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(dayRow('2026-11-12')).getByText('Sahil yolu.')).toBeInTheDocument()

    await user.click(toggle)
    expect(screen.queryByText('Kolay tempoda dengeli bir koşu.')).not.toBeInTheDocument()
  })

  it('shows a weigh-in-only day as one small line without a fold', () => {
    seed()
    renderHistory()
    const day = dayRow('2026-11-14')
    expect(day).toHaveTextContent('Tartı 90 kg')
    expect(within(day).queryByRole('button')).not.toBeInTheDocument()
  })

  it('deletes a manual run only after confirmation', async () => {
    seed()
    const user = userEvent.setup()
    renderHistory()

    await user.click(within(dayRow('2026-11-12')).getByRole('button'))
    await user.click(screen.getByRole('button', { name: 'Koşuyu sil' }))
    expect(useStore.getState().runLog).toHaveLength(2)
    await user.click(within(screen.getByRole('dialog', { name: 'Koşu silinsin mi?' })).getByRole('button', { name: 'Sil' }))
    expect(useStore.getState().runLog.map((r) => r.id)).toEqual(['garmin-901'])
  })

  it('deletes every entry of an exercise-day from its edit sheet after confirmation', async () => {
    seed()
    const user = userEvent.setup()
    renderHistory()

    await user.click(within(dayRow(TODAY)).getByRole('button', { name: 'Bench Press düzenle' }))
    await user.click(screen.getByRole('button', { name: 'Bu günü sil' }))
    expect(useStore.getState().strengthLog).toHaveLength(3)
    const confirm = screen.getByRole('dialog', { name: 'Bench Press silinsin mi?' })
    await user.click(within(confirm).getByRole('button', { name: 'Sil' }))

    expect(useStore.getState().strengthLog.map((e) => e.id)).toEqual(['old-bench', 'incline'])
    expect(within(dayRow(TODAY)).queryByRole('link', { name: 'Bench Press' })).not.toBeInTheDocument()
  })

  it('counts days per filter and narrows the feed', async () => {
    seed()
    const user = userEvent.setup()
    renderHistory()

    const chips = screen.getByRole('radiogroup', { name: 'Kayıt türü' })
    expect(within(chips).getByRole('radio', { name: /^Tümü\s*4$/ })).toBeChecked()
    expect(within(chips).getByRole('radio', { name: /^Kuvvet\s*2$/ })).toBeInTheDocument()
    expect(within(chips).getByRole('radio', { name: /^Koşu\s*1$/ })).toBeInTheDocument()

    await user.click(within(chips).getByRole('radio', { name: /^Koşu/ }))
    expect(screen.getByText('Sabah koşusu')).toBeInTheDocument()
    expect(document.getElementById(dayAnchorId(TODAY))).not.toBeInTheDocument()

    await user.click(within(chips).getByRole('radio', { name: /^Diğer/ }))
    expect(screen.getByText('Bu filtrede kayıt yok')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tümünü göster' }))
    expect(dayRow(TODAY)).toBeInTheDocument()
  })

  it('?date= scrolls to, unfolds and marks the day', () => {
    seed()
    const scroll = vi.mocked(Element.prototype.scrollIntoView)
    scroll.mockClear()
    renderHistory('/history?date=2026-11-04')

    const day = dayRow('2026-11-04')
    expect(day).toHaveAttribute('aria-current', 'date')
    expect(within(day).getByRole('button', { name: /Çar 4 Kas/ })).toHaveAttribute('aria-expanded', 'true')
    expect(within(day).getByRole('link', { name: 'Bench Press' })).toBeInTheDocument()
    expect(dayRow(TODAY)).not.toHaveAttribute('aria-current')
    expect(scroll.mock.contexts.at(-1)).toBe(day)
  })

  it('back-fills a past strength set onto its own day and shows it unfolded', async () => {
    seed()
    const user = userEvent.setup()
    renderHistory()

    await user.click(screen.getByRole('button', { name: 'Kayıt ekle' }))
    const dialog = screen.getByRole('dialog', { name: 'Kayıt ekle' })
    fireEvent.change(within(dialog).getByLabelText('Tarih'), { target: { value: '2026-11-10' } })
    await user.type(within(dialog).getByLabelText('Hareket'), 'Bench')
    await user.click(within(dialog).getByRole('button', { name: 'Bench Press' }))
    const set1 = within(dialog).getByRole('region', { name: 'Set 1' })
    await replaceNumber(user, within(set1).getByLabelText('Ağırlık'), '80')
    await replaceNumber(user, within(set1).getByLabelText('Tekrar'), '5')
    await user.click(within(dialog).getByRole('button', { name: 'Kaydet' }))

    expect(useStore.getState().checklist['2026-11-10']?.items.completedWorkout).toBe(true)
    const day = dayRow('2026-11-10')
    expect(day).toHaveAttribute('aria-current', 'date')
    expect(within(day).getByRole('link', { name: 'Bench Press' }).closest('li')).toHaveTextContent('80 kg × 5')
  })

  it('renders 30 days at a time and expands the window for an older ?date=', async () => {
    const checkIns: Record<string, CheckIn> = {}
    for (let i = 0; i < 40; i++) {
      const date = addDays(TODAY, -i)
      checkIns[date] = { date, weightKg: 90 - i / 10, createdAt: `${date}T06:30:00.000Z`, updatedAt: `${date}T06:30:00.000Z` }
    }
    const oldest = addDays(TODAY, -39)
    useStore.setState({ checkIns })
    const user = userEvent.setup()

    const { unmount } = renderHistory()
    expect(document.getElementById(dayAnchorId(addDays(TODAY, -29)))).toBeInTheDocument()
    expect(document.getElementById(dayAnchorId(addDays(TODAY, -30)))).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Daha fazla göster' }))
    expect(dayRow(oldest)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Daha fazla göster' })).not.toBeInTheDocument()
    unmount()

    renderHistory(`/history?date=${oldest}`)
    expect(dayRow(oldest)).toHaveAttribute('aria-current', 'date')
  })

  it('explains an empty history', () => {
    renderHistory()
    expect(screen.getByText('Henüz kayıt yok')).toBeInTheDocument()
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument()
  })
})
