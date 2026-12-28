import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { SkipForward } from 'lucide-react'
import { Button } from '@/components/ui'
import { formatDuration } from '@/lib/format'
import { useStore } from '@/store'
import type { RestTimer } from '@/types/userData'
import { cancelRestAlarm, scheduleRestAlarm } from './restAlarm'
import { REST_STEP_SECONDS } from './sessionModel'
import type { TapGuard } from './useTapGuard'

const TICK_MS = 250

/** Wall-clock now, refreshed every tick and whenever the app comes back to the foreground. */
function useNow(): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const id = setInterval(tick, TICK_MS)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}

export interface RestTimerPanelProps {
  rest: RestTimer
  /** The "Kaydedildi · … · Düzelt" line of the set that started the rest. */
  saved?: ReactNode
  /** What comes after the rest, e.g. "Bench Press · Set 3/3". */
  next: string
  /** The footer's quiet window: −15, +15 and Atla ignore taps right after the footer changed. */
  guard: TapGuard
  /** Time is up: the footer goes back to "Seti kaydet". Nothing is saved on its own. */
  onExpire: () => void
}

/**
 * The session footer while resting: the saved set with "Düzelt", the countdown, what comes next,
 * and −15 / +15 / Atla. It beeps at zero (see restAlarm) and hands the footer back.
 */
export function RestTimerPanel({ rest, saved, next, guard, onExpire }: RestTimerPanelProps) {
  const adjustRest = useStore((s) => s.adjustRest)
  const skipRest = useStore((s) => s.skipRest)
  const now = useNow()
  const startMs = Date.parse(rest.startedAt)
  const endMs = Date.parse(rest.endsAt)
  const remainingMs = Math.max(0, endMs - now)
  const fraction = endMs > startMs ? remainingMs / (endMs - startMs) : 0

  useEffect(() => {
    scheduleRestAlarm(endMs)
    // Expiry unmounts the panel right at the end: let the beep that is due now play.
    return () => {
      if (Date.now() < endMs) cancelRestAlarm()
    }
  }, [endMs])

  useEffect(() => {
    const id = setTimeout(onExpire, Math.max(0, endMs - Date.now()))
    return () => clearTimeout(id)
  }, [endMs, onExpire])

  const guarded = (fn: () => void) => () => {
    if (guard.allow()) fn()
  }

  return (
    <section
      aria-label="Dinlenme"
      tabIndex={-1}
      data-session-focus="rest"
      className="flex flex-col gap-2 focus-visible:outline-none"
    >
      {saved}
      <div className="flex items-end gap-3">
        <p role="timer" aria-label="Kalan dinlenme" className="num text-num-xl tabular-nums">
          {formatDuration(Math.ceil(remainingMs / 1000))}
        </p>
        <p className="min-w-0 flex-1 pb-0.5 text-sm">
          <span className="block text-xs font-medium text-text-muted">Sırada</span>
          <span className="block font-semibold break-words">{next}</span>
        </p>
      </div>
      <div aria-hidden className="h-1 overflow-hidden rounded-full bg-raised">
        <div
          className="h-full rounded-full bg-text-faint transition-[width] duration-200 ease-linear motion-reduce:transition-none"
          style={{ width: `${fraction * 100}%` }}
        />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Button
          variant="secondary"
          aria-label={`${REST_STEP_SECONDS} saniye kısalt`}
          onClick={guarded(() => adjustRest(-REST_STEP_SECONDS))}
          className="px-2!"
        >
          {`−${REST_STEP_SECONDS} sn`}
        </Button>
        <Button
          variant="secondary"
          aria-label={`${REST_STEP_SECONDS} saniye uzat`}
          onClick={guarded(() => adjustRest(REST_STEP_SECONDS))}
          className="px-2!"
        >
          {`+${REST_STEP_SECONDS} sn`}
        </Button>
        <Button variant="secondary" icon={SkipForward} onClick={guarded(skipRest)} className="px-2!">
          Atla
        </Button>
      </div>
    </section>
  )
}
