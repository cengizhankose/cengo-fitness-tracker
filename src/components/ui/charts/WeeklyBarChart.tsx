import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Label,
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

export interface BarPoint {
  /** Monday of the week. */
  weekStart: IsoDate
  value: number
}

export interface WeeklyBarChartProps {
  data: readonly BarPoint[]
  /** Accessible summary of what the chart shows. */
  summary: string
  /** Series name shown in the tooltip. */
  seriesLabel: string
  unit?: string
  /** Weekly target: drawn as a dashed line; bars that reach it use the tone colour. */
  target?: number
  targetLabel?: string
  /** Default 'success'. */
  tone?: Tone
  /** Default 180. */
  height?: number
}

/** Bar width cap, so a single week draws as one bar instead of filling the plot. */
const MAX_BAR_PX = 32

/** Bare weekly bar chart (no card around it) with an optional target line; Turkish week ticks. */
export function WeeklyBarChart({
  data,
  summary,
  seriesLabel,
  unit,
  target,
  targetLabel,
  tone = 'success',
  height = DEFAULT_CHART_HEIGHT,
}: WeeklyBarChartProps) {
  const color = TONE_COLOR[tone]
  const top = Math.max(target ?? 0, ...data.map((d) => d.value))

  return (
    <div role="img" aria-label={summary} className="-mx-2">
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data as BarPoint[]} margin={CHART_MARGIN}>
          <CartesianGrid stroke={AXIS_STROKE} strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="weekStart"
            tickFormatter={formatTickDate}
            tick={AXIS_TICK}
            stroke={AXIS_STROKE}
            interval="preserveStartEnd"
            minTickGap={16}
          />
          <YAxis
            tick={AXIS_TICK}
            stroke={AXIS_STROKE}
            width={Y_AXIS_WIDTH}
            allowDecimals={false}
            domain={[0, Math.max(1, Math.ceil(top * 1.15))]}
          />
          <Tooltip content={<ChartTooltip unit={unit} />} cursor={{ fill: 'var(--color-raised)', fillOpacity: 0.6 }} />
          {target != null && (
            <ReferenceLine y={target} stroke="var(--color-text-muted)" strokeDasharray="4 4">
              {targetLabel && (
                <Label
                  value={targetLabel}
                  position="insideTopRight"
                  fill="var(--color-text-muted)"
                  fontSize={CHART_FONT_PX}
                />
              )}
            </ReferenceLine>
          )}
          <Bar dataKey="value" name={seriesLabel} radius={[6, 6, 0, 0]} maxBarSize={MAX_BAR_PX} isAnimationActive={false}>
            {data.map((d) => (
              <Cell
                key={d.weekStart}
                fill={target == null || d.value >= target ? color : 'var(--color-border-strong)'}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
