import {
  CartesianGrid,
  Label,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { IsoDate } from '@/types/userData'
import { TONE_COLOR } from '../tones'
import type { Tone } from '../tones'
import { ChartTooltip } from './ChartTooltip'
import {
  AXIS_STROKE,
  AXIS_TICK,
  CHART_FONT_PX,
  CHART_MARGIN,
  DEFAULT_CHART_HEIGHT,
  Y_AXIS_WIDTH,
  formatTickDate,
} from './chartFormat'

export interface LinePoint {
  date: IsoDate
  /** null = no value that day (the line joins the neighbouring points). */
  value: number | null
  /** Second series, e.g. a weekly average. */
  value2?: number | null
}

export interface GoalBand {
  low: number
  high: number
  label?: string
}

export interface GoalLine {
  value: number
  label?: string
}

export interface DateLineChartProps {
  data: readonly LinePoint[]
  /** Accessible summary of what the chart shows, e.g. "Kilo: 92,7 → 91,8 kg, 10 tartı." */
  summary: string
  /** Series name shown in the tooltip. */
  seriesLabel: string
  /** Enables the second series (`value2`). */
  series2Label?: string
  unit?: string
  /** Default 'neutral'. */
  tone?: Tone
  goalBand?: GoalBand
  goalLine?: GoalLine
  /** Y range; default the data (and goal) bounds ± 1. */
  domain?: [number, number]
  /** Default 180. */
  height?: number
}

function defaultDomain(data: readonly LinePoint[], goalBand?: GoalBand, goalLine?: GoalLine): [number, number] {
  const bounds: number[] = []
  for (const p of data) {
    if (p.value != null) bounds.push(p.value)
    if (p.value2 != null) bounds.push(p.value2)
  }
  if (goalBand) bounds.push(goalBand.low, goalBand.high)
  if (goalLine) bounds.push(goalLine.value)
  if (bounds.length === 0) return [0, 1]
  return [Math.floor(Math.min(...bounds) - 1), Math.ceil(Math.max(...bounds) + 1)]
}

/**
 * Bare date-series line chart (no card around it): straight segments between the recorded
 * points, so nothing is drawn that was not measured; optional second series and goal band/line.
 * Callers decide when there is enough data to draw (at least two dated points).
 */
export function DateLineChart({
  data,
  summary,
  seriesLabel,
  series2Label,
  unit,
  tone = 'neutral',
  goalBand,
  goalLine,
  domain,
  height = DEFAULT_CHART_HEIGHT,
}: DateLineChartProps) {
  const color = TONE_COLOR[tone]
  const dots = data.length <= 24

  return (
    <div role="img" aria-label={summary} className="-mx-2">
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data as LinePoint[]} margin={CHART_MARGIN}>
          <CartesianGrid stroke={AXIS_STROKE} strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={formatTickDate}
            tick={AXIS_TICK}
            stroke={AXIS_STROKE}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis
            tick={AXIS_TICK}
            stroke={AXIS_STROKE}
            width={Y_AXIS_WIDTH}
            allowDecimals={false}
            domain={domain ?? defaultDomain(data, goalBand, goalLine)}
          />
          {goalBand && (
            <ReferenceArea
              y1={goalBand.low}
              y2={goalBand.high}
              fill="var(--color-success)"
              fillOpacity={0.12}
              ifOverflow="extendDomain"
            >
              {goalBand.label && (
                <Label
                  value={goalBand.label}
                  position="insideTopLeft"
                  fill="var(--color-success)"
                  fontSize={CHART_FONT_PX}
                />
              )}
            </ReferenceArea>
          )}
          {goalLine && (
            <ReferenceLine
              y={goalLine.value}
              stroke="var(--color-success)"
              strokeDasharray="4 4"
              ifOverflow="extendDomain"
            >
              {goalLine.label && (
                <Label
                  value={goalLine.label}
                  position="insideBottomRight"
                  fill="var(--color-success)"
                  fontSize={CHART_FONT_PX}
                />
              )}
            </ReferenceLine>
          )}
          <Tooltip content={<ChartTooltip unit={unit} />} cursor={{ stroke: 'var(--color-border-strong)' }} />
          {series2Label && (
            <Line
              type="linear"
              dataKey="value2"
              name={series2Label}
              stroke="var(--color-text-faint)"
              strokeWidth={2}
              strokeDasharray="5 4"
              dot={false}
              connectNulls
              isAnimationActive={false}
            />
          )}
          <Line
            type="linear"
            dataKey="value"
            name={seriesLabel}
            stroke={color}
            strokeWidth={2.5}
            dot={dots ? { r: 3, fill: color, strokeWidth: 0 } : false}
            activeDot={{ r: 5 }}
            connectNulls
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
