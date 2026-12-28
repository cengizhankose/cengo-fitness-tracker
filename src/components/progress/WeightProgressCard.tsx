// Imports recharts via the chart kit — only the lazily loaded İlerleme route may import this file.
import { CircleAlert, CircleCheck, Trophy } from 'lucide-react'
import { Badge, Card, ListRow, ProgressBar, TrendBadge } from '@/components/ui'
import { DateLineChart } from '@/components/ui/charts'
import { FoldRow } from '@/components/today/FoldRow'
import { diffDays, formatDayMonth, formatShortDate, mondayOf, parseLocalISODate } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { plan } from '@/lib/plan'
import {
  goalProgress,
  weeklyAverages,
  weeklyChangeKg,
  weightBand,
  weightChartDomain,
  weightSeries,
} from '@/lib/weight'
import type { CheckIn, IsoDate } from '@/types/userData'
import { MetricRow } from './MetricRow'

/** Mornings per week the plan asks for. */
export const WEIGH_INS_PER_WEEK = 3

const CREATINE_NOTE = plan.supplements.items.find((s) => s.name.startsWith('Kreatin'))?.note

const kgText = (n: number) => formatNumber(n, 1)

/** "bugün", "dün", "5 gün önce", "6 hafta önce". */
function ago(date: IsoDate, today: IsoDate): string {
  const days = diffDays(today, date)
  if (days <= 0) return 'bugün'
  if (days === 1) return 'dün'
  if (days < 14) return `${days} gün önce`
  return `${Math.floor(days / 7)} hafta önce`
}

export interface WeightProgressCardProps {
  checkIns: Readonly<Record<IsoDate, CheckIn>>
  today: IsoDate
  /** Opens the weigh-in sheet on a day. */
  onEdit: (date: IsoDate) => void
}

/**
 * Kilo: the last weigh-in with its date (never called "now"), this week's mornings, the weekly
 * change, the goal as one range with the distance done and left, the chart from two weigh-ins
 * on, and folded every weigh-in for editing.
 */
export function WeightProgressCard({ checkIns, today, onEdit }: WeightProgressCardProps) {
  const series = weightSeries(checkIns)
  const weeks = weeklyAverages(checkIns)
  const { goal } = plan
  const progress = goalProgress(goal, checkIns, today)
  const latest = series.at(-1)
  const weekStart = mondayOf(today)
  const thisWeek = series.filter((p) => p.date >= weekStart)
  const lastWeek = weeks.at(-1)
  const prevWeek = weeks.at(-2)
  const changeKg = weeklyChangeKg(checkIns)
  const deadline = parseLocalISODate(goal.milestoneDate).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
  const range = `${kgText(goal.milestoneKg.min)}–${kgText(goal.milestoneKg.max)}`

  return (
    <Card title="Kilo" aside={`haftada ${WEIGH_INS_PER_WEEK} sabah`} flush>
      <ul className="divide-y divide-border">
        {latest ? (
          <MetricRow
            label="Son tartı"
            detail={`${formatShortDate(latest.date)} · ${ago(latest.date, today)}`}
            value={kgText(latest.value)}
            unit="kg"
          />
        ) : (
          <li className="px-4 py-3">
            <p className="text-base">Henüz tartı yok</p>
            <p className="text-sm text-text-muted">
              Sabah aç karnına tartıl, Tartı gir ile kaydet. Başlangıç {kgText(goal.startKg)} kg.
            </p>
          </li>
        )}
        <MetricRow
          label="Bu hafta"
          detail={
            thisWeek.length > 0
              ? thisWeek.map((p) => `${formatShortDate(p.date).split(' ')[0]} ${kgText(p.value)}`).join(' · ') + ' kg'
              : 'henüz tartı yok'
          }
          value={`${thisWeek.length}/${WEIGH_INS_PER_WEEK}`}
          unit="sabah"
        />
        {changeKg != null && (
          <MetricRow
            label="Haftalık fark"
            detail={
              <span className="inline-flex flex-wrap items-center gap-1.5 tabular-nums">
                ort. {kgText(prevWeek!.avgKg)} → {kgText(lastWeek!.avgKg)} kg
                <TrendBadge trend={changeKg < 0 ? 'down' : changeKg > 0 ? 'up' : 'flat'} good="down" />
              </span>
            }
            value={`${changeKg > 0 ? '+' : changeKg < 0 ? '−' : ''}${kgText(Math.abs(changeKg))}`}
            unit="kg"
          />
        )}
        <MetricRow
          label="Hedef"
          detail={`${deadline} · başlangıç ${kgText(goal.startKg)} kg`}
          value={range}
          unit="kg"
        />
      </ul>

      {progress.lostKg != null && progress.toMilestoneKg != null && (
        <div className="flex flex-col gap-2 px-4 py-3">
          <ProgressBar
            label="Hedefe yol"
            value={Math.round(progress.fraction * 100)}
            max={100}
            valueText={`%${Math.round(progress.fraction * 100)}`}
            tone={progress.milestoneReached ? 'success' : 'neutral'}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="text-text-muted">
              <span className="font-semibold text-text tabular-nums">{kgText(Math.abs(progress.lostKg))} kg</span>{' '}
              {progress.lostKg < 0 ? 'aldın' : 'verdin'}
              {!progress.milestoneReached && (
                <>
                  {' · '}
                  <span className="font-semibold text-text tabular-nums">{kgText(progress.toMilestoneKg)} kg</span> kaldı
                </>
              )}
              {lastWeek && lastWeek.weekStart !== weekStart && ` · ${formatDayMonth(lastWeek.weekStart)} haftası ort.`}
            </p>
            {progress.milestoneReached ? (
              <Badge tone="success" icon={Trophy}>
                İlk hedef tamam
              </Badge>
            ) : (
              weeks.length >= 2 &&
              (progress.onTrack ? (
                <Badge tone="success" icon={CircleCheck}>
                  Plandasın
                </Badge>
              ) : (
                <Badge tone="warning" icon={CircleAlert}>
                  Planın gerisinde
                </Badge>
              ))
            )}
          </div>
        </div>
      )}

      {series.length >= 2 ? (
        <div className="flex flex-col gap-2 px-4 py-3">
          <DateLineChart
            data={series.map((p) => ({
              date: p.date,
              value: p.value,
              value2: weeks.find((w) => w.weekStart === mondayOf(p.date))?.avgKg ?? null,
            }))}
            summary={`Kilo: ${kgText(series[0]!.value)} → ${kgText(latest!.value)} kg, ${series.length} tartı. Hedef ${range} kg.`}
            seriesLabel="Tartı"
            series2Label="Haftalık ort."
            unit="kg"
            tone="info"
            goalBand={{ low: goal.milestoneKg.min, high: goal.milestoneKg.max, label: 'Hedef' }}
            domain={weightChartDomain(series, weightBand(goal))}
            height={170}
          />
          {CREATINE_NOTE && <p className="text-sm text-text-muted">Kreatin: {CREATINE_NOTE}</p>}
        </div>
      ) : (
        series.length === 1 && (
          <p className="px-4 py-3 text-sm text-text-muted">Grafik için bir tartı daha gerekiyor.</p>
        )
      )}

      {series.length > 0 && (
        <FoldRow title="Tartı geçmişi" aside={`${series.length} tartı`} as="h3" body="flush">
          <div className="divide-y divide-border">
            {[...series].reverse().map(({ date, value }) => {
              const { waistCm, notes } = checkIns[date] ?? {}
              const extra = [waistCm != null ? `bel ${kgText(waistCm)} cm` : undefined, notes]
                .filter(Boolean)
                .join(' · ')
              return (
                <ListRow
                  key={date}
                  title={formatShortDate(date)}
                  subtitle={extra || undefined}
                  trailing={
                    <span className="text-lg font-semibold tabular-nums">
                      {kgText(value)} <span className="text-sm font-medium text-text-muted">kg</span>
                    </span>
                  }
                  onClick={() => onEdit(date)}
                />
              )
            })}
          </div>
        </FoldRow>
      )}
    </Card>
  )
}
