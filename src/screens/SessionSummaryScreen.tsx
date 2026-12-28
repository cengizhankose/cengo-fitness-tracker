import { useMemo } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { CircleCheck, Home, Info, Trophy } from 'lucide-react'
import { Badge, Button, Card, ListRow, Screen, Stat } from '@/components/ui'
import { formatRecordValue } from '@/components/session/sessionModel'
import { formatShortDate } from '@/lib/dates'
import { kg } from '@/lib/format'
import { sessionById } from '@/lib/plan'
import { recordLabel } from '@/lib/records'
import { countRecords, formatVolume, sessionSummary } from '@/lib/sessionSummary'
import type { SessionSummary } from '@/lib/sessionSummary'
import { useStore } from '@/store'
import { useStrengthLog } from '@/store/selectors'

/** Title of a plan session id ('free' and unknown ids included). */
function sessionTitle(planSessionId: string | undefined): string {
  if (planSessionId === 'free') return 'Serbest antrenman'
  return (planSessionId && sessionById(planSessionId)?.title) || 'Antrenman'
}

/**
 * Volume against the previous time of the same plan session, worded calmly: less is simply
 * less (a light or short day is fine). Undefined when there is nothing to compare.
 */
function comparison(summary: SessionSummary, title: string): string | undefined {
  const { previous, planSessionId } = summary
  if (!planSessionId || !sessionById(planSessionId)) return undefined
  if (!previous) return `${title} için ilk kayıt, karşılaştırma yok`
  const since = formatShortDate(previous.date)
  if (previous.changeKg === 0) return `Geçen seferle aynı hacim · ${since}`
  const by = kg(Math.abs(previous.changeKg))
  return `Geçen seferden ${by} ${previous.changeKg > 0 ? 'fazla' : 'az'} hacim · ${since}`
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
  const counted = summary.workingSets > 0
  const versus = comparison(summary, title)
  const durationMs =
    summary.startedAt && summary.finishedAt ? Date.parse(summary.finishedAt) - Date.parse(summary.startedAt) : undefined
  // A real but short session never reads as "0 dk".
  const shortSession = durationMs !== undefined && durationMs > 0 && durationMs < 60_000

  return (
    <Screen
      title={title}
      subtitle={`Antrenman özeti · ${formatShortDate(summary.date)}`}
      footer={
        <Button size="lg" fullWidth icon={Home} to="/" replace>
          Bugün'e dön
        </Button>
      }
    >
      <p className="flex items-center gap-2 text-base font-medium">
        {counted ? (
          <CircleCheck size={20} aria-hidden className="shrink-0 text-success" />
        ) : (
          <Info size={20} aria-hidden className="shrink-0 text-text-muted" />
        )}
        {counted ? 'Antrenman kaydedildi' : 'Setler kaydedildi; çalışma seti olmadığı için antrenman sayılmadı'}
      </p>

      <Card>
        {/* One row when the three fit; otherwise the volume takes its own full-width row. */}
        <div className="flex flex-wrap gap-x-6 gap-y-4">
          {summary.durationMin != null && (
            <div className="min-w-fit flex-1">
              <Stat
                label="Süre"
                value={shortSession ? <span className="text-lg">1 dk'dan az</span> : summary.durationMin}
                unit={shortSession ? undefined : 'dk'}
              />
            </div>
          )}
          <div className="min-w-fit flex-1">
            <Stat label="Çalışma seti" value={summary.workingSets} />
          </div>
          <div className="min-w-fit flex-1">
            <Stat label="Hacim" value={formatVolume(summary.volumeKg)} unit="kg" />
          </div>
        </div>
        {versus && <p className="mt-4 text-sm text-text-muted tabular-nums">{versus}</p>}
      </Card>

      {summary.records.length > 0 && (
        <Card title="Rekorlar" aside={<Badge tone="success" icon={Trophy}>{countRecords(summary.records)}</Badge>} flush>
          {summary.records.map((r) => (
            <ListRow
              key={`${r.exerciseName}:${r.kind}`}
              title={r.exerciseName}
              subtitle={`Rekor · ${recordLabel(r.kind, r.unit)}`}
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
            subtitle={ex.volumeKg > 0 ? `${ex.workingSets} set · ${kg(ex.volumeKg)}` : `${ex.workingSets} set`}
          />
        ))}
      </Card>
    </Screen>
  )
}
