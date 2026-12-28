import { Card, Stat, StatGrid } from '@/components/ui'
import { formatNumber } from '@/lib/format'
import { plan } from '@/lib/plan'
import type { NutritionDay } from '@/types/nutritionDaily'

const { caloriesKcal, proteinG, carbsG, fatG } = plan.nutrition.targets

/** Today's kaloli-bot totals against the plan targets, and the meals in time order. */
export function TodayIntakeCard({ day }: { day: NutritionDay | undefined }) {
  if (!day) {
    return (
      <Card title="Bugün" aside="kaloli-bot">
        <p className="text-base">Bugün henüz öğün kaydı yok.</p>
        <p className="text-sm text-text-muted">
          {`Hedef ${formatNumber(caloriesKcal)} kcal · ${formatNumber(proteinG)} g protein`}
        </p>
      </Card>
    )
  }
  return (
    <Card title="Bugün" aside={`${day.meals.length} öğün`}>
      <div className="flex flex-col gap-4">
        <StatGrid>
          <Stat label="Kalori" value={formatNumber(day.kcal, 0)} unit={`/ ${formatNumber(caloriesKcal)} kcal`} />
          <Stat
            label="Protein"
            value={day.proteinG != null ? formatNumber(day.proteinG, 0) : '—'}
            unit={`/ ${formatNumber(proteinG)} g`}
          />
          {day.carbsG != null && (
            <Stat label="Karbonhidrat" value={formatNumber(day.carbsG, 0)} unit={`/ ${formatNumber(carbsG)} g`} />
          )}
          {day.fatG != null && <Stat label="Yağ" value={formatNumber(day.fatG, 0)} unit={`/ ${formatNumber(fatG)} g`} />}
        </StatGrid>
        <ul aria-label="Bugünün öğünleri" className="-mx-4 divide-y divide-border border-t border-border">
          {day.meals.map((meal, i) => (
            <li key={`${meal.time}-${i}`} className="flex items-baseline gap-3 px-4 py-2.5">
              <span className="num w-12 shrink-0 text-sm text-text-muted">{meal.time}</span>
              <span className="min-w-0 flex-1 text-base">{meal.name}</span>
              <span className="num shrink-0 text-sm text-text-muted">
                {`${formatNumber(meal.kcal, 0)} kcal`}
                {meal.proteinG != null && ` · ${formatNumber(meal.proteinG, 0)} g P`}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  )
}
