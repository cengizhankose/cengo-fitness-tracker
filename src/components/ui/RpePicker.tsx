import { useId } from 'react'
import { cx } from './cx'
import { RPE_SCALE, rpeWord } from './rpe'
import { useRovingRadio } from './useRovingRadio'

export interface RpePickerProps {
  /** Selected RPE (6–10) or undefined when not rated. */
  value: number | undefined
  onChange: (value: number | undefined) => void
  /** Visible group label. Default "Efor (RPE)". */
  label?: string
  disabled?: boolean
}

const VALUES = RPE_SCALE.map((s) => s.value as number)

/**
 * RPE 6–10 as five number chips; the selected one's Turkish word (else "isteğe bağlı") sits on
 * the label row, so choosing never moves anything. Tap the selected chip (or Delete) to clear.
 */
export function RpePicker({ value, onChange, label = 'Efor (RPE)', disabled }: RpePickerProps) {
  const labelId = useId()
  const radio = useRovingRadio<number>({
    values: VALUES,
    selected: value,
    onSelect: onChange,
    onClear: () => onChange(undefined),
  })
  const word = value != null ? rpeWord(value) : undefined
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span id={labelId} className="text-sm font-medium text-text-muted">
          {label}
        </span>
        <span aria-hidden className={cx('text-sm', word ? 'font-semibold text-text' : 'text-text-faint')}>
          {word ?? 'isteğe bağlı'}
        </span>
      </div>
      <div role="radiogroup" aria-labelledby={labelId} className="grid grid-cols-5 gap-2">
        {RPE_SCALE.map((s, i) => {
          const selected = s.value === value
          return (
            <button
              key={s.value}
              {...radio(i)}
              disabled={disabled}
              aria-label={`RPE ${s.value}, ${s.word}`}
              onClick={() => onChange(selected ? undefined : s.value)}
              className={cx(
                'flex h-12 items-center justify-center rounded-md border transition-colors disabled:opacity-50',
                selected
                  ? 'border-volt/60 bg-volt/15 text-volt'
                  : 'border-border bg-raised text-text active:bg-border',
              )}
            >
              <span aria-hidden className="num text-num-sm">
                {s.value}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
