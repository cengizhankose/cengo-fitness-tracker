import type { ReactNode } from 'react'
import { Watch } from 'lucide-react'
import { Badge, Button, Card, TrendBadge } from '@/components/ui'
import type { Tone } from '@/components/ui'
import { FoldRow } from '@/components/today/FoldRow'
import { formatActivityDuration } from '@/lib/activities'
import { formatNumber } from '@/lib/format'
import { ASLEEP_BY, HRV_STATUS_TR, asleepByCount, weekAverage } from '@/lib/garminDaily'
import type { RecoveryMetric } from '@/lib/garminDaily'
import type { GarminDaily } from '@/types/garminDaily'
import type { IsoDate } from '@/types/userData'
import { MetricRow } from './MetricRow'
import { dayLabel, latestDay, sleepStagesText, sleepWindow, trainingStatusText, whole } from './recoveryView'

const HRV_STATUS_TONE: Readonly<Record<string, Tone>> = {
  BALANCED: 'success',
  UNBALANCED: 'warning',
  LOW: 'warning',
  POOR: 'danger',
}

export interface RecoveryCardProps {
  /** Every pulled Garmin day, any order. */
  days: readonly GarminDaily[]
  today: IsoDate
}

interface MainMetric {
  metric: RecoveryMetric
  label: string
  unit?: string
  format: (n: number) => string
  good: 'up' | 'down'
}

const MAIN: readonly MainMetric[] = [
  { metric: 'sleepMin', label: 'Uyku', format: formatActivityDuration, good: 'up' },
  { metric: 'hrvNightAvg', label: 'HRV', unit: 'ms', format: whole, good: 'up' },
  { metric: 'restingHr', label: 'Dinlenik nabız', unit: 'bpm', format: whole, good: 'down' },
  { metric: 'steps', label: 'Adım', format: whole, good: 'up' },
]

/** "Uyku" or "Uyku · dün": the label carries the day whenever the value is not today's. */
function labelWithDay(label: string, date: IsoDate, today: IsoDate): string {
  const when = dayLabel(date, today)
  return when ? `${label} · ${when}` : label
}

/**
 * Toparlanma: sleep, HRV, resting pulse and steps, each from the newest day that has it (dated
 * when that is not today) with its 7-day average and direction, the bedtime count, and folded
 * the other synced Garmin values (readiness, Body Battery, stress, sleep stages, VO2max).
 */
export function RecoveryCard({ days, today }: RecoveryCardProps) {
  const main = MAIN.flatMap((m) => {
    const day = latestDay(days, (d) => d[m.metric] != null)
    return day ? [{ ...m, day, value: day[m.metric]! }] : []
  })

  if (main.length === 0) {
    return (
      <Card title="Toparlanma">
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-text-muted">
            Garmin verisi gelince uyku, HRV, nabız ve adım burada görünür.
          </p>
          <Button to="/settings" variant="secondary" icon={Watch}>
            Eşitlemeyi aç
          </Button>
        </div>
      </Card>
    )
  }

  const newest = main.reduce((a, b) => (b.day.date > a.day.date ? b : a)).day.date
  const bedtime = asleepByCount(days, newest)
  const extras = extraRows(days, today)

  return (
    <Card title="Toparlanma" aside="Garmin" flush>
      <ul className="divide-y divide-border">
        {main.map(({ metric, label, unit, format, good, day, value }) => {
          const week = weekAverage(days, metric, day.date)
          const lines: ReactNode[] = []
          if (metric === 'sleepMin') {
            const detail = [day.sleepScore != null && `skor ${day.sleepScore}`, sleepWindow(day)]
              .filter(Boolean)
              .join(' · ')
            if (detail) lines.push(detail)
          }
          if (metric === 'hrvNightAvg' && day.hrvStatus && HRV_STATUS_TR[day.hrvStatus]) {
            lines.push(
              <Badge tone={HRV_STATUS_TONE[day.hrvStatus] ?? 'neutral'}>{HRV_STATUS_TR[day.hrvStatus]}</Badge>,
            )
          }
          if (week) {
            lines.push(
              <span className="inline-flex flex-wrap items-center gap-1.5 tabular-nums">
                7 gün ort. {format(week.avg)}
                {unit ? ` ${unit}` : ''}
                {week.direction && <TrendBadge trend={week.direction} good={good} />}
              </span>,
            )
          }
          return (
            <MetricRow
              key={metric}
              label={labelWithDay(label, day.date, today)}
              value={metric === 'sleepMin' ? <SleepDuration min={value} /> : format(value)}
              unit={unit}
              detail={
                lines.length > 0 ? (
                  <span className="flex flex-col items-start gap-1">
                    {lines.map((line, i) => (
                      <span key={i}>{line}</span>
                    ))}
                  </span>
                ) : undefined
              }
            />
          )
        })}
        {bedtime && (
          <MetricRow
            label={`${ASLEEP_BY}'dan önce uyku`}
            detail={`son ${bedtime.nights} kayıtlı gece`}
            value={`${bedtime.onTime}/${bedtime.nights}`}
            unit="gece"
          />
        )}
      </ul>
      {extras.length > 0 && (
        <FoldRow title="Diğer Garmin verileri" as="h3" body="flush">
          <ul className="divide-y divide-border">{extras}</ul>
        </FoldRow>
      )}
    </Card>
  )
}

/** "7 sa 12 dk" with the units in the small unit style. */
function SleepDuration({ min }: { min: number }) {
  const total = Math.round(min)
  const h = Math.floor(total / 60)
  const m = total % 60
  const unit = 'ml-0.5 text-sm font-medium text-text-muted'
  return (
    <>
      {h > 0 && (
        <>
          {h}
          <span className={unit}>sa</span>{' '}
        </>
      )}
      {(m > 0 || h === 0) && (
        <>
          {m}
          <span className={unit}>dk</span>
        </>
      )}
    </>
  )
}

/** Readiness, Body Battery, stress, sleep stages and VO2max: each from its newest day, dated unless today. */
function extraRows(days: readonly GarminDaily[], today: IsoDate): ReactNode[] {
  const rows: ReactNode[] = []
  const when = (date: IsoDate) => dayLabel(date, today)
  const joined = (...parts: (string | undefined)[]) => parts.filter(Boolean).join(' · ') || undefined

  const ready = latestDay(days, (d) => d.trainingReadiness != null)
  if (ready) {
    rows.push(
      <MetricRow
        key="readiness"
        label="Antrenman hazırlığı"
        detail={joined(
          trainingStatusText(ready.trainingStatus) && `durum: ${trainingStatusText(ready.trainingStatus)}`,
          when(ready.date),
        )}
        value={whole(ready.trainingReadiness!)}
        unit="/100"
      />,
    )
  }
  const battery = latestDay(days, (d) => d.bodyBatteryHigh != null || d.bodyBatteryLow != null)
  if (battery) {
    const { bodyBatteryLow: low, bodyBatteryHigh: high } = battery
    const span = low != null && high != null && low !== high
    rows.push(
      <MetricRow
        key="battery"
        label="Body Battery"
        detail={joined(span ? 'gün içi en düşük–en yüksek' : 'gün içi', when(battery.date))}
        value={span ? `${whole(low)}–${whole(high)}` : whole((high ?? low)!)}
      />,
    )
  }
  const stress = latestDay(days, (d) => d.avgStress != null)
  if (stress) {
    rows.push(
      <MetricRow
        key="stress"
        label="Stres"
        detail={joined('gün ortalaması', when(stress.date))}
        value={whole(stress.avgStress!)}
        unit="/100"
      />,
    )
  }
  const stages = latestDay(
    days,
    (d) => d.deepSleepMin != null || d.lightSleepMin != null || d.remSleepMin != null || d.awakeMin != null,
  )
  if (stages) {
    rows.push(
      <MetricRow
        key="stages"
        label={labelWithDay('Uyku evreleri', stages.date, today)}
        detail={sleepStagesText(stages)}
      />,
    )
  }
  const vo2 = latestDay(days, (d) => d.vo2max != null)
  if (vo2) {
    rows.push(
      <MetricRow
        key="vo2max"
        label="VO2max"
        detail={when(vo2.date)}
        value={formatNumber(vo2.vo2max!, 1)}
        unit="ml/kg/dk"
      />,
    )
  }
  return rows
}
