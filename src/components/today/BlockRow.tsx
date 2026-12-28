import type { ReactNode } from 'react'
import { Check, ChevronRight } from 'lucide-react'
import { BLOCK_COLOR, BLOCK_ICON } from '@/lib/planMeta'
import { sessionById, sessionExercises } from '@/lib/plan'
import type { DayBlock, SessionId } from '@/types/plan'
import type { IsoDate } from '@/types/userData'
import { RUN_HR_RULE, runTargetLabel } from './todayModel'

export interface BlockRowProps {
  block: DayBlock
  date: IsoDate
  /** A matching activity is already logged for the day. */
  done?: boolean
  /** Opens a strength block's session (Saturday alternative). */
  onOpen?: (sessionId: SessionId) => void
}

/** "Yapıldı" in the success colour with a check: state as text, not a pill. */
function DoneMark() {
  return (
    <span className="flex shrink-0 items-center gap-1 text-sm font-semibold text-success">
      <Check size={16} aria-hidden />
      Yapıldı
    </span>
  )
}

/** Row body: icon, title and a wrapping detail line (the pulse rule must never be cut). */
function RowBody({ block, title, detail, done }: { block: DayBlock; title: string; detail?: string; done: boolean }) {
  const Icon = BLOCK_ICON[block.type]
  return (
    <>
      <Icon size={22} aria-hidden className="shrink-0" style={{ color: BLOCK_COLOR[block.type] }} />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-medium">{title}</span>
        {detail && <span className="block text-sm text-text-muted">{detail}</span>}
      </span>
      {done && <DoneMark />}
    </>
  )
}

const ROW = 'flex min-h-tap-lg w-full items-center gap-3 px-4 py-2.5 text-left'

/** Compact row for one planned block of the day: run (target + HR rule), football, or a strength alternative. */
export function BlockRow({ block, date, done = false, onOpen }: BlockRowProps) {
  let title: string
  let detail: string | undefined
  if (block.type === 'strength') {
    const session = sessionById(block.sessionId)
    if (!session) return null
    title = session.title
    detail = `${session.durationMin} dk · ${sessionExercises(session).length} hareket`
  } else if (block.type === 'run') {
    const target = runTargetLabel(block, date)
    title = target ? `${block.title} · ${target}` : block.title
    detail = RUN_HR_RULE
  } else {
    title = block.title
    detail = block.when
  }

  let row: ReactNode = (
    <div className={ROW}>
      <RowBody block={block} title={title} detail={detail} done={done} />
    </div>
  )
  if (block.type === 'strength' && onOpen) {
    row = (
      <button type="button" onClick={() => onOpen(block.sessionId)} className={`${ROW} transition-colors active:bg-raised`}>
        <RowBody block={block} title={title} detail={detail} done={done} />
        <ChevronRight size={20} aria-hidden className="-mr-1 shrink-0 text-text-faint" />
      </button>
    )
  }
  return row
}
