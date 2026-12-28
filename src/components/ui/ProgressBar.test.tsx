import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { IntakeRow } from '@/components/nutrition/IntakeRow'
import { ProgressBar } from './ProgressBar'

describe('progress bars keep aria-valuenow inside the range', () => {
  it('ProgressBar caps the value at max and keeps the real total in the text', () => {
    render(<ProgressBar label="Bölge 2" value={14} max={10} />)
    const bar = screen.getByRole('progressbar', { name: 'Bölge 2' })
    expect(bar).toHaveAttribute('aria-valuenow', '10')
    expect(bar).toHaveAttribute('aria-valuemax', '10')
    expect(bar).toHaveAttribute('aria-valuetext', '14/10')
  })

  it('ProgressBar keeps the real total in aria-valuetext when the visible text is not a string', () => {
    render(<ProgressBar label="Yol" value={-2} max={5} valueText={<b>—</b>} />)
    const bar = screen.getByRole('progressbar', { name: 'Yol' })
    expect(bar).toHaveAttribute('aria-valuenow', '0')
    expect(bar).toHaveAttribute('aria-valuetext', '-2/5')
  })

  it('IntakeRow caps an intake above the target and says the excess in words', () => {
    render(<IntakeRow label="Kalori" eaten={2650} target={2400} unit="kcal" kind="limit" />)
    const bar = screen.getByRole('progressbar', { name: 'Kalori' })
    expect(bar).toHaveAttribute('aria-valuenow', '2400')
    expect(bar).toHaveAttribute('aria-valuemax', '2400')
    expect(bar.getAttribute('aria-valuetext')).toMatch(/^2\.650 \/ 2\.400 kcal, /)
  })
})
