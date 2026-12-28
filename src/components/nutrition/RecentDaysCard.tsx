import { Card } from '@/components/ui'
import { COMPLETE_DAY_MIN_MEALS } from '@/lib/energy'
import { addDays, formatShortDate } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { plan } from '@/lib/plan'
import type { NutritionDay } from '@/types/nutritionDaily'
import type { IsoDate } from '@/types/userData'

/** Days shown before today. */
const RECENT_DAYS = 7
const { caloriesKcal } = plan.nutrition.targets

/**
 * The 7 days before today as compact rows: date, a bar against the kcal target, kcal and
 * protein. A day with fewer meals than a complete day is marked "Eksik" instead of a bar,
 * so a forgotten log never reads as a low day; a day without entries says "Kayıt yok".
 */
export function RecentDaysCard({ days, today }: { days: Readonly<Record<IsoDate, NutritionDay>>; today: IsoDate }) {
  const dates = Array.from({ length: RECENT_DAYS }, (_, i) => addDays(today, -(i + 1)))
  return (
    <Card title="Son 7 gün" aside={`hedef ${formatNumber(caloriesKcal)} kcal`} flush>
      <ul className="divide-y divide-border">
        {dates.map((date) => {
          const day = days[date]
          const incomplete = day != null && day.meals.length < COMPLETE_DAY_MIN_MEALS
          const pct = day ? Math.min(100, (day.kcal / caloriesKcal) * 100) : 0
          return (
            <li key={date} className="flex min-h-tap items-center gap-3 px-4 py-2">
              <span className="w-[5.5rem] shrink-0 whitespace-nowrap text-sm font-medium">{formatShortDate(date)}</span>
              <span className="min-w-0 flex-1">
                {!day ? (
                  <span className="text-sm text-text-faint">Kayıt yok</span>
                ) : incomplete ? (
                  <span className="text-sm text-text-muted">{`Eksik · ${day.meals.length} öğün`}</span>
                ) : (
                  <span
                    role="img"
                    aria-label={`Hedefe göre yüzde ${Math.round((day.kcal / caloriesKcal) * 100)}`}
                    className="block h-1.5 overflow-hidden rounded-full bg-raised"
                  >
                    <span
                      className={day.kcal > caloriesKcal ? 'block h-full rounded-full bg-warning' : 'block h-full rounded-full bg-text-faint'}
                      style={{ width: `${pct}%` }}
                    />
                  </span>
                )}
              </span>
              {day && (
                <span className="flex shrink-0 flex-col items-end">
                  <span className="num text-sm">{`${formatNumber(day.kcal, 0)} kcal`}</span>
                  {day.proteinG != null && (
                    <span className="num text-xs font-medium text-text-muted">{`${formatNumber(day.proteinG, 0)} g protein`}</span>
                  )}
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
