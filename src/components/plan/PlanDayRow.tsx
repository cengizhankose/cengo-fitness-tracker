import { useId } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { cx } from '@/components/ui/cx'
import { DAY_LABEL_TR, DAY_SHORT_TR, formatDayMonth } from '@/lib/dates'
import { BLOCK_COLOR, BLOCK_ICON } from '@/lib/planMeta'
import type { WeekDayOverview } from '@/lib/week'
import type { DayBlock, Range, SessionId } from '@/types/plan'
import { blockDone, describeBlock } from './blockText'

export interface PlanDayRowProps {
  day: WeekDayOverview
  isToday: boolean
  /** This week's Sunday long-run target. */
  longRunTargetKm: number | Range
  /** Opens the session sheet of a strength block. */
  onOpenSession: (id: SessionId) => void
}

/**
 * One weekday as a divided row of the week: day and date on the left, then every planned block
 * on its own line with its duration and done state. Strength lines open their session.
 */
export function PlanDayRow({ day, isToday, longRunTargetKm, onOpenSession }: PlanDayRowProps) {
  const labelId = useId()
  const allOptional = day.blocks.length > 0 && day.blocks.every((b) => b.optional)
  return (
    <li
      aria-labelledby={labelId}
      aria-current={isToday ? 'date' : undefined}
      className="flex gap-3 px-4 py-3"
    >
      <h3 id={labelId} className="flex w-14 shrink-0 flex-col pt-2.5 leading-tight">
        <span className={cx('text-base', isToday ? 'font-bold' : 'font-semibold')}>
          <span aria-hidden>{DAY_SHORT_TR[day.dayName]}</span>
          <span className="sr-only">{DAY_LABEL_TR[day.dayName]}</span>
        </span>{' '}
        <span className="num text-sm text-text-muted">{formatDayMonth(day.date)}</span>
        {isToday && <span className="text-sm font-bold"> Bugün</span>}
      </h3>
      <div className="flex min-w-0 flex-1 flex-col">
        {day.blocks.length === 0 && <p className="flex min-h-tap items-center text-base text-text-muted">Dinlenme</p>}
        {allOptional && <p className="pt-2.5 text-sm text-text-muted">İsteğe bağlı · birini seç ya da dinlen</p>}
        {day.blocks.map((block, i) => (
          <BlockLine
            key={i}
            block={block}
            done={blockDone(day, block)}
            optionalNote={block.optional === true && !allOptional}
            longRunTargetKm={longRunTargetKm}
            onOpenSession={onOpenSession}
          />
        ))}
      </div>
    </li>
  )
}

function BlockLine({
  block,
  done,
  optionalNote,
  longRunTargetKm,
  onOpenSession,
}: {
  block: DayBlock
  done: boolean
  optionalNote: boolean
  longRunTargetKm: number | Range
  onOpenSession: (id: SessionId) => void
}) {
  const { title, detail } = describeBlock(block, longRunTargetKm)
  const Icon = BLOCK_ICON[block.type]
  const body = (
    <>
      <Icon size={18} aria-hidden className="shrink-0" style={{ color: BLOCK_COLOR[block.type] }} />
      <span className="min-w-0 flex-1">
        <span className="text-base font-medium break-words">{title}</span>
        {detail && (
          <>
            {' '}
            <span className="num text-sm whitespace-nowrap text-text-muted">{detail}</span>
          </>
        )}
        {optionalNote && <span className="text-sm text-text-muted"> · isteğe bağlı</span>}
      </span>
      {done && (
        <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-success">
          <Check size={16} aria-hidden />
          Yapıldı
        </span>
      )}
    </>
  )
  if (block.type === 'strength') {
    return (
      <button
        type="button"
        onClick={() => onOpenSession(block.sessionId)}
        className="-mx-2 flex min-h-tap items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors active:bg-border"
      >
        {body}
        <ChevronRight size={18} aria-hidden className="shrink-0 text-text-faint" />
      </button>
    )
  }
  return <div className="flex min-h-tap items-center gap-2 py-1.5">{body}</div>
}
