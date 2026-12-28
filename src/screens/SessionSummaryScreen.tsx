import { useMemo } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { Home, Trophy } from 'lucide-react'
import { Badge, Button, Card, ListRow, Screen, Stat, StatGrid } from '@/components/ui'
import { formatRecordValue } from '@/components/session/sessionModel'
import { formatShortDate } from '@/lib/dates'
import { formatNumber, kg } from '@/lib/format'
import { sessionById } from '@/lib/plan'
import { recordLabel } from '@/lib/records'
import { sessionSummary } from '@/lib/sessionSummary'
import { useStore } from '@/store'
import { useStrengthLog } from '@/store/selectors'

/** Title of a plan session id ('free' and unknown ids included). */
function sessionTitle(planSessionId: string | undefined): string {
  if (planSessionId === 'free') return 'Serbest antrenman'
  return (planSessionId && sessionById(planSessionId)?.title) || 'Antrenman'
}

/**
 * `/session/summary/:id`: what a finished session amounted to. Derived from the log by session
 * id, so it survives a reload; start and finish come from the session's own small record.
 */
export function SessionSummaryScreen() {
  const { id = '' } = useParams()
  const strengthLog = useStrengthLog()
  const finishedSessions = useStore((s) => s.finishedSessions)
  const summary = useMemo(
    () => sessionSummary(strengthLog, finishedSessions, id),
    [strengthLog, finishedSessions, id],
  )
  if (!summary) return <Navigate to="/" replace />

  const title = sessionTitle(summary.planSessionId)
  const { previous } = summary

  return (
    <Screen
      title="Antrenman özeti"
      subtitle={`${title} · ${formatShortDate(summary.date)}`}
      footer={
        <Button size="lg" fullWidth icon={Home} to="/" replace>
          Bugün'e dön
        </Button>
      }
    >
      <Card>
        <StatGrid>
          {summary.durationMin != null && <Stat label="Süre" value={summary.durationMin} unit="dk" />}
          <Stat label="Çalışma seti" value={summary.workingSets} />
          <Stat
            label="Toplam hacim"
            value={formatNumber(summary.volumeKg)}
            unit="kg"
            delta={previous ? { value: previous.changeKg, unit: 'kg' } : undefined}
            hint={previous ? `Önceki ${title}: ${kg(previous.volumeKg)} · ${formatShortDate(previous.date)}` : undefined}
          />
        </StatGrid>
      </Card>

      {summary.records.length > 0 && (
        <Card title="Rekorlar" aside={<Badge tone="success" icon={Trophy}>{summary.records.length}</Badge>} flush>
          {summary.records.map((r) => (
            <ListRow
              key={`${r.exerciseName}:${r.kind}`}
              title={r.exerciseName}
              subtitle={recordLabel(r.kind, r.unit)}
              trailing={<span className="num font-semibold">{formatRecordValue(r, r.unit)}</span>}
            />
          ))}
        </Card>
      )}

      <Card title="Hareketler" aside={`${summary.exercises.length} hareket`} flush>
        {summary.exercises.map((ex) => (
          <ListRow
            key={ex.name}
            title={ex.name}
            subtitle={
              ex.volumeKg > 0 ? `${ex.workingSets} set · ${kg(ex.volumeKg)}` : `${ex.workingSets} set`
            }
          />
        ))}
      </Card>
    </Screen>
  )
}
