import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { IntakeRow } from '@/components/nutrition/IntakeRow'
import { formatNumber } from '@/lib/format'
import { plan } from '@/lib/plan'
import type { NutritionDay } from '@/types/nutritionDaily'

const { caloriesKcal, proteinG } = plan.nutrition.targets

/** Today's food against the targets (kcal, protein, what is left); the whole block opens /nutrition. */
export function FoodSummary({ day }: { day: NutritionDay | undefined }) {
  return (
    <section aria-labelledby="today-food" className="overflow-hidden rounded-lg bg-card">
      <Link to="/nutrition" className="flex flex-col gap-3 px-4 py-3.5 transition-colors active:bg-raised">
        <div className="flex items-center justify-between gap-3">
          <h2 id="today-food" className="text-base font-semibold">
            Beslenme
          </h2>
          <span className="flex items-center gap-1 text-sm text-text-muted">
            {day ? `${day.meals.length} öğün` : 'Henüz öğün yok'}
            <ChevronRight size={20} aria-hidden className="-mr-1 text-text-faint" />
          </span>
        </div>
        {day ? (
          <div className="flex flex-col gap-3">
            <IntakeRow label="Kalori" eaten={day.kcal} target={caloriesKcal} unit="kcal" kind="limit" />
            <IntakeRow label="Protein" eaten={day.proteinG} target={proteinG} unit="g" kind="goal" />
          </div>
        ) : (
          <span className="text-sm text-text-muted">
            {`Hedef ${formatNumber(caloriesKcal)} kcal · ${formatNumber(proteinG)} g protein`}
          </span>
        )}
      </Link>
    </section>
  )
}
