// Display helpers for the Toparlanma card: the newest value of each Garmin metric with the day
// it belongs to, so a value from an older day is never shown as today's. Data shaping (7-day
// averages, bedtime count) stays in lib/garminDaily.

import { formatActivityDuration } from '@/lib/activities'
import { addDays, formatShortDate } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import type { GarminDaily } from '@/types/garminDaily'
import type { IsoDate } from '@/types/userData'

/** The newest day for which `has` is true; undefined when no day qualifies. */
export function latestDay(
  days: readonly GarminDaily[],
  has: (day: GarminDaily) => boolean,
): GarminDaily | undefined {
  let latest: GarminDaily | undefined
  for (const day of days) {
    if (has(day) && (!latest || day.date > latest.date)) latest = day
  }
  return latest
}

/** Undefined for today (the default the card shows), "dün", else "Paz 27 Ara". */
export function dayLabel(date: IsoDate, today: IsoDate): string | undefined {
  if (date === today) return undefined
  if (date === addDays(today, -1)) return 'dün'
  return formatShortDate(date)
}

/** Garmin's training status labels in Turkish; anything else is shown as Garmin sent it. */
export const TRAINING_STATUS_TR: Readonly<Record<string, string>> = {
  PRODUCTIVE: 'Verimli',
  MAINTAINING: 'Koruma',
  RECOVERY: 'Toparlanma',
  PEAKING: 'Zirvede',
  DETRAINING: 'Form kaybı',
  OVERREACHING: 'Aşırı yüklenme',
  STRAINED: 'Zorlanmış',
  UNPRODUCTIVE: 'Verimsiz',
}

/** Status values that mean "no label"; left out of the card. */
const NO_STATUS: Readonly<Record<string, true>> = { NO_STATUS: true, NONE: true }

/** Training status in Turkish, or undefined when Garmin has none. */
export function trainingStatusText(status: string | undefined): string | undefined {
  if (!status || NO_STATUS[status]) return undefined
  return TRAINING_STATUS_TR[status] ?? status
}

/** "Derin 1 sa 20 dk · Hafif 4 sa · REM 1 sa 30 dk · Uyanık 12 dk" for the stages Garmin sent. */
export function sleepStagesText(day: GarminDaily): string {
  const stages: [string, number | undefined][] = [
    ['Derin', day.deepSleepMin],
    ['Hafif', day.lightSleepMin],
    ['REM', day.remSleepMin],
    ['Uyanık', day.awakeMin],
  ]
  return stages
    .flatMap(([label, min]) => (min != null ? [`${label} ${formatActivityDuration(min)}`] : []))
    .join(' · ')
}

/** "23:48–07:00" from the night's local start/end; undefined without a start. */
export function sleepWindow(day: GarminDaily): string | undefined {
  const start = day.sleepStartLocal?.slice(11, 16)
  if (!start) return undefined
  const end = day.sleepEndLocal?.slice(11, 16)
  return end ? `${start}–${end}` : start
}

export const whole = (n: number) => formatNumber(Math.round(n), 0)
