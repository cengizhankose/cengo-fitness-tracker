import { Card, ProgressBar } from '@/components/ui'
import { REGION_LABEL } from '@/lib/exerciseGroups'
import type { RegionWeek } from '@/lib/regionSets'

/** "6/8 set", "10/8 set · 2 fazla", "3 set · planda yok": readable without the bar's colour. */
function regionSetsText({ done, planned }: RegionWeek): string {
  if (planned === 0) return `${done} set · planda yok`
  if (done > planned) return `${done}/${planned} set · ${done - planned} fazla`
  return `${done}/${planned} set`
}

/** This week's working sets per body region against the plan's own weekly sets. */
export function RegionSetsCard({ weeks }: { weeks: RegionWeek[] }) {
  return (
    <Card title="Bölgelere göre set" aside="bu hafta · plana göre">
      <ul className="flex flex-col gap-4">
        {weeks.map((week) => (
          <li key={week.region}>
            <ProgressBar
              label={REGION_LABEL[week.region]}
              value={Math.min(week.done, week.planned)}
              max={week.planned}
              valueText={regionSetsText(week)}
              tone={week.planned > 0 && week.done >= week.planned ? 'success' : 'neutral'}
            />
          </li>
        ))}
      </ul>
    </Card>
  )
}
