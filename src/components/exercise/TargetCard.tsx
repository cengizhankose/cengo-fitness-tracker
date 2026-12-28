import { Card } from '@/components/ui'
import { cx } from '@/components/ui/cx'
import { FoldRow } from '@/components/today/FoldRow'
import { nextTarget } from '@/lib/exerciseStats'
import type { ExerciseSummary } from '@/lib/exerciseStats'
import type { RecoveryLevel } from '@/types/userData'
import { placementLabel, targetHint, targetLoad, targetPrescription } from './exerciseView'
import type { PlanPlacement, UpcomingSession } from './exerciseView'

export interface TargetCardProps {
  /** From `targetSummary`: without the running session's own sets, so they never move the target. */
  summary: ExerciseSummary
  /** Plan sessions containing the exercise; empty for exercises outside the plan. */
  placements: readonly PlanPlacement[]
  /** The session the main target is for (see upcomingSession). */
  upcoming: UpcomingSession
  /** Recovery adjustment of that session: the running one's, or today's for a session today. */
  recovery?: RecoveryLevel
}

/**
 * "Sıradaki hedef": the target for the running or next planned session first (prescription,
 * load and the reason in one sentence), then folded the other plan sessions containing the
 * exercise with their own targets and weekdays.
 */
export function TargetCard({ summary, placements, upcoming, recovery }: TargetCardProps) {
  const main = upcoming.placement
  const target = nextTarget(main?.exercise, summary, { recovery })
  const load = targetLoad(target)
  const lowered = target.hint === 'deload' || target.hint === 'light'
  const where = main
    ? [main.session.title, upcoming.when].filter(Boolean).join(' · ')
    : upcoming.running
      ? 'Serbest antrenman · Sürüyor'
      : 'Planda yok'
  const others = placements.filter((p) => p !== main)

  return (
    <Card title="Sıradaki hedef" flush>
      <div className="flex flex-col gap-2 px-4 pt-1 pb-4">
        <p className="text-sm text-text-muted">{where}</p>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <span className="num text-num-sm">{targetPrescription(target, main?.exercise)}</span>
          {load && <span className="num text-num">{load}</span>}
        </div>
        <p className={cx('text-sm', lowered ? 'text-warning' : 'text-text-muted')}>{targetHint(target)}</p>
      </div>
      {others.length > 0 && (
        <FoldRow title="Diğer seanslar" aside={others.length} as="h3">
          <ul className="flex flex-col gap-3">
            {others.map((p) => {
              const t = nextTarget(p.exercise, summary)
              const otherLoad = targetLoad(t)
              return (
                <li key={p.session.id} className="flex flex-col gap-0.5">
                  <span className="text-sm text-text-muted">{placementLabel(p)}</span>
                  <span className="flex flex-wrap items-baseline justify-between gap-x-3 tabular-nums">
                    <span className="font-semibold">{targetPrescription(t, p.exercise)}</span>
                    {otherLoad && <span className="font-semibold">{otherLoad}</span>}
                  </span>
                </li>
              )
            })}
          </ul>
        </FoldRow>
      )}
    </Card>
  )
}
