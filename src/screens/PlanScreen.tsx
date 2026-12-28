import { useId, useMemo, useState } from 'react'
import { ChevronDown, Utensils } from 'lucide-react'
import { Card, ListRow, Screen } from '@/components/ui'
import { cx } from '@/components/ui/cx'
import { PlanDayRow } from '@/components/plan/PlanDayRow'
import { SessionSheet } from '@/components/plan/SessionSheet'
import { formatDayMonth, toLocalISODate } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { plan } from '@/lib/plan'
import { weekOverview } from '@/lib/week'
import { useActivitiesStore } from '@/store/activities'
import { useChecklist, useRunLog, useStrengthLog } from '@/store/selectors'
import type { SessionId } from '@/types/plan'
import type { IsoDate } from '@/types/userData'

/** The plan week: what is done, the seven days as one list, folded rules and the nutrition link. */
export function PlanScreen() {
  const today = toLocalISODate()
  const strengthLog = useStrengthLog()
  const runLog = useRunLog()
  const checklist = useChecklist()
  const activityMap = useActivitiesStore((s) => s.activities)
  const [openSession, setOpenSession] = useState<{ id: SessionId; date: IsoDate }>()
  const [rulesOpen, setRulesOpen] = useState(false)
  const rulesId = useId()

  const overview = useMemo(
    () =>
      weekOverview(today, {
        strengthLog,
        runLog,
        activities: Object.values(activityMap),
        checklist,
      }),
    [today, strengthLog, runLog, activityMap, checklist],
  )

  const { caloriesKcal, proteinG } = plan.nutrition.targets
  const { done, planned } = overview.strengthDays

  return (
    <Screen
      title="Plan"
      titleSize="lg"
      subtitle={`Hafta ${overview.planWeek} · ${formatDayMonth(overview.weekStart)} – ${formatDayMonth(overview.weekEnd)}`}
    >
      <p className="num px-1 text-base">
        Bu hafta <span className="font-semibold">{done}/{planned} seans</span>
        <span className="text-text-muted"> · {formatNumber(overview.runKm)} km koşu</span>
      </p>

      <ol aria-label="Günler" className="divide-y divide-border overflow-hidden rounded-lg bg-card">
        {overview.days.map((day) => (
          <PlanDayRow
            key={day.date}
            day={day}
            isToday={day.date === today}
            longRunTargetKm={overview.longRunTargetKm}
            onOpenSession={(id) => setOpenSession({ id, date: day.date })}
          />
        ))}
      </ol>

      <Card flush>
        <div>
          <button
            type="button"
            aria-expanded={rulesOpen}
            aria-controls={rulesId}
            onClick={() => setRulesOpen((v) => !v)}
            className="flex min-h-tap-lg w-full items-center gap-3 px-4 py-2.5 text-left transition-colors active:bg-raised"
          >
            <span className="min-w-0 flex-1 text-base font-medium">Kurallar</span>
            <ChevronDown
              size={20}
              aria-hidden
              className={cx('shrink-0 text-text-faint transition-transform motion-reduce:transition-none', rulesOpen && 'rotate-180')}
            />
          </button>
          {rulesOpen && (
            <ul id={rulesId} className="flex list-disc flex-col gap-2 pr-4 pb-4 pl-9 text-sm marker:text-text-faint">
              {plan.sessionRules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
              <li>{plan.runRule.text}</li>
            </ul>
          )}
        </div>
        <ListRow
          to="/nutrition"
          leading={<Utensils size={20} aria-hidden className="text-text-muted" />}
          title="Beslenme ve takviye"
          subtitle={
            <span className="num">
              {formatNumber(caloriesKcal)} kcal · {formatNumber(proteinG)} g protein
            </span>
          }
        />
      </Card>

      <SessionSheet sessionId={openSession?.id} date={openSession?.date} onClose={() => setOpenSession(undefined)} />
    </Screen>
  )
}
