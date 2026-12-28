import { useMemo } from 'react'
import { MaintenanceCard } from '@/components/nutrition/MaintenanceCard'
import { RecentDaysCard } from '@/components/nutrition/RecentDaysCard'
import { TodayIntakeCard } from '@/components/nutrition/TodayIntakeCard'
import { FoldRow } from '@/components/today/FoldRow'
import { Badge, Card, Screen } from '@/components/ui'
import { formatShortDate, toLocalISODate } from '@/lib/dates'
import { garminBurnAverage, maintenanceEstimate } from '@/lib/energy'
import { formatMinPlus, formatNumber, formatRange } from '@/lib/format'
import { plan } from '@/lib/plan'
import { useGarminDailyStore } from '@/store/garminDaily'
import { useNutritionDailyStore } from '@/store/nutritionDaily'
import { useCheckIns } from '@/store/selectors'
import type { NutritionDay } from '@/types/nutritionDaily'

/** "kaloli-bot · Pzt 28 Ara 14:05": when the newest pulled day last changed; just the source before any. */
function syncLine(days: readonly NutritionDay[]): string {
  const newest = days.reduce<string | undefined>((max, d) => (max == null || d.updatedAt > max ? d.updatedAt : max), undefined)
  if (!newest) return 'kaloli-bot · henüz kayıt yok'
  const at = new Date(newest)
  const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
  return `kaloli-bot · ${formatShortDate(toLocalISODate(at))} ${time}`
}

/**
 * What was eaten (kaloli-bot): what is left today, the meals, the last 7 days and the real
 * maintenance estimate (or what it still needs); the plan's targets, sample menu, eating out,
 * supplements and sleep rule folded below. Back returns where it was opened from (Bugün or Plan).
 */
export function NutritionScreen() {
  const { targets, meals, eatingOut } = plan.nutrition
  const { items: supplements, avoid } = plan.supplements
  const today = toLocalISODate()
  const nutritionDays = useNutritionDailyStore((s) => s.days)
  const garminDays = useGarminDailyStore((s) => s.days)
  const checkIns = useCheckIns()
  const dayList = useMemo(() => Object.values(nutritionDays), [nutritionDays])
  const estimate = useMemo(() => maintenanceEstimate(dayList, checkIns, today), [dayList, checkIns, today])
  const garmin = useMemo(() => garminBurnAverage(Object.values(garminDays), today), [garminDays, today])

  return (
    <Screen title="Beslenme" subtitle={syncLine(dayList)} back="/">
      <TodayIntakeCard day={nutritionDays[today]} />
      <RecentDaysCard days={nutritionDays} today={today} />
      <MaintenanceCard estimate={estimate} garmin={garmin} today={today} />

      <Card flush>
        <FoldRow title="Örnek menü" aside={`${meals.length} öğün`} as="h2" body="flush">
          <p className="num px-4 pb-2 text-sm font-medium text-text-muted">
            {[
              `${formatNumber(targets.caloriesKcal)} kcal`,
              `${formatNumber(targets.proteinG)} g protein`,
              `${formatNumber(targets.carbsG)} g karbonhidrat`,
              `${formatNumber(targets.fatG)} g yağ`,
              `≈ ${formatNumber(targets.waterL)} L su`,
              formatMinPlus(targets.stepsMin, 'adım'),
            ].join(' · ')}
          </p>
          <ol aria-label="Örnek menü" className="divide-y divide-border">
            {meals.map((meal) => (
              <li key={meal.id} className="flex flex-col gap-1.5 px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <h3 className="text-base font-semibold">
                    {meal.title}
                    {meal.time && <span className="num ml-2 text-sm font-normal text-text-muted">{meal.time}</span>}
                  </h3>
                  <span className="num text-sm font-medium text-text-muted">
                    ≈ {formatRange(meal.approxKcal, 'kcal')}
                    {meal.proteinG != null && ` · ${formatNumber(meal.proteinG)} g protein`}
                  </span>
                </div>
                <ul className="flex list-disc flex-col gap-0.5 pl-5 text-sm marker:text-text-faint">
                  {meal.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </FoldRow>

        <FoldRow title="Dışarıda yerken" as="h2">
          <p className="text-sm">{eatingOut}</p>
        </FoldRow>

        <FoldRow title="Takviyeler" aside={`${supplements.length}`} as="h2" body="flush">
          <ul aria-label="Takviyeler" className="divide-y divide-border">
            {supplements.map((s) => (
              <li key={s.name} className="flex flex-col gap-1 px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <h3 className="flex items-center gap-2 text-base font-semibold">
                    {s.name}
                    {s.optional && <Badge>Opsiyonel</Badge>}
                  </h3>
                  <span className="num text-sm font-semibold">{s.dose}</span>
                </div>
                {s.timing && <p className="text-sm text-text-muted">{s.timing}</p>}
                {s.note && <p className="text-sm text-text-faint">{s.note}</p>}
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-2 px-4 pt-2 pb-3">
            <h3 className="text-sm font-semibold text-text-muted">Kullanma</h3>
            <ul className="flex flex-wrap gap-2">
              {avoid.map((item) => (
                <li key={item}>
                  <Badge tone="danger">{item}</Badge>
                </li>
              ))}
            </ul>
          </div>
        </FoldRow>

        <FoldRow title="Uyku" as="h2">
          <p className="text-sm">{plan.sleepRule}</p>
        </FoldRow>
      </Card>
    </Screen>
  )
}
