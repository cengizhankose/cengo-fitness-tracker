import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { cx } from '@/components/ui/cx'

export interface FoldRowProps {
  /** Row label; also the heading text when `as` is set. */
  title: ReactNode
  /** Short muted text on the right of the row (count, what is left). */
  aside?: ReactNode
  /** Wraps the toggle in a heading of this level. */
  as?: 'h2' | 'h3'
  defaultOpen?: boolean
  /** Padding of the unfolded body. Default 'padded'; 'flush' for lists of full-width rows. */
  body?: 'padded' | 'flush'
  children: ReactNode
}

/** Full-width disclosure row (≥ 48 px) inside a flush Card: label, aside and a chevron; unfolds below. */
export function FoldRow({ title, aside, as: Heading, defaultOpen = false, body = 'padded', children }: FoldRowProps) {
  const [open, setOpen] = useState(defaultOpen)
  const panelId = useId()
  const toggle = (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      onClick={() => setOpen((o) => !o)}
      className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors active:bg-raised"
    >
      <span className="flex-1 text-base font-medium">{title}</span>
      {aside != null && <span className="min-w-0 truncate text-sm text-text-muted tabular-nums">{aside}</span>}
      <ChevronDown
        size={20}
        aria-hidden
        className={cx(
          '-mr-1 shrink-0 text-text-faint transition-transform duration-150 motion-reduce:transition-none',
          open && 'rotate-180',
        )}
      />
    </button>
  )
  return (
    <div>
      {Heading ? <Heading className="text-base font-medium">{toggle}</Heading> : toggle}
      {open && (
        <div id={panelId} className={body === 'padded' ? 'px-4 pb-4' : 'pb-1'}>
          {children}
        </div>
      )}
    </div>
  )
}
