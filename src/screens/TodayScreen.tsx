import { useMemo } from 'react'
import { Play, Settings } from 'lucide-react'
import { Button, Card, IconButton, Screen } from '@/components/ui'
import { SyncStatusBadge } from '@/components/SyncStatusBadge'
import { useStartSession } from '@/components/session/useStartSession'
import { BlockRow } from '@/components/today/BlockRow'
import { DailyTicks } from '@/components/today/DailyTicks'
import { FoodSummary } from '@/components/today/FoodSummary'
import { TodayTraining } from '@/components/today/TodayTraining'
import { useLoggedToday } from '@/components/today/useLoggedToday'
import { WeightCard } from '@/components/today/WeightCard'
import { doneToday, otherBlocks, todayMode } from '@/components/today/todayModel'
import { useTodayRecovery } from '@/components/today/useTodayRecovery'
import { formatLongDate, toLocalISODate } from '@/lib/dates'
import { blocksForDate, planWeekNumber } from '@/lib/plan'
import { weekOverview } from '@/lib/week'
import { useActivitiesStore } from '@/store/activities'
import { useNutritionDailyStore } from '@/store/nutritionDaily'
import { useActiveSession, useChecklist, useRunLog, useStrengthLog } from '@/store/selectors'

/**
 * Bugün: what to do now. The session block (or what was done), food against the targets, the
 * day's other activity, the daily ticks and weight as one row each; the sticky footer starts
 * or resumes the session.
 */
export function TodayScreen() {
  const today = toLocalISODate()
  const strengthLog = useStrengthLog()
  const runLog = useRunLog()
  const checklist = useChecklist()
  const active = useActiveSession()
  const activityMap = useActivitiesStore((s) => s.activities)
  const eaten = useNutritionDailyStore((s) => s.days[today])
  const recovery = useTodayRecovery(today)
  const logged = useLoggedToday(today)
  const start = useStartSession()

  const day = useMemo(
    () =>
      weekOverview(today, { strengthLog, runLog, activities: Object.values(activityMap), checklist }).days.find(
        (d) => d.date === today,
      ),
    [today, strengthLog, runLog, activityMap, checklist],
  )
  const blocks = useMemo(() => blocksForDate(today), [today])
  const mode = todayMode(blocks, active != null, logged.length > 0)
  const rows = otherBlocks(blocks, mode)
  const laterToday = rows.some((b) => !doneToday(day, b))

  let footer
  if (mode.kind === 'active') {
    footer = (
      <Button to="/session" size="lg" fullWidth icon={Play}>
        Devam et
      </Button>
    )
  } else if (mode.kind === 'planned') {
    footer = (
      <Button size="lg" fullWidth icon={Play} onClick={() => start(mode.session.id)}>
        {`${mode.session.title} başlat`}
      </Button>
    )
  }

  return (
    <Screen
      title="Bugün"
      titleSize="lg"
      subtitle={`${formatLongDate(today)} · Hafta ${planWeekNumber(today)}`}
      action={
        <>
          <SyncStatusBadge />
          <IconButton icon={Settings} aria-label="Ayarlar" to="/settings" />
        </>
      }
      footer={footer}
    >
      <TodayTraining today={today} mode={mode} day={day} recovery={recovery} laterToday={laterToday} />
      <FoodSummary day={eaten} />
      {rows.length > 0 && (
        <Card flush>
          {rows.map((block, i) => (
            <BlockRow key={i} block={block} date={today} done={doneToday(day, block)} />
          ))}
        </Card>
      )}
      <DailyTicks date={today} />
      <WeightCard today={today} />
    </Screen>
  )
}
