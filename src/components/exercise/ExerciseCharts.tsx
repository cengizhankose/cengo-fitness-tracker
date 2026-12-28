// Imports recharts via the chart kit — only the lazily loaded detail route may import this file.
import { useState } from 'react'
import { Card, SegmentedControl } from '@/components/ui'
import { DateLineChart } from '@/components/ui/charts'
import type { LinePoint } from '@/components/ui/charts'
import { formatDayMonth } from '@/lib/dates'
import { EASY_RPE } from '@/lib/exerciseStats'
import type { ExerciseSummary } from '@/lib/exerciseStats'
import { formatNumber } from '@/lib/format'
import { dayMetric, metricFor, trainingDaysOldestFirst } from './exerciseView'

type Series = 'load' | 'rpe'

export interface ExerciseChartsProps {
  summary: ExerciseSummary
}

/**
 * One chart card with a switch between the top-set load (reps/seconds for non-kg units) and
 * its effort. A series with one point, or the same value every day, is told in a sentence
 * instead of drawing a flat or single-dot chart.
 */
export function ExerciseCharts({ summary }: ExerciseChartsProps) {
  const [series, setSeries] = useState<Series>('load')
  const metric = metricFor(summary.unit)
  const days = trainingDaysOldestFirst(summary)
  const loadPoints: LinePoint[] = days.flatMap((d) => {
    const value = dayMetric(d)
    return value != null ? [{ date: d.date, value }] : []
  })
  const rpePoints: LinePoint[] = days.flatMap((d) => (d.topRpe != null ? [{ date: d.date, value: d.topRpe }] : []))
  if (loadPoints.length === 0) return null

  const load = series === 'load'
  const points = load ? loadPoints : rpePoints
  const unit = load ? metric.unit : undefined
  const show = (n: number) => (load ? `${formatNumber(n, 2)} ${metric.unit}` : `RPE ${formatNumber(n)}`)
  const values = points.map((p) => p.value!)
  const first = points[0]
  const last = points.at(-1)

  let sentence: string | undefined
  if (!first || !last) {
    sentence = 'Henüz efor (RPE) kaydı yok. Seti kaydederken RPE seçersen burada çıkar.'
  } else if (points.length === 1) {
    sentence = `Tek kayıt var: ${show(last.value!)} (${formatDayMonth(last.date)}). Grafik ikinci antrenman gününden sonra çıkar.`
  } else if (values.every((v) => v === values[0])) {
    sentence = `${points.length} antrenman gününün hepsinde ${show(last.value!)} (${formatDayMonth(first.date)} – ${formatDayMonth(last.date)}).`
  }

  return (
    <Card title="Gelişim">
      <div className="flex flex-col gap-3">
        <SegmentedControl
          label="Grafik"
          options={[
            { value: 'load', label: metric.title },
            { value: 'rpe', label: 'Efor (RPE)' },
          ]}
          value={series}
          onChange={setSeries}
        />
        {sentence ? (
          <p className="py-4 text-sm text-text-muted">{sentence}</p>
        ) : (
          <DateLineChart
            data={points}
            summary={`${load ? metric.series : 'RPE'}: ${show(first!.value!)} → ${show(last!.value!)}, ${points.length} gün.`}
            seriesLabel={load ? metric.series : 'RPE'}
            unit={unit}
            tone={load ? 'info' : 'warning'}
            goalLine={load ? undefined : { value: EASY_RPE, label: `${EASY_RPE} ve altı: artır` }}
            height={load ? 180 : 140}
          />
        )}
      </div>
    </Card>
  )
}
