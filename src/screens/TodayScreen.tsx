import { useMemo } from 'react'
import { Settings, UtensilsCrossed } from 'lucide-react'
import { Button, Card, IconButton, ListRow, Screen, SectionTitle } from '@/components/ui'
import { SyncStatusBadge } from '@/components/SyncStatusBadge'
import { ActivityCard } from '@/components/activity/ActivityCard'
import { WeekStrip } from '@/components/plan/WeekStrip'
import { DailyTicks } from '@/components/today/DailyTicks'
import { TodayTraining } from '@/components/today/TodayTraining'
import { WeightCard } from '@/components/today/WeightCard'
import { recentActivity } from '@/components/today/todayModel'
import { formatLongDate, toLocalISODate } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { plan, planWeekNumber } from '@/lib/plan'
import { RECOVERY_EFFECT, readiness, sessionRecovery } from '@/lib/readiness'
import { weekOverview } from '@/lib/week'
import { useActivitiesStore } from '@/store/activities'
import { useGarminDailyStore } from '@/store/garminDaily'
import { useNutritionDailyStore } from '@/store/nutritionDaily'
import { useChecklist, useRunLog, useStrengthLog } from '@/store/selectors'

const { caloriesKcal, proteinG } = plan.nutrition.targets

/** Bugün: today's training and whether it's done, daily ticks, the week, weight, food and the latest Garmin activity. */
export function TodayScreen() {
  const today = toLocalISODate()
  const strengthLog = useStrengthLog()
  const runLog = useRunLog()
  const checklist = useChecklist()
  const activityMap = useActivitiesStore((s) => s.activities)
  const activities = useMemo(() => Object.values(activityMap), [activityMap])

  const overview = useMemo(
    () => weekOverview(today, { strengthLog, runLog, activities, checklist }),
    [today, strengthLog, runLog, activities, checklist],
  )
  const todayOverview = overview.days.find((d) => d.date === today)
  const latestActivity = useMemo(() => recentActivity(activities, today), [activities, today])
  const garminDays = useGarminDailyStore((s) => s.days)
  const recovery = useMemo(
    () => sessionRecovery(readiness(Object.values(garminDays), today)),
    [garminDays, today],
  )
  const eaten = useNutritionDailyStore((s) => s.days[today])

  return (
    <Screen
      title="Bugün"
      subtitle={`${formatLongDate(today)} · Hafta ${planWeekNumber(today)}`}
      action={
        <>
          <SyncStatusBadge />
          <IconButton icon={Settings} aria-label="Ayarlar" to="/settings" />
        </>
      }
    >
      {recovery && (
        <p className="px-1 text-sm text-text-muted">
          {`Toparlanma düşük: ${recovery.reasons.join(' · ')} · ${RECOVERY_EFFECT[recovery.level]}`}
        </p>
      )}
      <TodayTraining today={today} day={todayOverview} recovery={recovery?.level} />

      <DailyTicks date={today} />

      <Card title="Bu hafta">
        <WeekStrip overview={overview} today={today} />
      </Card>

      <WeightCard today={today} />

      <Card flush>
        <ListRow
          to="/nutrition"
          leading={<UtensilsCrossed size={22} aria-hidden className="text-volt" />}
          title={
            eaten
              ? `${formatNumber(eaten.kcal, 0)} / ${formatNumber(caloriesKcal)} kcal`
              : 'Bugün henüz öğün yok'
          }
          subtitle={
            eaten
              ? eaten.proteinG != null
                ? `${formatNumber(eaten.proteinG, 0)} / ${formatNumber(proteinG)} g protein`
                : `Protein hedefi ${formatNumber(proteinG)} g`
              : `Hedef ${formatNumber(caloriesKcal)} kcal · ${formatNumber(proteinG)} g protein`
          }
        />
      </Card>

      {latestActivity && (
        <section aria-labelledby="today-activity" className="flex flex-col gap-2">
          <SectionTitle
            id="today-activity"
            aside={
              <Button variant="ghost" to="/history">
                Geçmiş
              </Button>
            }
          >
            Son aktivite
          </SectionTitle>
          <ActivityCard activity={latestActivity} compact />
        </section>
      )}
    </Screen>
  )
}
