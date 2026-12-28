import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { Activity } from '@/types/activities'
import { ActivityBlock } from './ActivityBlock'

const RUN: Activity = {
  id: 'garmin-1',
  garminId: 1,
  type: 'running',
  sportGroup: 'run',
  name: 'Morning Run',
  date: '2026-11-20',
  startTimeLocal: '2026-11-20T07:00:00',
  durationMin: 30,
  distanceKm: 5,
  trainingLoad: 88.4,
  splits: [{ i: 1, distanceM: 1000, sec: 345, hr: 150 }],
  hrZones: [{ zone: 2, min: 12 }],
  comment: 'Rahat bir tempo.',
  createdAt: '2026-11-20T07:30:00.000Z',
  updatedAt: '2026-11-20T07:30:00.000Z',
}

describe('ActivityBlock', () => {
  it('puts the coach comment before the numbers, then laps, HR zones and training load', () => {
    render(<ActivityBlock activity={RUN} />)
    const block = screen.getByRole('region', { name: /Morning Run/ })
    const comment = screen.getByText('Rahat bir tempo.')
    expect(comment.compareDocumentPosition(screen.getAllByText('Mesafe')[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(block).toHaveTextContent('Antrenman yükü88')
    expect(block).toHaveTextContent('5:45/km')
    expect(screen.getByRole('progressbar', { name: 'Bölge 2' })).toBeInTheDocument()
  })

  it('shows only the summary for an activity without synced detail or comment', () => {
    const plain = { ...RUN, trainingLoad: undefined, splits: undefined, hrZones: undefined, comment: undefined }
    render(<ActivityBlock activity={plain} />)
    expect(screen.queryByText('Koç yorumu')).not.toBeInTheDocument()
    expect(screen.queryByText('Turlar')).not.toBeInTheDocument()
    expect(screen.getByText('5 km')).toBeInTheDocument()
  })
})
