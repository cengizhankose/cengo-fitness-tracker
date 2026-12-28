// Imports recharts via the chart kit — only the lazily loaded İlerleme route may import this file.
import { useState } from 'react'
import { Card, SegmentedControl } from '@/components/ui'
import { WeeklyBarChart } from '@/components/ui/charts'
import { formatNumber } from '@/lib/format'
import type { WeeklyAgg } from '@/lib/week'

type Series = 'strength' | 'run'

const OPTIONS = [
  { value: 'strength', label: 'Güç günleri' },
  { value: 'run', label: 'Koşu km' },
] as const

export interface TrainingChartCardProps {
  /** Strength days per week (see recentWeeks). */
  strengthWeeks: readonly WeeklyAgg[]
  /** Run km per week (see recentWeeks). */
  runWeeks: readonly WeeklyAgg[]
  /** Strength days the plan asks for per week. */
  plannedDays: number
  /** This week's strength days and run km, for the header. */
  thisWeek: { strengthDays: number; runKm: number }
}

/** One weekly chart with a switch between strength days (against the plan) and run km. */
export function TrainingChartCard({ strengthWeeks, runWeeks, plannedDays, thisWeek }: TrainingChartCardProps) {
  const [series, setSeries] = useState<Series>('strength')
  const strength = series === 'strength'
  const data = strength ? strengthWeeks : runWeeks
  const aside = strength
    ? `bu hafta ${thisWeek.strengthDays}/${plannedDays} gün`
    : `bu hafta ${formatNumber(thisWeek.runKm, 1)} km`
  const last = data.at(-1)

  return (
    <Card title="Haftalar" aside={<span className="tabular-nums">{aside}</span>}>
      <div className="flex flex-col gap-3">
        <SegmentedControl label="Grafik" options={OPTIONS} value={series} onChange={setSeries} />
        {data.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-muted">
            {strength
              ? 'İlk seansı kaydedince haftalık gün sayısı burada çıkar.'
              : 'Koşu kaydı ya da Garmin koşusu gelince haftalık km burada çıkar.'}
          </p>
        ) : strength ? (
          <WeeklyBarChart
            data={data}
            summary={`Güç günleri: bu hafta ${last!.value}, hedef ${plannedDays}, ${data.length} hafta.`}
            seriesLabel="Antrenman günü"
            unit="gün"
            target={plannedDays}
            targetLabel={`hedef ${plannedDays}`}
            height={160}
          />
        ) : (
          <WeeklyBarChart
            data={data}
            summary={`Koşu: bu hafta ${formatNumber(last!.value, 1)} km, ${data.length} hafta.`}
            seriesLabel="Mesafe"
            unit="km"
            tone="run"
            height={160}
          />
        )}
      </div>
    </Card>
  )
}
