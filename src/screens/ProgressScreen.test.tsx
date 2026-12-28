import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { WeighInSheet } from '@/components/progress/WeighInSheet'
import { useStore } from '@/store'
import { useActivitiesStore } from '@/store/activities'
import { useGarminDailyStore } from '@/store/garminDaily'
import { useToast } from '@/store/toast'
import type { CheckIn, IsoDate } from '@/types/userData'
import { ProgressScreen } from './ProgressScreen'

/** Friday of plan week 1. */
const TODAY = '2026-11-20'

function checkIn(date: IsoDate, weightKg: number, extra: Partial<CheckIn> = {}): CheckIn {
  return {
    date,
    weightKg,
    createdAt: `${date}T06:30:00.000Z`,
    updatedAt: `${date}T06:30:00.000Z`,
    ...extra,
  }
}

function seed(...records: CheckIn[]) {
  useStore.setState({ checkIns: Object.fromEntries(records.map((c) => [c.date, c])) })
}

function renderScreen() {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/progress']}>
      <ProgressScreen />
    </MemoryRouter>,
  )
  return user
}

const section = (heading: string) => screen.getByRole('heading', { name: heading }).closest('section')!

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 10, 20, 9, 0))
  useActivitiesStore.setState({ activities: {} })
  useGarminDailyStore.setState({ days: {} })
  useToast.setState({ toasts: [] })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('ProgressScreen — saving weigh-ins', () => {
  it('saves a weigh-in for today from the primary action', async () => {
    seed(checkIn('2026-11-16', 95.5))
    const user = renderScreen()

    await user.click(screen.getByRole('button', { name: 'Tartı gir' }))
    const dialog = screen.getByRole('dialog')
    const weight = within(dialog).getByLabelText('Kilo')
    await user.clear(weight)
    await user.type(weight, '94,8')
    await user.click(within(dialog).getByRole('button', { name: 'Kaydet' }))

    const { checkIns } = useStore.getState()
    expect(checkIns[TODAY]?.weightKg).toBe(94.8)
    expect(checkIns['2026-11-16']?.weightKg).toBe(95.5)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(useToast.getState().toasts.map((t) => t.tone)).toEqual(['success'])
  })

  it('saves a weigh-in for a past date', async () => {
    seed(checkIn('2026-11-16', 95.5))
    const user = renderScreen()

    await user.click(screen.getByRole('button', { name: 'Tartı gir' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Tarih'), { target: { value: '2026-11-17' } })
    const weight = within(dialog).getByLabelText('Kilo')
    await user.clear(weight)
    await user.type(weight, '95,2')
    await user.click(within(dialog).getByRole('button', { name: 'Kaydet' }))

    const { checkIns } = useStore.getState()
    expect(checkIns['2026-11-17']?.weightKg).toBe(95.2)
    expect(checkIns[TODAY]).toBeUndefined()
  })

  it('edits an existing day in place, keeping one record and its other fields', async () => {
    seed(checkIn('2026-11-18', 95.1, { waistCm: 101, notes: 'sabah', frontPhotoKey: 'photo:2026-11-18:front' }))
    const user = renderScreen()

    await user.click(screen.getByRole('button', { name: /Tartı geçmişi/ }))
    await user.click(screen.getByRole('button', { name: /^Çar 18 Kas/ }))
    const dialog = screen.getByRole('dialog', { name: 'Tartıyı düzenle' })
    expect(within(dialog).getByLabelText('Kilo')).toHaveValue('95,1')
    expect(within(dialog).getByLabelText('Bel (opsiyonel)')).toHaveValue('101')
    expect(within(dialog).getByLabelText('Not (opsiyonel)')).toHaveValue('sabah')

    const weight = within(dialog).getByLabelText('Kilo')
    await user.clear(weight)
    await user.type(weight, '94,9')
    await user.click(within(dialog).getByRole('button', { name: 'Kaydet' }))

    const { checkIns } = useStore.getState()
    expect(Object.keys(checkIns)).toEqual(['2026-11-18'])
    expect(checkIns['2026-11-18']).toMatchObject({
      weightKg: 94.9,
      waistCm: 101,
      notes: 'sabah',
      frontPhotoKey: 'photo:2026-11-18:front',
      createdAt: '2026-11-18T06:30:00.000Z',
    })
  })

  it('loads the saved values when the sheet date is moved onto an existing day', async () => {
    seed(checkIn('2026-11-16', 95.5), checkIn('2026-11-18', 95.1, { waistCm: 100 }))
    const user = renderScreen()

    await user.click(screen.getByRole('button', { name: 'Tartı gir' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Tarih'), { target: { value: '2026-11-16' } })
    expect(within(dialog).getByLabelText('Kilo')).toHaveValue('95,5')
    await user.click(within(dialog).getByRole('button', { name: 'Kaydet' }))

    expect(Object.keys(useStore.getState().checkIns).sort()).toEqual(['2026-11-16', '2026-11-18'])
  })
})

describe('ProgressScreen — Kilo', () => {
  it('dates the last weigh-in and never calls an old one "now"', () => {
    seed(checkIn('2026-11-10', 96.0))
    renderScreen()

    const kilo = within(section('Kilo'))
    expect(kilo.getByText('Son tartı').parentElement).toHaveTextContent('Sal 10 Kas · 10 gün önce')
    expect(kilo.getByText('Bu hafta').closest('li')).toHaveTextContent('henüz tartı yok0/3sabah')
    expect(kilo.queryByText(/Şimdi/)).not.toBeInTheDocument()
    // 96 kg is above the 95,5 kg start: a gain, measured on that older week's average.
    expect(kilo.getByText(/aldın/)).toHaveTextContent('0,5 kg aldın · 6 kg kaldı · 9 Kas haftası ort.')
  })

  it("lists this week's weigh-ins and the change between the last two weekly averages", () => {
    seed(checkIn('2026-11-10', 96.0), checkIn('2026-11-12', 95.6), checkIn('2026-11-18', 95.0))
    renderScreen()

    const kilo = within(section('Kilo'))
    expect(kilo.getByText('Bu hafta').closest('li')).toHaveTextContent('Çar 95 kg1/3sabah')
    const change = kilo.getByText('Haftalık fark').closest('li')!
    // (96.0 + 95.6) / 2 = 95.8 → 95.0 this week
    expect(change).toHaveTextContent('ort. 95,8 → 95 kg')
    expect(change).toHaveTextContent('−0,8kg')
    expect(within(change).getByText('düştü')).toBeInTheDocument()
  })

  it('shows the goal as one unbroken range', () => {
    seed(checkIn('2026-11-18', 94.0))
    renderScreen()

    const kilo = within(section('Kilo'))
    expect(kilo.getByText('89–90')).toBeInTheDocument()
    expect(kilo.getByText(/verdin/)).toHaveTextContent('1,5 kg verdin · 4 kg kaldı')
    expect(kilo.getByRole('progressbar', { name: 'Hedefe yol' })).toHaveAttribute('aria-valuenow', '27')
    expect(kilo.queryByText('Plandasın')).not.toBeInTheDocument()
    expect(kilo.queryByText('Planın gerisinde')).not.toBeInTheDocument()
  })

  it('says what the chart needs with one weigh-in and draws it from two', () => {
    seed(checkIn('2026-11-18', 94.0))
    const { unmount } = render(
      <MemoryRouter>
        <ProgressScreen />
      </MemoryRouter>,
    )
    expect(within(section('Kilo')).getByText('Grafik için bir tartı daha gerekiyor.')).toBeInTheDocument()
    expect(within(section('Kilo')).queryByRole('img', { name: /^Kilo:/ })).not.toBeInTheDocument()
    unmount()

    seed(checkIn('2026-11-16', 94.6), checkIn('2026-11-18', 94.0))
    renderScreen()
    expect(within(section('Kilo')).getByRole('img', { name: /^Kilo: 94,6 → 94 kg, 2 tartı/ })).toBeInTheDocument()
    expect(screen.queryByText('Grafik için bir tartı daha gerekiyor.')).not.toBeInTheDocument()
  })

  it('judges the pace once two weekly averages exist', () => {
    seed(checkIn('2026-11-12', 95.5), checkIn('2026-11-18', 95.0))
    renderScreen()

    expect(within(section('Kilo')).getByText('Plandasın')).toBeInTheDocument()
  })

  it('flags a gain against the plan', () => {
    seed(checkIn('2026-11-12', 95.5), checkIn('2026-11-18', 96.1))
    renderScreen()

    const kilo = within(section('Kilo'))
    expect(kilo.getByText(/aldın/)).toHaveTextContent('0,6 kg aldın · 6,1 kg kaldı')
    expect(kilo.getByText('Planın gerisinde')).toBeInTheDocument()
  })

  it('marks the milestone as reached inside the band', () => {
    seed(checkIn('2026-11-18', 89.6))
    renderScreen()

    const kilo = within(section('Kilo'))
    expect(kilo.getByText('İlk hedef tamam')).toBeInTheDocument()
    expect(kilo.getByText(/verdin/)).toHaveTextContent('5,9 kg verdin')
    expect(kilo.queryByText(/kaldı/)).not.toBeInTheDocument()
  })

  it('without weigh-ins explains the first step and keeps Tartı gir at the bottom', async () => {
    const user = renderScreen()

    const kilo = within(section('Kilo'))
    expect(kilo.getByText('Henüz tartı yok')).toBeInTheDocument()
    expect(kilo.queryByRole('progressbar')).not.toBeInTheDocument()
    expect(kilo.queryByRole('button', { name: /Tartı geçmişi/ })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Tartı gir' }))
    expect(within(screen.getByRole('dialog', { name: 'Tartı gir' })).getByLabelText('Kilo')).toHaveValue('95,5')
  })
})

describe('ProgressScreen — Bu hafta', () => {
  it('shows sessions and every planned region as done/plan, and regions without plan sets in words', () => {
    const set = { weightKg: 50, reps: 10 }
    useStore.setState({
      strengthLog: [
        {
          id: 'b1',
          date: '2026-11-17',
          exerciseName: 'Bench Press',
          sets: [{ ...set, kind: 'warmup' }, set, set],
          createdAt: '2026-11-17T07:00:00.000Z',
        },
        { id: 's1', date: '2026-11-18', exerciseName: 'Squat', sets: [set, set], createdAt: '2026-11-18T07:00:00.000Z' },
      ],
    })
    renderScreen()

    const card = within(section('Bu hafta'))
    expect(card.getByText('2/5 seans')).toBeInTheDocument()
    expect(card.getAllByRole('progressbar').map((b) => b.getAttribute('aria-label'))).toEqual([
      'Göğüs',
      'Sırt',
      'Omuz',
      'Biceps',
      'Triceps',
      'Karın',
    ])
    expect(card.getByRole('progressbar', { name: 'Göğüs' })).toHaveAttribute('aria-valuetext', '2/7 set')
    expect(card.getByText('Bacak').closest('li')).toHaveTextContent('2 set · planda yok')
    expect(card.getByText('Geçen hafta 0/5 seans')).toBeInTheDocument()
  })

  it('keeps sets above the plan as a number and lists exercises outside it', () => {
    const set = { weightKg: 20, reps: 12 }
    useStore.setState({
      strengthLog: [
        { id: 'c1', date: '2026-11-19', exerciseName: 'Cable Curl', sets: Array(12).fill(set), createdAt: '2026-11-19T07:00:00.000Z' },
        { id: 'f1', date: '2026-11-19', exerciseName: 'Farmer Carry', sets: [set], createdAt: '2026-11-19T07:10:00.000Z' },
      ],
    })
    renderScreen()

    const card = within(section('Bu hafta'))
    const biceps = card.getByRole('progressbar', { name: 'Biceps' })
    // The numeric value stays inside the range; the excess is in the text.
    expect(biceps).toHaveAttribute('aria-valuenow', '11')
    expect(biceps).toHaveAttribute('aria-valuemax', '11')
    expect(biceps).toHaveAttribute('aria-valuetext', '12/11 set · 1 fazla')
    expect(card.getByText('Biceps').closest('li')).toHaveTextContent('12/11')
    expect(card.getByText('Diğer').closest('li')).toHaveTextContent('1 set · planda yok')
  })

  it('points to the first session before anything is logged', () => {
    renderScreen()
    expect(within(section('Bu hafta')).getByText("İlk seansı Bugün'den başlatınca setler burada dolar.")).toBeInTheDocument()
  })
})

describe('ProgressScreen — Haftalar chart', () => {
  it('switches between strength days and run km', async () => {
    useStore.setState({
      strengthLog: [
        {
          id: 'real-0',
          date: '2026-11-16',
          exerciseName: 'Incline Dumbbell Press',
          sets: [{ weightKg: 30, reps: 7, rpe: 8 }],
          createdAt: '2026-11-16T07:10:00.000Z',
        },
      ],
    })
    const user = renderScreen()

    const card = within(section('Haftalar'))
    expect(card.getByText('bu hafta 1/5 gün')).toBeInTheDocument()
    await user.click(card.getByRole('radio', { name: 'Koşu km' }))
    expect(card.getByText('bu hafta 0 km')).toBeInTheDocument()
    expect(card.getByText(/haftalık km burada çıkar/)).toBeInTheDocument()
  })
})

describe('ProgressScreen — Toparlanma card', () => {
  it("shows today's sleep and dates a value that is not from today", () => {
    useGarminDailyStore.setState({
      days: {
        '2026-11-19': { date: '2026-11-19', sleepMin: 380, steps: 9100, updatedAt: '2026-11-19T08:00:00.000Z' },
        '2026-11-20': {
          date: '2026-11-20',
          sleepMin: 432,
          sleepScore: 81,
          sleepStartLocal: '2026-11-19T23:48',
          sleepEndLocal: '2026-11-20T07:00',
          updatedAt: '2026-11-20T08:00:00.000Z',
        },
      },
    })
    renderScreen()

    const card = within(section('Toparlanma'))
    expect(card.getByText('Uyku').closest('li')).toHaveTextContent('7sa 12dk')
    expect(card.getByText('Uyku').closest('li')).toHaveTextContent('skor 81 · 23:48–07:00')
    expect(card.getByText('Adım · dün').closest('li')).toHaveTextContent('9.100')
    expect(card.queryByText('Diğer Garmin verileri')).not.toBeInTheDocument()
  })

  it('folds the other synced values, each dated unless from today', async () => {
    useGarminDailyStore.setState({
      days: {
        '2026-11-16': { date: '2026-11-16', vo2max: 48, updatedAt: '2026-11-16T08:00:00.000Z' },
        '2026-11-20': {
          date: '2026-11-20',
          restingHr: 55,
          trainingReadiness: 71,
          trainingStatus: 'PRODUCTIVE',
          bodyBatteryLow: 20,
          bodyBatteryHigh: 85,
          avgStress: 31,
          deepSleepMin: 80,
          remSleepMin: 95,
          updatedAt: '2026-11-20T08:00:00.000Z',
        },
      },
    })
    const user = renderScreen()

    const toggle = within(section('Toparlanma')).getByRole('button', { name: 'Diğer Garmin verileri' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    const card = within(section('Toparlanma'))
    expect(card.getByText('Antrenman hazırlığı').closest('li')).toHaveTextContent('durum: Verimli71/100')
    expect(card.getByText('Body Battery').closest('li')).toHaveTextContent('20–85')
    expect(card.getByText('Stres').closest('li')).toHaveTextContent('31/100')
    expect(card.getByText('Uyku evreleri').closest('li')).toHaveTextContent('Derin 1 sa 20 dk · REM 1 sa 35 dk')
    expect(card.getByText('VO2max').closest('li')).toHaveTextContent('Pzt 16 Kas48ml/kg/dk')
  })

  it('without Garmin data says what will appear and leads to sync settings', () => {
    renderScreen()
    const card = within(section('Toparlanma'))
    expect(card.getByText(/Garmin verisi gelince/)).toBeInTheDocument()
    expect(card.getByRole('link', { name: 'Eşitlemeyi aç' })).toHaveAttribute('href', '/settings')
  })
})

describe('ProgressScreen — folded extras', () => {
  it('keeps photos, waist and habit ticks folded', async () => {
    const user = renderScreen()
    const photos = screen.getByRole('button', { name: /Fotoğraf ve bel/ })
    const habits = screen.getByRole('button', { name: /Alışkanlıklar/ })
    expect(photos).toHaveAttribute('aria-expanded', 'false')
    expect(habits).toHaveAttribute('aria-expanded', 'false')

    await user.click(habits)
    expect(screen.getByRole('progressbar', { name: 'Protein tuttu' })).toBeInTheDocument()
  })
})
describe('WeighInSheet', () => {
  it('prefills the weight with the latest weigh-in for a new day', () => {
    seed(checkIn('2026-11-16', 95.5, { waistCm: 102 }), checkIn('2026-11-18', 95.1))
    render(<WeighInSheet open onClose={() => {}} />)

    const dialog = screen.getByRole('dialog', { name: 'Tartı gir' })
    expect(within(dialog).getByLabelText('Tarih')).toHaveValue(TODAY)
    expect(within(dialog).getByLabelText('Kilo')).toHaveValue('95,1')
    expect(within(dialog).getByLabelText('Bel (opsiyonel)')).toHaveValue('')
  })

  it('steps the weight by 0.1 kg', async () => {
    const user = userEvent.setup()
    seed(checkIn('2026-11-18', 95.1))
    render(<WeighInSheet open onClose={() => {}} />)

    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: 'Kilo azalt' }))
    expect(within(dialog).getByLabelText('Kilo')).toHaveValue('95')
  })
})
