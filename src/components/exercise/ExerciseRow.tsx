import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, Trophy } from 'lucide-react'
import { Badge, ListRow } from '@/components/ui'
import type { ExerciseSummary } from '@/lib/exerciseStats'
import { formatIncreaseBy, lastTopSetLine } from './exerciseView'
import type { RowDecision } from './exerciseView'

export interface ExerciseRowProps {
  summary: ExerciseSummary
  /** What the next target asks for, when it changes a decision. */
  decision?: RowDecision
}

/**
 * Catalog row: the name (wraps, never cut), the last top set with its date, and a badge only
 * when it changes what to do next: raise, 10% lighter, or a record on the last day. The whole
 * row opens the detail.
 */
export function ExerciseRow({ summary, decision }: ExerciseRowProps) {
  let badge: ReactNode
  if (decision?.kind === 'lighter') {
    badge = (
      <Badge tone="warning" icon={ArrowDown}>
        {decision.text}
      </Badge>
    )
  } else if (decision?.kind === 'raise') {
    badge = (
      <Badge tone="success" icon={ArrowUp}>
        Artır {formatIncreaseBy(decision.target)}
      </Badge>
    )
  } else if (decision?.kind === 'record') {
    badge = (
      <Badge tone="success" icon={Trophy}>
        Rekor
      </Badge>
    )
  }

  return (
    <ListRow
      wrap
      to={`/exercises/${encodeURIComponent(summary.exerciseName)}`}
      title={summary.exerciseName}
      subtitle={<span className="tabular-nums">{lastTopSetLine(summary)}</span>}
      trailing={badge}
    />
  )
}
