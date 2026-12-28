import { Check } from 'lucide-react'
import { Card } from '@/components/ui'
import { cx } from '@/components/ui/cx'
import { REGION_LABEL } from '@/lib/exerciseGroups'
import type { RegionWeek } from '@/lib/regionSets'

/** Accessible value: "6/8 set", "10/8 set · 2 fazla", "3 set · planda yok", "planda yok". */
function regionValueText({ done, planned }: RegionWeek): string {
  if (planned === 0) return done > 0 ? `${done} set · planda yok` : 'planda yok'
  if (done > planned) return `${done}/${planned} set · ${done - planned} fazla`
  return `${done}/${planned} set`
}

export interface WeekCardProps {
  /** Strength days this week against the plan's. */
  sessions: { done: number; planned: number }
  /** Strength days of last week, for context early in the week; undefined before any session. */
  lastWeekDone?: number
  regions: readonly RegionWeek[]
}

/**
 * Bu hafta: strength days done and the working sets per region against the plan's own numbers,
 * as compact aligned rows (name, thin bar, `5/8`) that read without the bar's colour.
 */
export function WeekCard({ sessions, lastWeekDone, regions }: WeekCardProps) {
  return (
    <Card
      title="Bu hafta"
      aside={
        <span className="font-semibold text-text tabular-nums">
          {sessions.done}/{sessions.planned} seans
        </span>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="flex justify-between gap-3 text-sm text-text-muted">
          <span>Çalışma setleri</span>
          <span>yapılan/plan</span>
        </p>
        <ul className="flex flex-col gap-2.5">
          {regions.map((week) => {
            const { region, done, planned } = week
            const reached = planned > 0 && done >= planned
            const pct = planned > 0 ? Math.min(100, (done / planned) * 100) : 0
            const label = REGION_LABEL[region]
            return (
              <li key={region} className="grid min-h-6 grid-cols-[4.75rem_minmax(0,1fr)_4rem] items-center gap-3">
                <span className="text-sm">{label}</span>
                {planned === 0 ? (
                  <span className="col-span-2 text-right text-sm text-text-muted tabular-nums">
                    {regionValueText(week)}
                  </span>
                ) : (
                  <>
                    <div
                      role="progressbar"
                      aria-label={label}
                      aria-valuemin={0}
                      aria-valuemax={planned}
                      aria-valuenow={Math.min(done, planned)}
                      aria-valuetext={regionValueText(week)}
                      className="h-1.5 overflow-hidden rounded-full bg-raised"
                    >
                      <div
                        className={cx('h-full rounded-full', reached ? 'bg-success' : 'bg-text-faint')}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span
                      aria-hidden
                      className={cx(
                        'flex items-center justify-end gap-1 text-sm font-semibold tabular-nums',
                        reached && 'text-success',
                      )}
                    >
                      {reached && <Check size={14} aria-hidden />}
                      {done}/{planned}
                    </span>
                  </>
                )}
              </li>
            )
          })}
        </ul>
        <p className="text-sm text-text-muted tabular-nums">
          {lastWeekDone == null
            ? "İlk seansı Bugün'den başlatınca setler burada dolar."
            : `Geçen hafta ${lastWeekDone}/${sessions.planned} seans`}
        </p>
      </div>
    </Card>
  )
}
