import type { ReactNode } from 'react'

export interface MetricRowProps {
  label: ReactNode
  /** Muted line(s) under the label: date, average, trend. */
  detail?: ReactNode
  /** Right-aligned number; never truncated. */
  value?: ReactNode
  unit?: string
}

/** One measured value as a list row: label and details left, the number right. Use inside a `<ul>`. */
export function MetricRow({ label, detail, value, unit }: MetricRowProps) {
  return (
    <li className="flex items-start justify-between gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-base">{label}</span>
        {detail != null && <span className="text-sm text-text-muted">{detail}</span>}
      </div>
      {value != null && (
        <span className="shrink-0 text-right whitespace-nowrap">
          <span className="num text-xl">{value}</span>
          {unit && <span className="ml-1 text-sm font-medium text-text-muted">{unit}</span>}
        </span>
      )}
    </li>
  )
}
