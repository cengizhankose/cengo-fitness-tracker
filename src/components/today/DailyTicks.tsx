import { Badge, Card, CheckRow } from '@/components/ui'
import { CHECKLIST_META } from '@/lib/checklistMeta'
import { plan } from '@/lib/plan'
import { useStore } from '@/store'
import { useChecklistRecord } from '@/store/selectors'
import type { IsoDate } from '@/types/userData'
import { FoldRow } from './FoldRow'
import { CHECK_SHORT } from './todayModel'

export interface DailyTicksProps {
  date: IsoDate
}

/**
 * The three daily ticks of a date folded into one row, "Günlük · 2/3" with what is still open;
 * unfolds into the three checks. The workout tick shows when logging ticked it and stays toggleable.
 */
export function DailyTicks({ date }: DailyTicksProps) {
  const record = useChecklistRecord(date)
  const setChecklistItem = useStore((s) => s.setChecklistItem)
  const open = plan.dailyChecklist.filter((key) => record?.items[key] !== true)
  const done = plan.dailyChecklist.length - open.length

  return (
    <Card flush>
      <FoldRow
        title={
          <span className="whitespace-nowrap">
            Günlük <span className="tabular-nums text-text-muted">{`· ${done}/${plan.dailyChecklist.length}`}</span>
          </span>
        }
        aside={open.length === 0 ? 'Tamam' : open.map((key) => CHECK_SHORT[key]).join(', ')}
        body="flush"
      >
        <div className="flex flex-col px-1">
          {plan.dailyChecklist.map((key) => {
            const checked = record?.items[key] === true
            return (
              <CheckRow
                key={key}
                label={CHECKLIST_META[key].label}
                checked={checked}
                onChange={(value) => setChecklistItem(date, key, value)}
                trailing={
                  key === 'completedWorkout' && checked && record?.autoWorkout ? <Badge>Otomatik</Badge> : undefined
                }
              />
            )
          })}
        </div>
      </FoldRow>
    </Card>
  )
}
