import { useMemo, useState } from 'react'
import { Scale } from 'lucide-react'
import { BodyCard } from '@/components/progress/BodyCard'
import { RecoveryCard } from '@/components/progress/RecoveryCard'
import { TrainingChartCard } from '@/components/progress/TrainingChartCard'
import { WeekCard } from '@/components/progress/WeekCard'
import { WeekTicksCard } from '@/components/progress/WeekTicksCard'
import { WeighInSheet } from '@/components/progress/WeighInSheet'
import { WeightProgressCard } from '@/components/progress/WeightProgressCard'
import { recentWeeks } from '@/components/progress/recentWeeks'
import { Button, Screen } from '@/components/ui'
import { addDays, toLocalISODate } from '@/lib/dates'
import { PLANNED_STRENGTH_DAYS_PER_WEEK } from '@/lib/plan'
import { weeklySetsByRegion } from '@/lib/regionSets'
import { runKmPerWeek, strengthDaysPerWeek, weekOverview } from '@/lib/week'
import { useActivitiesStore } from '@/store/activities'
import { useGarminDailyStore } from '@/store/garminDaily'
import { useCheckIns, useChecklist, useRunLog, useStrengthLog } from '@/store/selectors'
import type { IsoDate } from '@/types/userData'

/**
 * İlerleme: this week's sessions and sets per region first, then weight against the goal,
 * recovery from Garmin, one weekly chart (strength days / run km), and folded photos, waist
 * and habit ticks. `Tartı gir` stays at the bottom.
 */
export function ProgressScreen() {
  const checkIns = useCheckIns()
  const strengthLog = useStrengthLog()
  const runLog = useRunLog()
  const checklist = useChecklist()
  const activityMap = useActivitiesStore((s) => s.activities)
  const garminMap = useGarminDailyStore((s) => s.days)
  const today = toLocalISODate()
  /** Day open in the weigh-in sheet; null = closed. */
  const [sheetDate, setSheetDate] = useState<IsoDate | null>(null)

  const training = useMemo(() => {
    const activities = Object.values(activityMap)
    const input = { strengthLog, runLog, activities, checklist }
    return {
      overview: weekOverview(today, input),
      lastWeek: weekOverview(addDays(today, -7), input),
      strengthWeeks: recentWeeks(strengthDaysPerWeek(strengthLog), today),
      runWeeks: recentWeeks(runKmPerWeek(runLog, activities), today),
      regionWeeks: weeklySetsByRegion(strengthLog, today),
    }
  }, [activityMap, strengthLog, runLog, checklist, today])
  const garminDays = useMemo(() => Object.values(garminMap), [garminMap])
  const { overview } = training

  return (
    <Screen
      title="İlerleme"
      titleSize="lg"
      footer={
        <Button fullWidth size="lg" icon={Scale} onClick={() => setSheetDate(today)}>
          Tartı gir
        </Button>
      }
    >
      <WeekCard
        sessions={overview.strengthDays}
        lastWeekDone={strengthLog.length > 0 ? training.lastWeek.strengthDays.done : undefined}
        regions={training.regionWeeks}
      />

      <WeightProgressCard checkIns={checkIns} today={today} onEdit={setSheetDate} />

      <RecoveryCard days={garminDays} today={today} />

      <TrainingChartCard
        strengthWeeks={training.strengthWeeks}
        runWeeks={training.runWeeks}
        plannedDays={PLANNED_STRENGTH_DAYS_PER_WEEK}
        thisWeek={{ strengthDays: overview.strengthDays.done, runKm: overview.runKm }}
      />

      <BodyCard checkIns={checkIns} today={today} />
      <WeekTicksCard overview={overview} today={today} />

      <WeighInSheet open={sheetDate !== null} onClose={() => setSheetDate(null)} date={sheetDate ?? undefined} />
    </Screen>
  )
}
