import { useState } from 'react'
import { Button, Card, ListRow } from '@/components/ui'
import { formatShortDate } from '@/lib/dates'
import type { ExerciseDay } from '@/lib/exerciseStats'
import { compactSets, formatVolume } from './exerciseView'

/** Days listed before "Tümünü göster". */
const SHOWN = 8

export interface ExerciseHistoryListProps {
  /** Newest first. */
  days: readonly ExerciseDay[]
}

/** One compact dated row per training day (sets, effort, volume); a row opens that day in Geçmiş. */
export function ExerciseHistoryList({ days }: ExerciseHistoryListProps) {
  const [all, setAll] = useState(false)
  const shown = all ? days : days.slice(0, SHOWN)
  return (
    <Card title="Geçmiş" aside={`${days.length} gün`} flush>
      <ol className="divide-y divide-border" aria-label="Antrenman günleri">
        {shown.map((day) => {
          const { sets, effort } = compactSets(day)
          return (
            <li key={day.date}>
              <ListRow
                wrap
                to={`/history?date=${day.date}`}
                title={formatShortDate(day.date)}
                subtitle={
                  <>
                    <span className="block text-text tabular-nums">{sets}</span>
                    {effort && <span className="block tabular-nums">{effort}</span>}
                  </>
                }
                trailing={
                  day.workingSets.length > 0 ? (
                    <span className="text-sm text-text-muted tabular-nums">{formatVolume(day)}</span>
                  ) : undefined
                }
              />
            </li>
          )
        })}
      </ol>
      {days.length > SHOWN && (
        <div className="px-4 py-2">
          <Button variant="ghost" fullWidth aria-expanded={all} onClick={() => setAll((a) => !a)}>
            {all ? 'Daha az göster' : `Tümünü göster (${days.length})`}
          </Button>
        </div>
      )}
    </Card>
  )
}
