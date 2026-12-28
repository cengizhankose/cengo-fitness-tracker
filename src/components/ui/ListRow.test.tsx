import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ListRow } from './ListRow'

const LONG = 'Overhead Triceps Extension'

describe('ListRow', () => {
  it('cuts a long title by default', () => {
    render(<ListRow title={LONG} subtitle="3 × 12" />)
    expect(screen.getByText(LONG)).toHaveClass('truncate')
  })

  it('wraps the title and subtitle when asked', () => {
    render(<ListRow wrap title={LONG} subtitle="3 × 12" />)
    expect(screen.getByText(LONG)).not.toHaveClass('truncate')
    expect(screen.getByText('3 × 12')).not.toHaveClass('truncate')
  })
})
