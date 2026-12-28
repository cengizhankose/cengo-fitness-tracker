import { Card } from '@/components/ui'
import { cx } from '@/components/ui/cx'
import { formatNumber } from '@/lib/format'
import { plan } from '@/lib/plan'
import type { NutritionDay } from '@/types/nutritionDaily'
import { intakeLeft } from './intake'
import type { IntakeLeft } from './intake'
import { IntakeRow } from './IntakeRow'

const { caloriesKcal, proteinG, carbsG, fatG } = plan.nutrition.targets

/** One large "what is left" number: "1.150 kcal kalan", "150 kcal fazla", "Hedef tamam". */
function LeftFigure({ left, unit, what }: { left: IntakeLeft | undefined; unit: string; what: string }) {
  if (!left) {
    return (
      <p className="flex flex-col gap-1">
        <span className="num text-num-lg text-text-muted">—</span>
        <span className="text-sm text-text-muted">{`${what} bilinmiyor`}</span>
      </p>
    )
  }
  const label = { left: 'kalan', over: 'fazla', reached: 'hedefi' }[left.state]
  return (
    <p className="flex flex-col gap-1">
      <span className={cx('num text-num-lg', left.state === 'over' && 'text-warning', left.state === 'reached' && 'text-success')}>
        {left.state === 'reached' ? (
          'Tamam'
        ) : (
          <>
            {formatNumber(left.amount)}
            <span className="ml-1 text-base font-semibold">{unit}</span>
          </>
        )}
      </span>
      <span className="text-sm text-text-muted">{`${what} ${label}`}</span>
    </p>
  )
}

/** Today's kaloli-bot totals: what is left of kcal and protein first, carbs and fat smaller, then the meals. */
export function TodayIntakeCard({ day }: { day: NutritionDay | undefined }) {
  if (!day) {
    return (
      <Card title="Bugün">
        <p className="text-base">Henüz öğün yok.</p>
        <p className="text-sm text-text-muted">
          {`Hedef ${formatNumber(caloriesKcal)} kcal · ${formatNumber(proteinG)} g protein`}
        </p>
      </Card>
    )
  }
  const macros = [
    day.carbsG != null && `Karbonhidrat ${formatNumber(day.carbsG, 0)} / ${formatNumber(carbsG)} g`,
    day.fatG != null && `Yağ ${formatNumber(day.fatG, 0)} / ${formatNumber(fatG)} g`,
  ].filter(Boolean)

  return (
    <>
      <Card title="Bugün" aside={`${day.meals.length} öğün`}>
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <LeftFigure left={intakeLeft(day.kcal, caloriesKcal, 'limit')} unit="kcal" what="Kalori" />
            <LeftFigure left={intakeLeft(day.proteinG, proteinG, 'goal')} unit="g" what="Protein" />
          </div>
          <div className="flex flex-col gap-3">
            <IntakeRow label="Kalori" eaten={day.kcal} target={caloriesKcal} unit="kcal" kind="limit" showLeft={false} />
            <IntakeRow label="Protein" eaten={day.proteinG} target={proteinG} unit="g" kind="goal" showLeft={false} />
          </div>
          {macros.length > 0 && <p className="num text-sm font-medium text-text-muted">{macros.join(' · ')}</p>}
        </div>
      </Card>

      <Card title="Öğünler" flush>
        <ul aria-label="Bugünün öğünleri" className="divide-y divide-border">
          {day.meals.map((meal, i) => (
            <li key={`${meal.time}-${i}`} className="flex flex-col px-4 py-2.5">
              <span className="text-base font-medium">{meal.name}</span>
              <span className="num text-sm font-medium text-text-muted">
                {[meal.time, `${formatNumber(meal.kcal, 0)} kcal`, meal.proteinG != null && `${formatNumber(meal.proteinG, 0)} g protein`]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  )
}
