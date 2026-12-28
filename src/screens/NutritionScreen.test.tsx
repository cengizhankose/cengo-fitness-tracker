import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { formatNumber } from '@/lib/format'
import { plan } from '@/lib/plan'
import { useStore } from '@/store'
import { useGarminDailyStore } from '@/store/garminDaily'
import { useNutritionDailyStore } from '@/store/nutritionDaily'
import type { NutritionDay } from '@/types/nutritionDaily'
import { NutritionScreen } from './NutritionScreen'

function renderNutrition() {
  render(
    <MemoryRouter initialEntries={['/nutrition']}>
      <NutritionScreen />
    </MemoryRouter>,
  )
}

describe('NutritionScreen', () => {
  it('renders every meal of the plan in order with its items', () => {
    renderNutrition()
    const list = screen.getByRole('list', { name: 'Öğünler' })
    const meals = within(list)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.firstChild?.textContent)
    expect(meals).toEqual(plan.nutrition.meals.map((m) => m.title))

    for (const meal of plan.nutrition.meals) {
      for (const item of meal.items) expect(within(list).getByText(item)).toBeInTheDocument()
      if (meal.time) expect(within(list).getByText(meal.time)).toBeInTheDocument()
    }
  })

  it('renders every supplement with dose, timing and note, and the avoid list', () => {
    renderNutrition()
    const list = screen.getByRole('list', { name: 'Takviyeler' })
    for (const s of plan.supplements.items) {
      expect(within(list).getByText(s.name)).toBeInTheDocument()
      expect(within(list).getByText(s.dose)).toBeInTheDocument()
      if (s.timing) expect(within(list).getByText(s.timing)).toBeInTheDocument()
      if (s.note) expect(within(list).getByText(s.note)).toBeInTheDocument()
    }
    for (const item of plan.supplements.avoid) expect(screen.getByText(item)).toBeInTheDocument()
  })

  it('shows the daily targets from the plan', () => {
    renderNutrition()
    const { caloriesKcal, proteinG, carbsG, fatG } = plan.nutrition.targets
    for (const n of [caloriesKcal, proteinG, carbsG, fatG]) {
      expect(screen.getByText(formatNumber(n))).toBeInTheDocument()
    }
  })
})

describe('NutritionScreen — kaloli-bot log', () => {
  const TODAY = '2026-12-28'
  const day = (date: string, kcal: number, meals: NutritionDay['meals'], proteinG?: number): NutritionDay => ({
    date,
    kcal,
    ...(proteinG != null && { proteinG }),
    meals,
    updatedAt: `${date}T20:00:00.000Z`,
  })
  const section = (heading: string) => screen.getByRole('heading', { name: heading }).closest('section')!

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 28, 14, 0))
    useNutritionDailyStore.setState({ days: {} })
    useGarminDailyStore.setState({ days: {} })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('no entry today is a normal state, and the last 7 days say which days have none', () => {
    useNutritionDailyStore.setState({
      days: { '2026-12-26': day('2026-12-26', 1900, [{ time: '12:00', name: 'Öğle', kcal: 1900 }], 110) },
    })
    renderNutrition()
    expect(section('Bugün')).toHaveTextContent('Bugün henüz öğün kaydı yok.')
    const recent = section('Son 7 gün')
    expect(within(recent).getAllByText('Kayıt yok')).toHaveLength(6)
    expect(recent).toHaveTextContent('Cmt 26 Ara1 öğün · 110 g protein1.900 kcal')
  })

  it("shows today's totals against the targets and the meals in time order", () => {
    useNutritionDailyStore.setState({
      days: {
        [TODAY]: day(
          TODAY,
          1250,
          [
            { time: '08:10', name: 'Yulaf', kcal: 450, proteinG: 30 },
            { time: '13:05', name: 'Tavuk pilav', kcal: 800 },
          ],
          95,
        ),
      },
    })
    renderNutrition()
    const today = section('Bugün')
    expect(today).toHaveTextContent('1.250/ 2.400 kcal')
    expect(today).toHaveTextContent('95/ 190 g')
    const meals = within(today).getByRole('list', { name: 'Bugünün öğünleri' })
    expect(within(meals).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '08:10Yulaf450 kcal · 30 g P',
      '13:05Tavuk pilav800 kcal',
    ])
  })

  it('with one weigh-in: says what is missing, offers the weigh-in sheet, and shows no number', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 28, 14, 0))
    useStore.setState({
      checkIns: {
        [TODAY]: { date: TODAY, weightKg: 92, createdAt: `${TODAY}T06:00:00.000Z`, updatedAt: `${TODAY}T06:00:00.000Z` },
      },
    })
    renderNutrition()
    const card = section('Bakım kalorisi')
    expect(card).toHaveTextContent('Hesap için 4 tartı ve 10 öğün günü daha gerekli, tartılar en az 14 güne yayılmalı')
    expect(card).not.toHaveTextContent('Tahmin')
    await userEvent.click(within(card).getByRole('button', { name: 'Tartı gir' }))
    expect(screen.getByRole('dialog', { name: 'Tartıyı düzenle' })).toBeInTheDocument()
  })

  it("labels Garmin's own estimate, only with 5 full days", () => {
    const garmin = (date: string, totalKcal: number) => ({ date, totalKcal, updatedAt: `${date}T20:00:00.000Z` })
    const four = ['2026-12-27', '2026-12-26', '2026-12-25', '2026-12-24'].map((d) => garmin(d, 2600))
    useGarminDailyStore.setState({ days: Object.fromEntries(four.map((d) => [d.date, d])) })
    const { unmount } = render(
      <MemoryRouter>
        <NutritionScreen />
      </MemoryRouter>,
    )
    expect(section('Bakım kalorisi')).not.toHaveTextContent('Garmin')
    unmount()

    const five = [...four, garmin('2026-12-23', 2850)]
    useGarminDailyStore.setState({ days: Object.fromEntries(five.map((d) => [d.date, d])) })
    renderNutrition()
    expect(section('Bakım kalorisi')).toHaveTextContent(
      "Garmin'in kendi tahmini: günde 2.650 kcal (son 14 günden 5 günün ortalaması)",
    )
  })
})
