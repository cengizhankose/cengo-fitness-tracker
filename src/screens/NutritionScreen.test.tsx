import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { formatNumber } from '@/lib/format'
import { plan } from '@/lib/plan'
import { useStore } from '@/store'
import { useGarminDailyStore } from '@/store/garminDaily'
import { useNutritionDailyStore } from '@/store/nutritionDaily'
import type { NutritionDay } from '@/types/nutritionDaily'
import { NutritionScreen } from './NutritionScreen'

function renderNutrition() {
  return render(
    <MemoryRouter initialEntries={['/nutrition']}>
      <NutritionScreen />
    </MemoryRouter>,
  )
}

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
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true })
  vi.setSystemTime(new Date(2026, 11, 28, 14, 0))
  useNutritionDailyStore.setState({ days: {} })
  useGarminDailyStore.setState({ days: {} })
})
afterEach(() => {
  vi.useRealTimers()
})

describe('NutritionScreen — plan, folded', () => {
  it('the sample menu unfolds every meal in order with its items, and the daily targets', async () => {
    renderNutrition()
    const toggle = screen.getByRole('button', { name: /Örnek menü/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('list', { name: 'Örnek menü' })).not.toBeInTheDocument()
    await userEvent.click(toggle)

    const list = screen.getByRole('list', { name: 'Örnek menü' })
    const meals = within(list)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.firstChild?.textContent)
    expect(meals).toEqual(plan.nutrition.meals.map((m) => m.title))
    for (const meal of plan.nutrition.meals) {
      for (const item of meal.items) expect(within(list).getByText(item)).toBeInTheDocument()
    }
    const { caloriesKcal, proteinG, carbsG, fatG } = plan.nutrition.targets
    const targets = screen.getByText(new RegExp(`^${formatNumber(caloriesKcal).replace('.', '\\.')} kcal · `))
    for (const text of [`${formatNumber(proteinG)} g protein`, `${formatNumber(carbsG)} g karbonhidrat`, `${formatNumber(fatG)} g yağ`]) {
      expect(targets).toHaveTextContent(text)
    }
  })

  it('supplements unfold with dose, timing, note and the avoid list; eating out and sleep too', async () => {
    renderNutrition()
    await userEvent.click(screen.getByRole('button', { name: /Takviyeler/ }))
    const list = screen.getByRole('list', { name: 'Takviyeler' })
    for (const s of plan.supplements.items) {
      expect(within(list).getByText(s.name)).toBeInTheDocument()
      expect(within(list).getByText(s.dose)).toBeInTheDocument()
      if (s.timing) expect(within(list).getByText(s.timing)).toBeInTheDocument()
      if (s.note) expect(within(list).getByText(s.note)).toBeInTheDocument()
    }
    for (const item of plan.supplements.avoid) expect(screen.getByText(item)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Dışarıda yerken' }))
    expect(screen.getByText(plan.nutrition.eatingOut)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Uyku' }))
    expect(screen.getByText(plan.sleepRule)).toBeInTheDocument()
  })

  it('back without in-app history goes to Bugün', async () => {
    render(
      <MemoryRouter initialEntries={['/', '/nutrition']} initialIndex={1}>
        <Routes>
          <Route path="/" element={<p>Bugün ekranı</p>} />
          <Route path="/nutrition" element={<NutritionScreen />} />
        </Routes>
      </MemoryRouter>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Geri' }))
    expect(screen.getByText('Bugün ekranı')).toBeInTheDocument()
  })
})

describe('NutritionScreen — kaloli-bot log', () => {
  it('no entry today is a normal state, and the last 7 days say which days have none', () => {
    useNutritionDailyStore.setState({
      days: { '2026-12-26': day('2026-12-26', 1900, [{ time: '12:00', name: 'Öğle', kcal: 1900 }], 110) },
    })
    renderNutrition()
    expect(section('Bugün')).toHaveTextContent('Henüz öğün yok.')
    const recent = section('Son 7 gün')
    expect(within(recent).getAllByText('Kayıt yok')).toHaveLength(6)
  })

  it('a single-meal day is marked incomplete, not drawn as a low day', () => {
    useNutritionDailyStore.setState({
      days: {
        '2026-12-26': day('2026-12-26', 900, [{ time: '12:00', name: 'Öğle', kcal: 900 }], 50),
        '2026-12-27': day(
          '2026-12-27',
          2200,
          [
            { time: '12:00', name: 'Öğle', kcal: 1000 },
            { time: '19:00', name: 'Akşam', kcal: 1200 },
          ],
          150,
        ),
      },
    })
    renderNutrition()
    const rows = within(section('Son 7 gün')).getAllByRole('listitem')
    const sat = rows.find((r) => r.textContent?.startsWith('Cmt 26 Ara'))!
    expect(sat).toHaveTextContent('Eksik · 1 öğün')
    expect(sat).toHaveTextContent('900 kcal')
    expect(within(sat).queryByRole('img')).not.toBeInTheDocument()
    const sun = rows.find((r) => r.textContent?.startsWith('Paz 27 Ara'))!
    expect(within(sun).getByRole('img')).toBeInTheDocument()
    expect(sun).toHaveTextContent('2.200 kcal')
    expect(sun).toHaveTextContent('150 g protein')
  })

  it("leads with what is left today, then the meals as two-line rows", () => {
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
    expect(today).toHaveTextContent('1.150kcalKalori kalan')
    expect(today).toHaveTextContent('95gProtein kalan')
    expect(within(today).getByRole('progressbar', { name: 'Kalori' })).toHaveAttribute(
      'aria-valuetext',
      '1.250 / 2.400 kcal, 1.150 kalan',
    )
    const meals = screen.getByRole('list', { name: 'Bugünün öğünleri' })
    expect(within(meals).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Yulaf08:10 · 450 kcal · 30 g protein',
      'Tavuk pilav13:05 · 800 kcal',
    ])
  })

  it('over the kcal target says how much', () => {
    useNutritionDailyStore.setState({
      days: { [TODAY]: day(TODAY, 2600, [{ time: '20:00', name: 'Akşam', kcal: 2600 }], 120) },
    })
    renderNutrition()
    expect(section('Bugün')).toHaveTextContent('200kcalKalori fazla')
  })

  it('with one weigh-in: shows the progress toward an estimate, offers the weigh-in sheet, and no number', async () => {
    useStore.setState({
      checkIns: {
        [TODAY]: { date: TODAY, weightKg: 92, createdAt: `${TODAY}T06:00:00.000Z`, updatedAt: `${TODAY}T06:00:00.000Z` },
      },
    })
    renderNutrition()
    const card = section('Bakım kalorisi')
    expect(card).toHaveTextContent('Hesap için 4 tartı ve 10 öğün günü daha gerekli, tartılar en az 14 güne yayılmalı')
    expect(within(card).getByRole('progressbar', { name: 'Tartı' })).toHaveAttribute('aria-valuetext', '1/5 tartı')
    expect(within(card).getByRole('progressbar', { name: 'Tam öğün günü' })).toHaveAttribute('aria-valuetext', '0/10 gün')
    expect(card).not.toHaveTextContent('Tahmin')
    await userEvent.click(within(card).getByRole('button', { name: 'Tartı gir' }))
    expect(screen.getByRole('dialog', { name: 'Tartıyı düzenle' })).toBeInTheDocument()
  })

  it("labels Garmin's own estimate, only with 5 full days", () => {
    const garmin = (date: string, totalKcal: number) => ({ date, totalKcal, updatedAt: `${date}T20:00:00.000Z` })
    const four = ['2026-12-27', '2026-12-26', '2026-12-25', '2026-12-24'].map((d) => garmin(d, 2600))
    useGarminDailyStore.setState({ days: Object.fromEntries(four.map((d) => [d.date, d])) })
    const { unmount } = renderNutrition()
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
