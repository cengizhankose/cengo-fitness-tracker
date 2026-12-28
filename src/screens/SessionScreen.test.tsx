import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { UserEvent } from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { SessionScreen } from '@/screens/SessionScreen'
import { SessionSummaryScreen } from '@/screens/SessionSummaryScreen'
import { SessionPickerSheet } from '@/components/session/SessionPickerSheet'
import { TAP_GUARD_MS } from '@/components/session/useTapGuard'
import { addDays, toLocalISODate } from '@/lib/dates'
import { plan, sessionById, sessionExercises } from '@/lib/plan'
import { useStore } from '@/store'
import { useGarminDailyStore } from '@/store/garminDaily'
import { useRecoveryOverrideStore } from '@/store/recoveryOverride'
import { useDraftEdits } from '@/components/session/editorDraft'
import { useToast } from '@/store/toast'
import type { GarminDaily } from '@/types/garminDaily'
import type { SessionId } from '@/types/plan'
import type { StrengthLogEntry, StrengthSet } from '@/types/userData'

const DATE = '2026-11-17'
const s = () => useStore.getState()
const namesOf = (id: SessionId) => sessionExercises(sessionById(id)!).map((e) => e.name)
// push: Bench Press · Incline Dumbbell Press · Shoulder Press · [Lateral Raise, Rope Pushdown] · Machine Chest Press
const PUSH = namesOf('push')
const idx = (name: string) => PUSH.indexOf(name)

/** Single-set entries of an earlier day, without a sessionId (made-up numbers). */
const EARLIER_LOG: StrengthLogEntry[] = [
  ['Incline Dumbbell Press', 30, 7, 8],
  ['Pull Up / Lat Pulldown', 60, 10, 9],
  ['Machine Chest Press', 40, 10, 7],
  ['Machine Chest Press', 40, 12, 7],
  ['Seated Cable Row', 50, 10, 9],
  ['Lateral Raise', 10, 20, 8],
  ['Cable Curl', 25, 12, 8],
  ['Rope Pushdown', 35, 12, 7],
].map(([exerciseName, weightKg, reps, rpe], i) => ({
  id: `prod-${i}`,
  date: '2026-11-16',
  exerciseName: exerciseName as string,
  sets: [{ weightKg: weightKg as number, reps: reps as number, rpe: rpe as number }],
  createdAt: `2026-11-16T07:0${i}:00.000Z`,
}))

function startPush(): string {
  return s().startSession(DATE, 'push', PUSH)
}

function renderApp(path = '/session', home = <p>Bugün ekranı</p>) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={home} />
        <Route path="/session" element={<SessionScreen />} />
        <Route path="/session/summary/:id" element={<SessionSummaryScreen />} />
        <Route path="/exercises/:name" element={<p>Hareket detayı</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

const sessionSets = (id: string, name: string) =>
  s().strengthLog.find((e) => e.sessionId === id && e.exerciseName === name)?.sets ?? []
const lastToast = () => useToast.getState().toasts.at(-1)?.text
const exerciseHeading = () => screen.getByRole('heading', { level: 2 })
const timer = () => screen.queryByRole('timer', { name: 'Kalan dinlenme' })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

/**
 * A user on a fake clock that moves with real time (faking setImmediate stalls fake-indexeddb).
 * `tap` waits out the footer's quiet window first, like a person moving to the next station.
 */
function setup() {
  vi.useFakeTimers({
    shouldAdvanceTime: true,
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  })
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  const tap = async (name: string | RegExp) => {
    await advance(TAP_GUARD_MS)
    await user.click(button(name))
  }
  return { user, tap, save: () => tap('Seti kaydet') }
}

async function openList(user: UserEvent) {
  await user.click(button('Liste'))
  return screen.getByRole('dialog', { name: 'Liste' })
}

/** The correction sheet, titled "<exercise> · Set <n>" (its spaces may be non-breaking). */
const editSheet = (title: string) =>
  screen.getByRole('dialog', { name: (name) => name.replace(/\s/g, ' ') === title })

afterEach(() => {
  useRecoveryOverrideStore.getState().clear()
  useDraftEdits.setState({ sessionId: undefined, byExercise: {} })
})

describe('SessionScreen without a running session', () => {
  it('shows the session picker inline and starts the chosen plan session', async () => {
    const user = userEvent.setup()
    renderApp()

    expect(screen.getByRole('heading', { level: 1, name: 'Antrenman' })).toBeInTheDocument()
    for (const session of plan.sessions) {
      // Titles are plain text ("Omuz + kol"), not regex source.
      const startsWithTitle = (name: string) => name.startsWith(session.title) && name.includes('hareket')
      expect(screen.getByRole('button', { name: startsWithTitle })).toBeInTheDocument()
    }
    await user.click(screen.getByRole('button', { name: /^Push.*hareket/ }))

    const active = s().activeSession
    expect(active).toMatchObject({ planSessionId: 'push', exerciseNames: PUSH, date: toLocalISODate() })
    expect(screen.getByRole('heading', { level: 1, name: 'Push' })).toBeInTheDocument()
  })
})

describe('starting while a session runs', () => {
  it('resumes the running session instead of starting a second one', async () => {
    const user = userEvent.setup()
    const id = s().startSession(DATE, 'pull', namesOf('pull'))
    renderApp('/', <SessionPickerSheet open onClose={() => {}} suggested="push" />)

    await user.click(screen.getByRole('button', { name: /^Push.*hareket/ }))

    expect(s().activeSession).toMatchObject({ id, planSessionId: 'pull' })
    expect(screen.getByRole('heading', { level: 1, name: 'Pull' })).toBeInTheDocument()
  })
})

describe('one editor for the current exercise', () => {
  it('shows name, position, target and why, and saves weight, reps and RPE', async () => {
    const { user, save } = setup()
    const id = startPush()
    renderApp()

    expect(screen.getByText('0/6 hareket')).toBeInTheDocument()
    expect(exerciseHeading()).toHaveTextContent('Bench Press')
    expect(screen.getByText('Set 1/1')).toBeInTheDocument()
    expect(screen.getByText('Hedef 1 × 5 · 80 kg')).toBeInTheDocument()
    expect(screen.getByText('Şimdiki yükün')).toBeInTheDocument()
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('80')
    expect(screen.getByLabelText('Tekrar')).toHaveValue('5')
    // The footer holds only the save: no finish button competes with it.
    expect(screen.queryByRole('button', { name: 'Seansı bitir' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'RPE 9, zor' }))
    await save()

    const entry = s().strengthLog.find((e) => e.sessionId === id)
    expect(entry).toMatchObject({ date: DATE, exerciseName: 'Bench Press' })
    expect(entry?.sets).toEqual([expect.objectContaining({ weightKg: 80, reps: 5, rpe: 9, kind: 'working' })])
    // Announced politely, no toast on this screen.
    expect(screen.getByText(/^Kaydedildi · Bench Press · 1\. set · 80 kg × 5 · RPE 9/)).toHaveAttribute(
      'aria-live',
      'polite',
    )
    expect(useToast.getState().toasts).toHaveLength(0)
    // 1 × 5 is done: rest, and the editor already shows what comes next.
    expect(timer()).toHaveTextContent('2:00')
    expect(exerciseHeading()).toHaveTextContent('Incline Dumbbell Press')
    expect(screen.getByText('Incline Dumbbell Press · Set 1/1')).toBeInTheDocument()
    expect(screen.getByText('1/6 hareket')).toBeInTheDocument()
  })

  it('prefills from last time, shows it, and suggests a step up when it was easy', () => {
    useStore.setState({ strengthLog: EARLIER_LOG })
    startPush()
    s().setSessionIndex(idx('Machine Chest Press'))
    renderApp()

    // Last top set 40 × 12 at RPE 7 reached the 12-rep target → +2.5 kg.
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('42,5')
    expect(screen.getByLabelText('Tekrar')).toHaveValue('12')
    expect(screen.getByText('Geçen sefer kolaydı, +2,5 kg dene')).toBeInTheDocument()
    expect(screen.getByText('Pzt 16 Kas · 40 kg × 12 · RPE 7')).toBeInTheDocument()
  })

  it('logs a warmup with its one-minute rest, never moving on', async () => {
    const { user, save } = setup()
    const id = startPush()
    renderApp()

    await user.click(screen.getByRole('checkbox', { name: /Isınma seti/ }))
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('47,5')
    await save()

    expect(sessionSets(id, 'Bench Press')).toEqual([
      expect.objectContaining({ weightKg: 47.5, reps: 5, kind: 'warmup' }),
    ])
    expect(timer()).toHaveTextContent('1:00')
    expect(exerciseHeading()).toHaveTextContent('Bench Press')
    expect(screen.getByText('Set 1/1')).toBeInTheDocument()
    expect(screen.getByText('0/6 hareket')).toBeInTheDocument()
    // The next set is a working set again, prefilled with the working load.
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('80')
    expect(screen.getByRole('checkbox', { name: /Isınma seti/ })).not.toBeChecked()
  })

  it('keeps each exercise its own draft when switching through Liste', async () => {
    const { user } = setup()
    startPush()
    renderApp()

    await user.click(button('Ağırlık artır'))
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('82,5')
    await user.click(within(await openList(user)).getByRole('button', { name: /^Incline Dumbbell Press/ }))
    expect(exerciseHeading()).toHaveTextContent('Incline Dumbbell Press')
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('30')
    await user.click(within(await openList(user)).getByRole('button', { name: /^Bench Press/ }))
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('82,5')
  })
})

describe('superset flow', () => {
  it('goes straight to the next member, rests after the round, and names what is next', async () => {
    const { user, tap, save } = setup()
    const id = startPush()
    s().setSessionIndex(idx('Lateral Raise'))
    renderApp()

    expect(screen.getByText('Tur 1/2 · Hareket 1/2')).toBeInTheDocument()
    await save()
    // No rest between members; the saved set stays correctable.
    expect(timer()).not.toBeInTheDocument()
    expect(exerciseHeading()).toHaveTextContent('Rope Pushdown')
    expect(screen.getByText('Tur 1/2 · Hareket 2/2')).toBeInTheDocument()
    expect(button('Düzelt')).toBeInTheDocument()

    await save()
    expect(timer()).toHaveTextContent('2:00')
    expect(screen.getByText('Lateral Raise · Tur 2/2 · Hareket 1/2')).toBeInTheDocument()
    expect(exerciseHeading()).toHaveTextContent('Lateral Raise')

    await tap('Atla')
    await save()
    expect(exerciseHeading()).toHaveTextContent('Rope Pushdown')
    await save()
    expect(timer()).toBeInTheDocument()
    expect(exerciseHeading()).toHaveTextContent('Machine Chest Press')
    expect(within(await openList(user)).getByText('Superset · 2/2 tur')).toBeInTheDocument()

    expect(sessionSets(id, 'Lateral Raise')).toEqual([
      expect.objectContaining({ weightKg: 10, reps: 15 }),
      expect.objectContaining({ weightKg: 10, reps: 15 }),
    ])
    expect(sessionSets(id, 'Rope Pushdown')).toHaveLength(2)
  })

  it('a quick second tap never saves twice or onto the next member', async () => {
    const { user } = setup()
    const id = startPush()
    s().setSessionIndex(idx('Lateral Raise'))
    renderApp()

    await user.click(button('Seti kaydet'))
    await user.click(button('Seti kaydet'))

    expect(sessionSets(id, 'Lateral Raise')).toHaveLength(1)
    expect(sessionSets(id, 'Rope Pushdown')).toHaveLength(0)
    await advance(TAP_GUARD_MS)
    await user.click(button('Seti kaydet'))
    expect(sessionSets(id, 'Rope Pushdown')).toHaveLength(1)
  })

  it('a quick tap on Atla never lands on "Seti kaydet"', async () => {
    const { user, save } = setup()
    const id = startPush()
    renderApp()

    await save()
    await advance(TAP_GUARD_MS)
    await user.click(button('Atla'))
    await user.click(button('Seti kaydet'))
    expect(sessionSets(id, 'Incline Dumbbell Press')).toHaveLength(0)
  })

  it('a split superset rests normally, one exercise at a time, and rejoins from Liste', async () => {
    const { user, tap, save } = setup()
    const id = startPush()
    s().setSessionIndex(idx('Lateral Raise'))
    renderApp()

    await user.click(within(await openList(user)).getByRole('button', { name: "Superset'i ayır" }))
    await user.click(screen.getByRole('button', { name: 'Kapat' }))
    expect(screen.getByText('Set 1/2')).toBeInTheDocument()
    await save()
    expect(timer()).toBeInTheDocument()
    expect(exerciseHeading()).toHaveTextContent('Lateral Raise')
    await tap('Atla')
    await save()
    expect(exerciseHeading()).toHaveTextContent('Rope Pushdown')

    const entries = s().strengthLog.filter((e) => e.sessionId === id)
    expect(entries.map((e) => [e.exerciseName, e.splitFromSuperset])).toEqual([['Lateral Raise', true]])

    const list = await openList(user)
    await user.click(within(list).getByRole('button', { name: "Lateral Raise: superset'e geri al" }))
    expect(within(list).getAllByText(/^Superset · /)).toHaveLength(1)
  })
})

describe('correcting a saved set', () => {
  it('Düzelt opens the saved set by name while the timer runs; expiry keeps sheet and next draft', async () => {
    const { user, tap, save } = setup()
    const id = startPush()
    s().setSessionIndex(idx('Lateral Raise'))
    renderApp()

    await save()
    await save()
    // Resting; the editor already stands on Lateral Raise, round 2. Change its draft.
    const before = screen.getByLabelText('Ağırlık')
    await user.click(button('Ağırlık artır'))
    const draft = (before as HTMLInputElement).value
    expect(draft).not.toBe('10')

    await tap('Düzelt')
    const sheet = editSheet('Rope Pushdown · Set 1')
    await advance(121_000)
    // Time is up: the footer is back to "Seti kaydet", the sheet and the draft stay.
    expect(timer()).not.toBeInTheDocument()
    expect(sheet).toBeInTheDocument()
    expect(screen.getAllByLabelText('Ağırlık')[0]).toHaveValue(draft)

    await user.click(within(sheet).getByRole('button', { name: 'Tekrar azalt' }))
    await user.click(within(sheet).getByRole('button', { name: 'Kaydet' }))
    expect(sessionSets(id, 'Rope Pushdown')).toEqual([expect.objectContaining({ reps: 14 })])
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Ağırlık')).toHaveValue(draft)
    // Nothing was saved on its own.
    expect(sessionSets(id, 'Lateral Raise')).toHaveLength(1)
  })

  it('deleting a set or making it a warmup makes its exercise current again', async () => {
    const { user, tap, save } = setup()
    const id = startPush()
    renderApp()

    await save()
    expect(exerciseHeading()).toHaveTextContent('Incline Dumbbell Press')
    await tap('Düzelt')
    const sheet = editSheet('Bench Press · Set 1')
    await user.click(within(sheet).getByRole('checkbox', { name: /Isınma seti/ }))
    await user.click(within(sheet).getByRole('button', { name: 'Kaydet' }))
    expect(sessionSets(id, 'Bench Press')).toEqual([expect.objectContaining({ kind: 'warmup' })])
    expect(exerciseHeading()).toHaveTextContent('Bench Press')

    const list = screen.getByRole('list', { name: 'Bu seansın setleri' })
    await user.click(within(list).getByRole('button', { name: /80 kg × 5/ }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sil' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Set silinsin mi?' })).getByRole('button', { name: 'Sil' }))
    expect(s().strengthLog.filter((e) => e.sessionId === id)).toHaveLength(0)
    expect(exerciseHeading()).toHaveTextContent('Bench Press')
    // The saved line of the deleted set is gone with it.
    expect(screen.queryByRole('button', { name: 'Düzelt' })).not.toBeInTheDocument()
  })
})

describe('rest timer', () => {
  it('counts down, moves by 15 s and skips without saving anything', async () => {
    const { user, tap, save } = setup()
    const id = startPush()
    renderApp()
    expect(timer()).not.toBeInTheDocument()

    await save()
    expect(timer()).toHaveTextContent('2:00')
    expect(within(screen.getByRole('region', { name: 'Dinlenme' })).getByText('80 kg × 5')).toBeInTheDocument()

    await advance(30_000)
    expect(timer()).toHaveTextContent('1:30')
    await user.click(button('15 saniye uzat'))
    expect(timer()).toHaveTextContent('1:45')
    await user.click(button('15 saniye kısalt'))
    await user.click(button('15 saniye kısalt'))
    expect(timer()).toHaveTextContent('1:15')

    await tap('Atla')
    expect(timer()).not.toBeInTheDocument()
    expect(s().activeSession?.rest).toBeUndefined()
    expect(button('Seti kaydet')).toBeInTheDocument()
    expect(s().strengthLog.filter((e) => e.sessionId === id).flatMap((e) => e.sets)).toHaveLength(1)
  })

  it('hands the footer back to "Seti kaydet" when time is up', async () => {
    const { save } = setup()
    startPush()
    renderApp()

    await save()
    await advance(120_000)
    expect(timer()).not.toBeInTheDocument()
    expect(button('Seti kaydet')).toBeInTheDocument()
    expect(screen.getByText(/^Dinlenme bitti\. Sırada: Incline Dumbbell Press/)).toBeInTheDocument()
  })

  it('survives a reload with the saved set still correctable', async () => {
    const { tap, save } = setup()
    startPush()
    const { unmount } = renderApp()

    await save()
    await advance(90_000)
    expect(timer()).toHaveTextContent('0:30')
    expect(s().activeSession?.rest?.setRef).toMatchObject({ exerciseName: 'Bench Press' })

    unmount()
    renderApp()
    expect(timer()).toHaveTextContent('0:30')
    await tap('Düzelt')
    expect(editSheet('Bench Press · Set 1')).toBeInTheDocument()
  })
})

describe('plan complete', () => {
  function logAllBut(id: string, except: string) {
    for (const ex of sessionExercises(sessionById('push')!)) {
      if (ex.name === except) continue
      s().upsertSessionSets({
        sessionId: id,
        date: DATE,
        exerciseName: ex.name,
        sets: Array.from({ length: ex.sets }, () => ({ weightKg: 20, reps: 10, kind: 'working' as const })),
      })
    }
  }

  it('offers "Seansı bitir" at once after the last set, and "Bir set daha" brings save back', async () => {
    const { tap, save } = setup()
    const id = startPush()
    logAllBut(id, 'Machine Chest Press')
    s().setSessionIndex(idx('Machine Chest Press'))
    renderApp()

    expect(screen.getByText('5/6 hareket')).toBeInTheDocument()
    await save()
    expect(screen.getByText('6/6 hareket')).toBeInTheDocument()
    expect(timer()).not.toBeInTheDocument()
    expect(button('Seansı bitir')).toHaveClass('bg-volt')
    expect(button('Bir set daha')).not.toHaveClass('bg-volt')
    expect(screen.queryByRole('button', { name: 'Seti kaydet' })).not.toBeInTheDocument()
    expect(button('Düzelt')).toBeInTheDocument()

    await tap('Bir set daha')
    expect(screen.getByText('Ek set · 2. set')).toBeInTheDocument()
    await save()
    expect(sessionSets(id, 'Machine Chest Press')).toHaveLength(2)
    expect(timer()).toBeInTheDocument()
    expect(screen.getByText('Seansı bitir', { selector: 'span.block' })).toBeInTheDocument()
    await tap('Atla')
    expect(button('Bir set daha')).toBeInTheDocument()

    await tap('Seansı bitir')
    expect(s().activeSession).toBeUndefined()
    expect(s().checklist[DATE]?.items.completedWorkout).toBe(true)
    expect(screen.getByRole('heading', { level: 1, name: 'Push' })).toBeInTheDocument()
    expect(screen.getByText('Antrenman kaydedildi')).toBeInTheDocument()
  })
})

describe('leaving and finishing', () => {
  it('finishing early from Liste asks first and says what is left', async () => {
    const { user, save } = setup()
    const id = startPush()
    renderApp()

    await save()
    await user.click(within(await openList(user)).getByRole('button', { name: 'Seansı bitir' }))
    const dialog = screen.getByRole('dialog', { name: 'Seansı bitir?' })
    expect(dialog).toHaveTextContent('Planda 7 set kaldı.')
    await user.click(within(dialog).getByRole('button', { name: 'Seansı bitir' }))

    expect(s().activeSession).toBeUndefined()
    expect(s().finishedSessions?.[id]).toMatchObject({ planSessionId: 'push', date: DATE })
    expect(screen.getByText('Antrenman özeti · Sal 17 Kas')).toBeInTheDocument()
  })

  it('a warmup-only session is not counted but still gets its summary', async () => {
    const { user, tap, save } = setup()
    startPush()
    renderApp()

    await user.click(screen.getByRole('checkbox', { name: /Isınma seti/ }))
    await save()
    await tap('Seanstan çık')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Seansı bitir' }))

    expect(s().checklist[DATE]?.items.completedWorkout).not.toBe(true)
    expect(screen.getByText(/çalışma seti olmadığı için antrenman sayılmadı/)).toBeInTheDocument()
  })

  it('closes a session without any set back to Bugün', async () => {
    const user = userEvent.setup()
    startPush()
    renderApp()

    await user.click(button('Seanstan çık'))
    const dialog = screen.getByRole('dialog', { name: 'Seansı bitir?' })
    expect(dialog).toHaveTextContent('Henüz set yok. Bitirince seans kapanır, antrenman sayılmaz.')
    await user.click(within(dialog).getByRole('button', { name: 'Seansı bitir' }))

    expect(s().activeSession).toBeUndefined()
    expect(s().finishedSessions).toBeUndefined()
    expect(lastToast()).toBe('Set yok, seans kapatıldı. Antrenman sayılmadı.')
    expect(screen.getByText('Bugün ekranı')).toBeInTheDocument()
  })

  it('"Ara ver" goes to Bugün with the session still running and nothing lost', async () => {
    const { user, tap, save } = setup()
    const id = startPush()
    renderApp()

    await save()
    await tap('Seanstan çık')
    const dialog = screen.getByRole('dialog', { name: 'Seansı bitir?' })
    expect(dialog).toHaveTextContent('Planda 7 set kaldı. Kaydettiğin setler antrenman sayılır.')
    expect(within(dialog).queryByRole('button', { name: /Bitirmeden/ })).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Ara ver, seans sürsün' }))

    expect(screen.getByText('Bugün ekranı')).toBeInTheDocument()
    expect(s().activeSession?.id).toBe(id)
    expect(sessionSets(id, 'Bench Press')).toHaveLength(1)
  })

  it('warmups only: the exit dialog says they stay and do not count', async () => {
    const { user, tap, save } = setup()
    startPush()
    renderApp()

    await user.click(screen.getByRole('checkbox', { name: /Isınma seti/ }))
    await save()
    await tap('Seanstan çık')
    expect(screen.getByRole('dialog', { name: 'Seansı bitir?' })).toHaveTextContent(
      'Isınma setleri kalır. Antrenman sayılmaz.',
    )
  })
})

describe('free session', () => {
  it('starts with "Hareket ekle", invents no target, and finishes from the header', async () => {
    const { user, tap, save } = setup()
    const id = s().startSession(DATE, 'free', [])
    renderApp()

    expect(screen.getByRole('heading', { level: 1, name: 'Serbest antrenman' })).toBeInTheDocument()
    expect(button('Bitir')).toBeInTheDocument()
    await user.click(button('Hareket ekle'))
    const sheet = screen.getByRole('dialog', { name: 'Hareket ekle' })
    await user.type(within(sheet).getByLabelText('Hareket ara'), 'Cable Fly')
    await user.click(within(sheet).getByRole('button', { name: /Cable Fly” ekle/ }))

    expect(exerciseHeading()).toHaveTextContent('Cable Fly')
    expect(screen.getByText('Set 1')).toBeInTheDocument()
    expect(screen.queryByText(/^Hedef/)).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Ağırlık'), '20')
    await user.type(screen.getByLabelText('Tekrar'), '12')
    await save()
    expect(sessionSets(id, 'Cable Fly')).toEqual([expect.objectContaining({ weightKg: 20, reps: 12 })])
    expect(screen.getByText('Cable Fly · Set 2')).toBeInTheDocument()

    await tap('Bitir')
    const dialog = screen.getByRole('dialog', { name: 'Seansı bitir?' })
    await user.click(within(dialog).getByRole('button', { name: 'Seansı bitir' }))
    expect(screen.getByRole('heading', { level: 1, name: 'Serbest antrenman' })).toBeInTheDocument()
    expect(screen.getByText('Antrenman kaydedildi')).toBeInTheDocument()
  })

  it('adds a catalog exercise from Liste and opens it', async () => {
    const user = userEvent.setup()
    startPush()
    renderApp()

    await user.click(within(await openList(user)).getByRole('button', { name: 'Hareket ekle' }))
    const sheet = screen.getByRole('dialog', { name: 'Hareket ekle' })
    await user.type(within(sheet).getByLabelText('Hareket ara'), 'squat')
    await user.click(within(sheet).getByRole('button', { name: /^Squat/ }))

    expect(s().activeSession?.exerciseNames).toEqual([...PUSH, 'Squat'])
    expect(s().activeSession?.currentIndex).toBe(PUSH.length)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(exerciseHeading()).toHaveTextContent('Squat')
  })
})

describe('Liste', () => {
  it('shows every exercise as done, current or left with its logged sets, and the rules folded', async () => {
    const user = userEvent.setup()
    const id = startPush()
    s().upsertSessionSets({
      sessionId: id,
      date: DATE,
      exerciseName: 'Bench Press',
      sets: [{ weightKg: 82.5, reps: 5, rpe: 8, kind: 'working' }],
    })
    s().setSessionIndex(idx('Shoulder Press'))
    renderApp()

    const list = await openList(user)
    expect(within(list).getByRole('button', { name: /^Bench Press.*1\/1 set · 82,5 kg × 5 · RPE 8.*tamam$/ })).toBeInTheDocument()
    expect(within(list).getByRole('button', { name: /^Shoulder Press.*şimdi$/ })).toHaveAttribute('aria-current', 'step')
    expect(within(list).getByRole('button', { name: /^Machine Chest Press.*0\/1 set.*kaldı$/ })).toBeInTheDocument()

    const rules = within(list).getByRole('button', { name: 'Seans kuralları' })
    expect(rules).toHaveAttribute('aria-expanded', 'false')
    await user.click(rules)
    expect(rules).toHaveAttribute('aria-expanded', 'true')
    expect(within(list).getByText(plan.sessionRules[0]!)).toBeVisible()
  })
})

describe('records', () => {
  it('shows a record inline with its type and follows an edit', async () => {
    const { user, tap, save } = setup()
    useStore.setState({ strengthLog: EARLIER_LOG })
    startPush()
    s().setSessionIndex(idx('Machine Chest Press'))
    renderApp()

    // Prefilled 42,5 × 12 after 40 × 12 last time: heavier and a better e1RM.
    await save()
    expect(within(screen.getByRole('region', { name: 'Dinlenme' })).getByText('Rekor · Ağırlık, e1RM')).toBeInTheDocument()
    expect(screen.getByText(/· Rekor · Ağırlık, e1RM\. Sırada: /)).toHaveAttribute('aria-live', 'polite')

    await tap('Düzelt')
    const editor = editSheet('Machine Chest Press · Set 1')
    await user.click(within(editor).getByRole('button', { name: 'Ağırlık azalt' }))
    await user.click(within(editor).getByRole('button', { name: 'Kaydet' }))
    // 40 × 12 only equals last time: no record.
    expect(within(screen.getByRole('region', { name: 'Dinlenme' })).getByText('40 kg × 12')).toBeInTheDocument()
    expect(screen.queryByText('Rekor · Ağırlık, e1RM')).not.toBeInTheDocument()
  })
})

describe('summary', () => {
  const set = (weightKg: number, reps: number) => ({ weightKg, reps, kind: 'working' as const })
  function seed(newSets: StrengthSet[]) {
    useStore.setState({
      strengthLog: [
        { id: 'o1', date: '2026-11-10', exerciseName: 'Bench Press', sets: [set(80, 5)], sessionId: 'old', createdAt: '2026-11-10T06:10:00.000Z' },
        { id: 'n1', date: '2026-11-17', exerciseName: 'Bench Press', sets: newSets, sessionId: 'new', createdAt: '2026-11-17T06:10:00.000Z' },
      ],
      finishedSessions: {
        old: { id: 'old', date: '2026-11-10', planSessionId: 'push', startedAt: '2026-11-10T06:00:00.000Z', finishedAt: '2026-11-10T06:40:00.000Z' },
        new: { id: 'new', date: '2026-11-17', planSessionId: 'push', startedAt: '2026-11-17T06:00:00.000Z', finishedAt: '2026-11-17T06:52:00.000Z' },
      },
    })
  }

  it('is derived from the log: saved state, duration, sets, volume, change, records', () => {
    seed([set(82.5, 5), set(82.5, 5)])
    renderApp('/session/summary/new')

    expect(screen.getByRole('heading', { level: 1, name: 'Push' })).toBeInTheDocument()
    expect(screen.getByText('Antrenman özeti · Sal 17 Kas')).toBeInTheDocument()
    expect(screen.getByText('Antrenman kaydedildi')).toBeInTheDocument()
    expect(screen.getByText('Süre').parentElement).toHaveTextContent('52dk')
    expect(screen.getByText('Çalışma seti').parentElement).toHaveTextContent('2')
    expect(screen.getByText('Hacim').parentElement).toHaveTextContent('825kg')
    expect(screen.getByText('Geçen seferden 425 kg fazla hacim · Sal 10 Kas')).toBeInTheDocument()
    const records = screen.getByRole('heading', { name: 'Rekorlar' }).closest('section')!
    expect(records).toHaveTextContent('Bench Press')
    expect(records).toHaveTextContent('82,5 kg')
    expect(screen.getByRole('link', { name: "Bugün'e dön" })).toHaveAttribute('href', '/')
  })

  it('says less volume plainly, without a warning colour', () => {
    seed([set(60, 5)])
    renderApp('/session/summary/new')

    const line = screen.getByText('Geçen seferden 100 kg az hacim · Sal 10 Kas')
    expect(line).toHaveClass('text-text-muted')
    expect(line.className).not.toMatch(/danger|warning/)
  })

  it('an unknown session id goes back to Bugün', () => {
    renderApp('/session/summary/nope')
    expect(screen.getByText('Bugün ekranı')).toBeInTheDocument()
  })
})

describe('recovery-adjusted session', () => {
  const LIGHT = { level: 'light' as const, reasons: ['HRV 48 ms, normalin 63', 'Dinlenik nabız 58, normalin 51'] }

  /** 20 calm days before today, then this morning's row. */
  function seedGarmin(todayRow: Partial<GarminDaily>, date = toLocalISODate()) {
    const days: Record<string, GarminDaily> = {}
    for (let i = 1; i <= 20; i++) {
      const d = addDays(toLocalISODate(), -i)
      days[d] = { date: d, hrvNightAvg: 60 + (i % 7), restingHr: 50 + (i % 3), updatedAt: `${d}T08:00:00.000Z` }
    }
    days[date] = { date, updatedAt: `${date}T08:00:00.000Z`, ...days[date], ...todayRow }
    useGarminDailyStore.setState({ days })
  }

  afterEach(() => useGarminDailyStore.setState({ days: {} }))

  it("starting today fixes this morning's readiness on the session", async () => {
    const user = userEvent.setup()
    seedGarmin({ hrvNightAvg: 48, restingHr: 58 })
    renderApp()
    await user.click(screen.getByRole('button', { name: /^Push.*hareket/ }))

    expect(s().activeSession?.recovery?.level).toBe('light')
    expect(s().activeSession?.recovery?.reasons).toHaveLength(2)
  })

  it('a stale Garmin row starts a normal session', async () => {
    const user = userEvent.setup()
    seedGarmin({ hrvNightAvg: 30, restingHr: 70 }, addDays(toLocalISODate(), -1))
    renderApp()
    await user.click(screen.getByRole('button', { name: /^Push.*hareket/ }))

    expect(s().activeSession).not.toHaveProperty('recovery')
  })

  it('light: one line with its reasons folded, lower load; one tap back to normal keeps logged sets', async () => {
    const { user, tap, save } = setup()
    const id = s().startSession(DATE, 'push', PUSH, LIGHT)
    renderApp()

    const why = button(/^%10 hafif/)
    expect(why).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('HRV 48 ms, normalin 63')).not.toBeVisible()
    await user.click(why)
    expect(screen.getByText('HRV 48 ms, normalin 63')).toBeVisible()
    // Plan start load 80 kg × 0.9 = 72 → rounded down to 70; the reason sits under the target.
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('70')
    expect(screen.getByText('Toparlanma düşük, bugün %10 hafif')).toBeInTheDocument()

    await save()
    expect(s().strengthLog.find((e) => e.sessionId === id)?.lightened).toBe(true)

    await tap('Normal plana dön')
    expect(s().activeSession).not.toHaveProperty('recovery')
    expect(useRecoveryOverrideStore.getState().date).toBe(DATE)
    expect(screen.queryByRole('button', { name: /^%10 hafif/ })).not.toBeInTheDocument()
    expect(sessionSets(id, 'Bench Press')).toEqual([expect.objectContaining({ weightKg: 70, reps: 5 })])
    // The next exercise targets its normal load again.
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('30')
  })
})

describe('a tap that closes a sheet never reaches the footer under it', () => {
  /** Kaydet in the correction sheet, then at once a second tap where the footer now shows. */
  async function saveCorrectionThenTap(user: UserEvent, footerButton: string) {
    const sheet = screen.getByRole('dialog')
    await user.click(within(sheet).getByRole('button', { name: 'Tekrar azalt' }))
    await user.click(within(sheet).getByRole('button', { name: 'Kaydet' }))
    await user.click(button(footerButton))
  }

  it('next save: Düzelt → Kaydet, second tap on "Seti kaydet" saves nothing', async () => {
    const { user, tap, save } = setup()
    const id = startPush()
    s().setSessionIndex(idx('Lateral Raise'))
    renderApp()

    await save()
    await tap('Düzelt')
    await saveCorrectionThenTap(user, 'Seti kaydet')
    expect(sessionSets(id, 'Lateral Raise')).toEqual([expect.objectContaining({ reps: 14 })])
    expect(sessionSets(id, 'Rope Pushdown')).toHaveLength(0)

    // Same for a sheet closed with its own close button.
    await advance(TAP_GUARD_MS)
    await user.click(button('Liste'))
    await user.click(within(screen.getByRole('dialog', { name: 'Liste' })).getByRole('button', { name: 'Kapat' }))
    await user.click(button('Seti kaydet'))
    expect(sessionSets(id, 'Rope Pushdown')).toHaveLength(0)
  })

  it('Atla: Düzelt → Kaydet during rest, second tap on "Atla" keeps the rest', async () => {
    const { user, tap, save } = setup()
    startPush()
    renderApp()

    await save()
    await tap('Düzelt')
    await saveCorrectionThenTap(user, 'Atla')
    expect(timer()).toBeInTheDocument()
    expect(s().activeSession?.rest).toBeDefined()
  })

  it('finish: Düzelt → Kaydet on the complete footer, second tap on "Seansı bitir" does not finish', async () => {
    const { user, tap, save } = setup()
    const id = startPush()
    for (const ex of sessionExercises(sessionById('push')!)) {
      if (ex.name === 'Machine Chest Press') continue
      s().upsertSessionSets({
        sessionId: id,
        date: DATE,
        exerciseName: ex.name,
        sets: Array.from({ length: ex.sets }, () => ({ weightKg: 20, reps: 10, kind: 'working' as const })),
      })
    }
    s().setSessionIndex(idx('Machine Chest Press'))
    renderApp()

    await save()
    await tap('Düzelt')
    await saveCorrectionThenTap(user, 'Seansı bitir')
    expect(s().activeSession?.id).toBe(id)
  })
})

describe('new sets stay on the session day', () => {
  it('appends to an entry on the session date, never to one moved to another day', async () => {
    const { save } = setup()
    const id = startPush()
    useStore.setState({
      strengthLog: [
        {
          id: 'moved',
          date: '2026-11-16',
          exerciseName: 'Bench Press',
          sessionId: id,
          sets: [{ id: 'old', weightKg: 80, reps: 5, kind: 'warmup' }],
          createdAt: '2026-11-17T06:00:00.000Z',
        },
      ],
    })
    renderApp()

    await save()
    const entries = s().strengthLog.filter((e) => e.sessionId === id && e.exerciseName === 'Bench Press')
    expect(entries.find((e) => e.id === 'moved')?.sets).toHaveLength(1)
    expect(entries.find((e) => e.date === DATE)?.sets).toEqual([expect.objectContaining({ kind: 'working' })])
  })
})

describe('drafts', () => {
  it('survive a trip to "Geçmişi gör" and back', async () => {
    const { user } = setup()
    startPush()
    const { unmount } = renderApp()

    await user.click(button('Ağırlık artır'))
    await user.click(screen.getByRole('radio', { name: 'RPE 8, orta' }))
    await user.click(screen.getByRole('link', { name: 'Geçmişi gör' }))
    expect(screen.getByText('Hareket detayı')).toBeInTheDocument()

    unmount()
    renderApp()
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('82,5')
    expect(screen.getByRole('radio', { name: 'RPE 8, orta' })).toBeChecked()
  })

  it('"Normal plana dön" keeps warmup, reps and RPE, and moves only an untouched weight', async () => {
    const { user, tap } = setup()
    s().startSession(DATE, 'push', PUSH, { level: 'light', reasons: ['HRV 48 ms, normalin 63'] })
    renderApp()

    await user.click(screen.getByRole('checkbox', { name: /Isınma seti/ }))
    await user.click(button('Tekrar azalt'))
    await user.click(screen.getByRole('radio', { name: 'RPE 8, orta' }))
    // Warmup of the light 70 kg.
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('42,5')

    await tap('Normal plana dön')
    expect(screen.getByRole('checkbox', { name: /Isınma seti/ })).toBeChecked()
    expect(screen.getByLabelText('Tekrar')).toHaveValue('4')
    expect(screen.getByRole('radio', { name: 'RPE 8, orta' })).toBeChecked()
    // Warmup of the normal 80 kg.
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('47,5')
  })

  it('a weight he set himself stays when the plan goes back to normal', async () => {
    const { user, tap } = setup()
    s().startSession(DATE, 'push', PUSH, { level: 'light', reasons: ['HRV 48 ms, normalin 63'] })
    renderApp()

    await user.click(button('Ağırlık artır'))
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('72,5')
    await tap('Normal plana dön')
    expect(screen.getByLabelText('Ağırlık')).toHaveValue('72,5')
  })
})

describe('correcting the last save redoes what followed it', () => {
  it('a warmup made working moves on to the next member without a rest', async () => {
    const { user, tap, save } = setup()
    startPush()
    s().setSessionIndex(idx('Lateral Raise'))
    renderApp()

    await user.click(screen.getByRole('checkbox', { name: /Isınma seti/ }))
    await save()
    expect(timer()).toHaveTextContent('1:00')
    expect(exerciseHeading()).toHaveTextContent('Lateral Raise')

    await tap('Düzelt')
    const sheet = screen.getByRole('dialog')
    await user.click(within(sheet).getByRole('checkbox', { name: /Isınma seti/ }))
    await user.click(within(sheet).getByRole('button', { name: 'Kaydet' }))

    expect(timer()).not.toBeInTheDocument()
    expect(exerciseHeading()).toHaveTextContent('Rope Pushdown')
    expect(button('Düzelt')).toBeInTheDocument()
  })

  it('a working set made warmup rests from its original save time and stays', async () => {
    const { user, tap, save } = setup()
    startPush()
    renderApp()

    await save()
    await advance(20_000)
    await tap('Düzelt')
    const sheet = screen.getByRole('dialog')
    await user.click(within(sheet).getByRole('checkbox', { name: /Isınma seti/ }))
    await user.click(within(sheet).getByRole('button', { name: 'Kaydet' }))

    expect(exerciseHeading()).toHaveTextContent('Bench Press')
    // One minute from the save; 20 s and the quiet window are already gone.
    expect(timer()).toHaveTextContent(/^0:(39|40)$/)
  })

  it('deleting the set that started the rest ends the rest and its line', async () => {
    const { user, tap, save } = setup()
    const id = startPush()
    renderApp()

    await save()
    await tap('Düzelt')
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sil' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Set silinsin mi?' })).getByRole('button', { name: 'Sil' }))

    expect(sessionSets(id, 'Bench Press')).toHaveLength(0)
    expect(timer()).not.toBeInTheDocument()
    expect(s().activeSession?.rest).toBeUndefined()
    expect(screen.queryByRole('button', { name: 'Düzelt' })).not.toBeInTheDocument()
    expect(exerciseHeading()).toHaveTextContent('Bench Press')
  })
})

describe('focus and announcements', () => {
  it('names the next lift and position, and moves focus to the rest when the footer changes', async () => {
    const { user, save } = setup()
    startPush()
    s().setSessionIndex(idx('Lateral Raise'))
    renderApp()

    await save()
    expect(
      screen.getByText(/^Kaydedildi · Lateral Raise · 1\. set .*\. Sırada: Rope Pushdown · Tur 1\/2 · Hareket 2\/2$/),
    ).toBeInTheDocument()
    // The save button stayed: focus stays on it.
    expect(button('Seti kaydet')).toHaveFocus()

    await save()
    expect(screen.getByRole('region', { name: 'Dinlenme' })).toHaveFocus()
    await advance(TAP_GUARD_MS)
    await user.click(button('Atla'))
    expect(exerciseHeading()).toHaveFocus()
  })
})

describe('progress and header', () => {
  it('counts planned exercises and names added ones apart; long titles wrap', () => {
    startPush()
    s().addSessionExercise('Squat')
    renderApp()

    expect(screen.getByText('0/6 hareket · +1 ek hareket')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveClass('truncate')
  })

  it('a free session has no denominator', () => {
    s().startSession(DATE, 'free', ['Bench Press'])
    renderApp()
    expect(screen.getByText('0 hareket')).toBeInTheDocument()
  })
})

describe('summary duration', () => {
  it('a session under a minute reads "1 dk\'dan az", not 0', () => {
    useStore.setState({
      strengthLog: [
        {
          id: 'n1',
          date: DATE,
          exerciseName: 'Bench Press',
          sets: [{ weightKg: 80, reps: 5, kind: 'working' }],
          sessionId: 'quick',
          createdAt: `${DATE}T06:00:10.000Z`,
        },
      ],
      finishedSessions: {
        quick: {
          id: 'quick',
          date: DATE,
          planSessionId: 'push',
          startedAt: `${DATE}T06:00:00.000Z`,
          finishedAt: `${DATE}T06:00:30.000Z`,
        },
      },
    })
    renderApp('/session/summary/quick')
    expect(screen.getByText('Süre').parentElement).toHaveTextContent("1 dk'dan az")
  })
})
