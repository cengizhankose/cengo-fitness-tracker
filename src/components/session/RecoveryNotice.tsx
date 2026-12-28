import { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui'
import { cx } from '@/components/ui/cx'
import type { SessionRecovery } from '@/types/userData'

const LEAD: Record<SessionRecovery['level'], string> = {
  hold: 'Artış yok',
  light: '%10 hafif',
}

/**
 * The running session's recovery adjustment as one line: what it does, "Neden" folding out the
 * readings behind it, and "Normal plana dön". It never pushes the inputs down unasked.
 */
export function RecoveryNotice({ recovery, onNormal }: { recovery: SessionRecovery; onNormal: () => void }) {
  const [open, setOpen] = useState(false)
  const reasonsId = useId()
  const hasReasons = recovery.reasons.length > 0
  return (
    <div className="-mt-2 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        {hasReasons ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={reasonsId}
            onClick={() => setOpen((o) => !o)}
            className="-ml-1 flex min-h-tap items-center gap-1.5 rounded-md px-1 text-sm whitespace-nowrap"
          >
            <span className="font-semibold text-warning">{LEAD[recovery.level]}</span>
            <span className="sr-only">, neden</span>
            <ChevronDown
              size={16}
              aria-hidden
              className={cx('text-text-faint transition-transform motion-reduce:transition-none', open && 'rotate-180')}
            />
          </button>
        ) : (
          <span className="text-sm font-semibold text-warning">{LEAD[recovery.level]}</span>
        )}
        <Button variant="ghost" onClick={onNormal} className="-mr-3 shrink-0 px-3! whitespace-nowrap">
          Normal plana dön
        </Button>
      </div>
      {hasReasons && (
        <ul id={reasonsId} hidden={!open} className="flex flex-col gap-0.5 pb-1 text-sm text-text-muted">
          {recovery.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
