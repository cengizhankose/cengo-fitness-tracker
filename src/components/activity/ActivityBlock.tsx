import { useId } from 'react'
import { SPORT_COLOR, SPORT_ICON, SPORT_LABEL } from '@/lib/activitiesMeta'
import type { Activity } from '@/types/activities'
import { ActivityDetails } from './ActivityDetails'
import { activityStats, hasActivityDetail } from './activityDetail'

/**
 * A Garmin activity laid flat inside a surface (no card of its own): name, the coach comment
 * first (the most useful text), then the numbers and every synced detail.
 */
export function ActivityBlock({ activity }: { activity: Activity }) {
  const titleId = useId()
  const Icon = SPORT_ICON[activity.sportGroup]
  const time = activity.startTimeLocal.slice(11, 16)
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3">
      <h4 id={titleId} className="flex items-start gap-2 text-base font-semibold">
        <Icon size={18} aria-hidden className="mt-0.5 shrink-0" style={{ color: SPORT_COLOR[activity.sportGroup] }} />
        <span className="min-w-0 flex-1 break-words">{activity.name}</span>
        <span className="num shrink-0 text-sm font-normal text-text-muted">
          {SPORT_LABEL[activity.sportGroup]}
          {time && ` · ${time}`}
        </span>
      </h4>
      {activity.comment && (
        <div className="flex flex-col gap-1">
          <p className="text-xs font-semibold text-text-muted">Koç yorumu</p>
          <p className="text-base">{activity.comment}</p>
        </div>
      )}
      <dl className="flex flex-wrap gap-x-5 gap-y-3">
        {activityStats(activity).map((s) => (
          <div key={s.label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs font-medium text-text-muted">{s.label}</dt>
            <dd className="num text-num-sm whitespace-nowrap">{s.value}</dd>
          </div>
        ))}
      </dl>
      {hasActivityDetail(activity) && <ActivityDetails activity={activity} />}
    </section>
  )
}
