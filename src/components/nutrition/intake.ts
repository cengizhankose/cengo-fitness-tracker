import { formatNumber } from '@/lib/format'

/** 'limit': going over is the thing to notice (kcal). 'goal': reaching it is (protein). */
export type IntakeKind = 'limit' | 'goal'

export interface IntakeLeft {
  /** "1.150 kalan", "150 fazla", "Hedef tamam"; the unit sits next to the eaten value. */
  text: string
  /** What is left; the excess when over; 0 once reached. */
  amount: number
  state: 'left' | 'over' | 'reached'
}

/** What is left of a daily target; undefined when the eaten amount is unknown. */
export function intakeLeft(eaten: number | undefined, target: number, kind: IntakeKind): IntakeLeft | undefined {
  if (eaten == null) return undefined
  const left = Math.round(target - eaten)
  if (left > 0) return { text: `${formatNumber(left)} kalan`, amount: left, state: 'left' }
  if (kind === 'limit' && left < 0) return { text: `${formatNumber(-left)} fazla`, amount: -left, state: 'over' }
  return { text: 'Hedef tamam', amount: 0, state: 'reached' }
}
