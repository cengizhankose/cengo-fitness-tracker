import { useState } from 'react'
import { Scale } from 'lucide-react'
import { Button, Card, ProgressBar, Stat } from '@/components/ui'
import { WeighInSheet } from '@/components/progress/WeighInSheet'
import {
  COMPLETE_DAY_MIN_KCAL,
  COMPLETE_DAY_MIN_MEALS,
  ENERGY_WINDOW_DAYS,
  GARMIN_WINDOW_DAYS,
  MIN_COMPLETE_DAYS,
  MIN_SPAN_DAYS,
  MIN_WEIGH_INS,
  formatKcal,
  missingText,
} from '@/lib/energy'
import type { EnergyMissing, MaintenanceEstimate } from '@/lib/energy'
import { formatNumber } from '@/lib/format'
import type { IsoDate } from '@/types/userData'

/** What the estimate needs, as "have / need" with a bar each: "1/5 tartı". */
function MissingProgress({ missing }: { missing: EnergyMissing }) {
  const rows = [
    { label: 'Tartı', need: MIN_WEIGH_INS, short: missing.weighIns, unit: 'tartı' },
    { label: 'Tartıların yayıldığı gün', need: MIN_SPAN_DAYS, short: missing.spanDays, unit: 'gün' },
    { label: 'Tam öğün günü', need: MIN_COMPLETE_DAYS, short: missing.completeDays, unit: 'gün' },
  ]
  return (
    <div className="flex flex-col gap-3">
      {rows.map(({ label, need, short, unit }) => {
        const have = need - short
        return (
          <ProgressBar
            key={label}
            label={label}
            value={have}
            max={need}
            valueText={`${have}/${need} ${unit}`}
            tone={short === 0 ? 'success' : 'neutral'}
          />
        )
      })}
    </div>
  )
}

export interface MaintenanceCardProps {
  estimate: MaintenanceEstimate
  /** Garmin's own burn estimate (context only); absent with too few full-day readings. */
  garmin?: { kcal: number; days: number }
  today: IsoDate
}

/** "−0,35 kg" with a real minus sign. */
function signedKg(n: number): string {
  const sign = n > 0 ? '+' : n < 0 ? '−' : ''
  return `${sign}${formatNumber(Math.abs(n), 2)} kg`
}

/**
 * Bakım kalorisi: the estimate with its range when the data supports one; otherwise exactly
 * what is still missing, with a way to the weigh-in sheet. Garmin's number is labelled as its own.
 */
export function MaintenanceCard({ estimate, garmin, today }: MaintenanceCardProps) {
  const [weighInOpen, setWeighInOpen] = useState(false)
  return (
    <>
      <Card title="Bakım kalorisi" aside={`son ${ENERGY_WINDOW_DAYS} gün`}>
        <div className="flex flex-col gap-3">
          {estimate.status === 'ready' ? (
            <>
              <Stat
                label="Tahmin"
                value={`≈ ${formatNumber(estimate.kcal, 0)}`}
                unit="kcal"
                size="lg"
                hint={`Aralık ${formatNumber(estimate.low, 0)}–${formatNumber(estimate.high, 0)} kcal`}
              />
              <p className="text-sm text-text-muted">
                {`Ortalama alım ${formatKcal(estimate.intakeKcal)}, kilo haftada ${signedKg(estimate.trendKgPerWeek)} · ${estimate.completeDays} öğün günü, ${estimate.weighIns} tartı`}
              </p>
            </>
          ) : (
            <>
              <p className="text-base">{missingText(estimate.missing)}</p>
              <MissingProgress missing={estimate.missing} />
              <p className="text-sm text-text-muted">
                {`Son ${ENERGY_WINDOW_DAYS} günün tartıları ile en az ${COMPLETE_DAY_MIN_MEALS} öğün ve ${formatNumber(COMPLETE_DAY_MIN_KCAL)} kcal girilmiş günlerden hesaplanır.`}
              </p>
              {estimate.missing.weighIns + estimate.missing.spanDays > 0 && (
                <Button variant="secondary" icon={Scale} onClick={() => setWeighInOpen(true)}>
                  Tartı gir
                </Button>
              )}
            </>
          )}
          {garmin && (
            <p className="text-sm text-text-muted">
              {`Garmin'in kendi tahmini: günde ${formatKcal(garmin.kcal)} (son ${GARMIN_WINDOW_DAYS} günden ${garmin.days} günün ortalaması)`}
            </p>
          )}
        </div>
      </Card>
      <WeighInSheet open={weighInOpen} onClose={() => setWeighInOpen(false)} date={today} />
    </>
  )
}
