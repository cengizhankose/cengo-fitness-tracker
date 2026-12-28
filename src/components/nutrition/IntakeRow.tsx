import { cx } from '@/components/ui/cx'
import { formatNumber } from '@/lib/format'
import { intakeLeft } from './intake'
import type { IntakeKind, IntakeLeft } from './intake'

const LEFT_TEXT: Record<IntakeLeft['state'], string> = {
  left: 'text-text-muted',
  over: 'text-warning',
  reached: 'text-success',
}

const FILL: Record<IntakeLeft['state'], string> = {
  left: 'bg-text-faint',
  over: 'bg-warning',
  reached: 'bg-success',
}

export interface IntakeRowProps {
  label: string
  /** Eaten today; undefined when no meal carried this value. */
  eaten: number | undefined
  target: number
  unit: string
  kind: IntakeKind
  /** Show what is left next to the label. Default true; off where it is already shown large. */
  showLeft?: boolean
}

/** One daily target as a row: label with what is left, "eaten / target unit" and a thin bar. */
export function IntakeRow({ label, eaten, target, unit, kind, showLeft = true }: IntakeRowProps) {
  const left = intakeLeft(eaten, target, kind)
  const valueText = `${eaten == null ? '—' : formatNumber(Math.round(eaten))} / ${formatNumber(target)} ${unit}`
  const pct = eaten == null || target <= 0 ? 0 : Math.min(100, Math.max(0, (eaten / target) * 100))
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span>
          <span className="font-medium text-text">{label}</span>
          {left && showLeft && <span className={LEFT_TEXT[left.state]}>{` · ${left.text}`}</span>}
        </span>
        <span className="num font-semibold">{valueText}</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={eaten == null ? undefined : Math.min(Math.max(Math.round(eaten), 0), target)}
        aria-valuetext={left ? `${valueText}, ${left.text}` : valueText}
        className="h-1.5 overflow-hidden rounded-full bg-raised"
      >
        <div className={cx('h-full rounded-full', FILL[left?.state ?? 'left'])} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
