import { useState } from 'react'
import { PhotoUpload } from '@/components/PhotoUpload'
import { Card, DateField, Sparkline } from '@/components/ui'
import { FoldRow } from '@/components/today/FoldRow'
import { formatDayMonth } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { metricSeries } from '@/lib/weight'
import type { CheckIn, IsoDate } from '@/types/userData'

export interface BodyCardProps {
  checkIns: Readonly<Record<IsoDate, CheckIn>>
  today: IsoDate
}

/** Folded by default: front/side photos for a chosen day and the waist trend. */
export function BodyCard({ checkIns, today }: BodyCardProps) {
  const [date, setDate] = useState<IsoDate>(today)
  const waist = metricSeries(checkIns, 'waistCm')
  const lastWaist = waist.at(-1)
  const record = checkIns[date]

  return (
    <Card flush>
      <FoldRow
        title="Fotoğraf ve bel"
        as="h2"
        aside={lastWaist ? `${formatNumber(lastWaist.value, 1)} cm · ${formatDayMonth(lastWaist.date)}` : undefined}
      >
        <div className="flex flex-col gap-4 pt-2">
          <DateField label="Fotoğraf tarihi" value={date} max={today} onChange={setDate} />
          <div className="grid grid-cols-2 gap-3">
            <PhotoUpload label="Ön" date={date} slot="front" photoKey={record?.frontPhotoKey} />
            <PhotoUpload label="Yan" date={date} slot="side" photoKey={record?.sidePhotoKey} />
          </div>
          {lastWaist ? (
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium text-text-muted">Bel · {formatDayMonth(lastWaist.date)}</span>
                <span className="num text-num">
                  {formatNumber(lastWaist.value, 1)}
                  <span className="ml-1 text-sm font-medium text-text-muted">cm</span>
                </span>
              </div>
              {waist.length >= 2 && (
                <Sparkline
                  values={waist.map((p) => p.value)}
                  label={`Bel ${waist.length} ölçüm: ${formatNumber(waist[0]!.value, 1)} → ${formatNumber(lastWaist.value, 1)} cm`}
                  width={140}
                  height={40}
                  tone="info"
                />
              )}
            </div>
          ) : (
            <p className="text-sm text-text-muted">Bel ölçüsünü Tartı gir ile ekleyebilirsin.</p>
          )}
        </div>
      </FoldRow>
    </Card>
  )
}
