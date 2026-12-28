import { useMemo, useState } from 'react'
import { Scale } from 'lucide-react'
import { Button, Card } from '@/components/ui'
import { WeighInSheet } from '@/components/progress/WeighInSheet'
import { formatShortDate } from '@/lib/dates'
import { formatNumber, kg } from '@/lib/format'
import { plan } from '@/lib/plan'
import { latestWeight } from '@/lib/weight'
import { useCheckIns } from '@/store/selectors'
import type { IsoDate } from '@/types/userData'

export interface WeightCardProps {
  today: IsoDate
}

/** One row: the latest weigh-in with its date (or the start weight before the first) and "Tartı gir". */
export function WeightCard({ today }: WeightCardProps) {
  const checkIns = useCheckIns()
  const [open, setOpen] = useState(false)
  const latest = useMemo(() => latestWeight(checkIns), [checkIns])

  return (
    <>
      <Card flush>
        <div className="flex min-h-tap-lg w-full items-center gap-3 px-4 py-2">
          <Scale size={22} aria-hidden className="shrink-0 text-text-faint" />
          <h2 className="min-w-0 flex-1">
            {latest ? (
              <>
                <span className="block text-sm text-text-muted">
                  {`Son tartı · ${latest.date === today ? 'Bugün' : formatShortDate(latest.date)}`}
                </span>
                <span className="num block text-num-sm">
                  {formatNumber(latest.value, 2)} <span className="text-sm font-medium text-text-muted">kg</span>
                </span>
              </>
            ) : (
              <>
                <span className="block text-base font-medium">Henüz tartı yok</span>
                <span className="block text-sm text-text-muted">{`Başlangıç ${kg(plan.goal.startKg)}`}</span>
              </>
            )}
          </h2>
          <Button variant="secondary" className="shrink-0" onClick={() => setOpen(true)}>
            Tartı gir
          </Button>
        </div>
      </Card>
      <WeighInSheet open={open} onClose={() => setOpen(false)} date={today} />
    </>
  )
}
