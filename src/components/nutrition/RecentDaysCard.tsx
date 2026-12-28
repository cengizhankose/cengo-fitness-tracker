import { Card, ListRow } from '@/components/ui'
import { addDays, formatShortDate } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import type { NutritionDay } from '@/types/nutritionDaily'
import type { IsoDate } from '@/types/userData'

/** Days shown before today. */
const RECENT_DAYS = 7

/** The 7 days before today: kcal, meals and protein per day; a day without entries says so. */
export function RecentDaysCard({ days, today }: { days: Readonly<Record<IsoDate, NutritionDay>>; today: IsoDate }) {
  const dates = Array.from({ length: RECENT_DAYS }, (_, i) => addDays(today, -(i + 1)))
  return (
    <Card title="Son 7 gün" flush>
      {dates.map((date) => {
        const day = days[date]
        return (
          <ListRow
            key={date}
            title={formatShortDate(date)}
            subtitle={
              day
                ? [`${day.meals.length} öğün`, day.proteinG != null && `${formatNumber(day.proteinG, 0)} g protein`]
                    .filter(Boolean)
                    .join(' · ')
                : 'Kayıt yok'
            }
            trailing={day && <span className="num font-semibold">{`${formatNumber(day.kcal, 0)} kcal`}</span>}
          />
        )
      })}
    </Card>
  )
}
