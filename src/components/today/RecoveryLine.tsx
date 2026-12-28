import { useId, useState } from 'react'
import { ChevronDown, Gauge } from 'lucide-react'
import { Button } from '@/components/ui'
import { cx } from '@/components/ui/cx'
import { RECOVERY_EFFECT } from '@/lib/readiness'
import { useRecoveryOverrideStore } from '@/store/recoveryOverride'
import type { IsoDate } from '@/types/userData'
import type { TodayRecovery } from './useTodayRecovery'

export interface RecoveryLineProps {
  today: IsoDate
  recovery: TodayRecovery
}

/**
 * Garmin's recovery adjustment, only when there is one: the effect, its reasons in a fold and
 * one tap back to the normal plan for today (reversible). Renders nothing on a normal day.
 */
export function RecoveryLine({ today, recovery }: RecoveryLineProps) {
  const [open, setOpen] = useState(false)
  const reasonsId = useId()
  const setNormal = useRecoveryOverrideStore((s) => s.setNormal)
  const clear = useRecoveryOverrideStore((s) => s.clear)
  const { suggested, normalChosen } = recovery
  if (!suggested) return null

  if (normalChosen) {
    return (
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-text-muted">Bugün normal plan, Garmin önerisi kapalı.</p>
        <Button variant="ghost" className="-mr-3 shrink-0 px-3" onClick={clear}>
          Öneriye dön
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-center gap-2 text-sm font-semibold text-warning">
          <Gauge size={18} aria-hidden className="shrink-0" />
          <span className="block first-letter:uppercase">{RECOVERY_EFFECT[suggested.level]}</span>
        </p>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? reasonsId : undefined}
          onClick={() => setOpen((o) => !o)}
          className="-mr-2 flex min-h-tap shrink-0 items-center gap-1 rounded-md px-2 text-sm font-semibold transition-colors active:bg-raised"
        >
          Neden?
          <ChevronDown
            size={18}
            aria-hidden
            className={cx('transition-transform duration-150 motion-reduce:transition-none', open && 'rotate-180')}
          />
        </button>
      </div>
      {open && (
        <ul id={reasonsId} className="flex flex-col gap-1 text-sm text-text-muted">
          {suggested.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
          <li className="text-text-faint">Bu sabahki Garmin verisi, son 4 haftanla kıyaslandı.</li>
        </ul>
      )}
      <Button variant="secondary" fullWidth onClick={() => setNormal(today)}>
        Normal plana dön
      </Button>
    </div>
  )
}
