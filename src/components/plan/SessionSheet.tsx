import { useId, useMemo } from 'react'
import { Play } from 'lucide-react'
import { Button, Sheet } from '@/components/ui'
import { useStartSession } from '@/components/session/useStartSession'
import { formatActivityDuration } from '@/lib/activities'
import { formatShortDate, toLocalISODate } from '@/lib/dates'
import { nextTarget, targetSummary } from '@/lib/exerciseStats'
import type { NextTarget } from '@/lib/exerciseStats'
import { formatSet, formatSetsReps, kg } from '@/lib/format'
import { sessionById, sessionExercises } from '@/lib/plan'
import { useActiveSession, useStrengthLog } from '@/store/selectors'
import type { PlanExercise, SessionId } from '@/types/plan'
import type { IsoDate, RecoveryLevel, SessionRecovery, StrengthLogEntry } from '@/types/userData'
import { useTodayRecovery } from '@/components/today/useTodayRecovery'

export interface SessionSheetProps {
  /** Session to show; the sheet is closed while undefined. */
  sessionId?: SessionId
  /** Day the sheet stands for; default today. Only today's sheet applies today's recovery. */
  date?: IsoDate
  onClose: () => void
}

/** Today's target as a set ("80 kg × 5", "12 tekrar", "45 sn"); undefined when no load is known yet. */
function targetText(target: NextTarget): string | undefined {
  if (target.unit === 'kg' && target.weightKg == null) return undefined
  const weightKg = target.weightKg ?? 0
  if (target.reps == null) {
    if (target.unit === 'kg') return kg(weightKg)
    return weightKg > 0 ? `+${kg(weightKg)} × max` : 'max tekrar'
  }
  return formatSet({ weightKg, reps: target.reps }, target.unit)
}

function ExerciseRow({
  exercise,
  strengthLog,
  excludeSessionId,
  level,
}: {
  exercise: PlanExercise
  strengthLog: readonly StrengthLogEntry[]
  /** The running session: its own sets never move the target or "last time". */
  excludeSessionId?: string
  level?: RecoveryLevel
}) {
  const nameId = useId()
  const { summary, target, reason } = useMemo(() => {
    const stats = targetSummary(strengthLog, exercise.name, { excludeSessionId })
    // The sheet's top line already explains recovery; per exercise keep only the reason the
    // normal plan would give (a plateau), which the recovery adjustment may have replaced.
    const planned = nextTarget(exercise, stats)
    const adjusted = level ? nextTarget(exercise, stats, { recovery: level }) : planned
    return { summary: stats, target: adjusted, reason: planned.reason }
  }, [strengthLog, exercise, excludeSessionId, level])
  const top = summary.last?.topSet
  const goal = targetText(target)
  return (
    <li aria-labelledby={nameId} className="flex flex-col gap-1 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id={nameId} className="min-w-0 text-base font-semibold">
          {exercise.name}
        </h3>
        <span className="num shrink-0 text-sm text-text-muted">
          {formatSetsReps(exercise.sets, exercise.reps, exercise.unit)}
        </span>
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="text-text-muted">Hedef</span>
        <span className="num font-semibold text-text">{goal ?? 'İlk seansta belirle'}</span>
        {target.hint === 'increase' && target.increaseBy != null && (
          <span className="num font-semibold text-success">
            {target.unit === 'kg'
              ? `+${kg(target.increaseBy)}`
              : `+${target.increaseBy} ${target.unit === 'seconds' ? 'sn' : 'tekrar'}`}
          </span>
        )}
        {(target.hint === 'deload' || target.hint === 'light') && (
          <span className="font-semibold text-warning">Hafifletildi</span>
        )}
      </p>
      {reason && <p className="text-sm text-text-muted">{reason}</p>}
      <p className="text-sm text-text-muted">
        {top && summary.last ? (
          <>
            Geçen sefer <span className="num text-text">{formatSet(top, summary.unit)}</span>
            {top.rpe != null && (
              <>
                {' · '}
                <span className="num text-text">RPE {top.rpe}</span>
              </>
            )}
            {' · '}
            {formatShortDate(summary.last.date)}
          </>
        ) : (
          'Henüz kayıt yok'
        )}
      </p>
    </li>
  )
}

/**
 * A plan session at a glance: every item in order (supersets grouped), each exercise with
 * sets × reps, today's target from `nextTarget` and last time's load + RPE; the primary
 * action starts this session (any session may be started on any day).
 */
export function SessionSheet({ sessionId, date, onClose }: SessionSheetProps) {
  const strengthLog = useStrengthLog()
  const active = useActiveSession()
  const startSession = useStartSession()
  const today = toLocalISODate()
  const todayRecovery = useTodayRecovery(today)
  const session = sessionId ? sessionById(sessionId) : undefined

  if (!session) return null

  // Same adjustment the session would use: a running one keeps its own; one started now takes
  // today's (after "Normal plana dön"); another day's plan row shows the normal plan.
  const recovery: SessionRecovery | undefined =
    active?.planSessionId === session.id
      ? active.recovery
      : date == null || date === today
        ? todayRecovery.effective
        : undefined
  const level = recovery?.level

  // A running session is always resumed, never replaced: say which one the button opens.
  const runningOther = active != null && active.planSessionId !== session.id
  const runningTitle =
    active?.planSessionId === 'free' ? 'Serbest antrenman' : (active && sessionById(active.planSessionId)?.title) ?? 'Bir seans'

  return (
    <Sheet
      open
      onClose={onClose}
      title={session.title}
      footer={
        <div className="flex flex-col gap-2">
          {runningOther && (
            <p className="text-sm text-text-muted">
              {runningTitle} sürüyor. Yenisini başlatmak için önce onu bitir.
            </p>
          )}
          <Button size="lg" fullWidth icon={Play} onClick={() => startSession(session.id)}>
            {active ? (runningOther ? 'Süren seansa dön' : 'Seansa devam et') : 'Bu seansı başlat'}
          </Button>
        </div>
      }
    >
      <p className="num text-sm text-text-muted">
        {formatActivityDuration(session.durationMin)} · {sessionExercises(session).length} hareket
      </p>
      {recovery && (
        <p className="mt-1 text-sm text-warning">
          {level === 'light' ? 'Toparlanma düşük: yükler %10 hafif, artış yok.' : 'Toparlanma düşük: bugün artış yok.'}
          {recovery.reasons.length > 0 && <span className="text-text-muted"> {recovery.reasons.join(' · ')}</span>}
        </p>
      )}
      <ol aria-label="Hareketler" className="mt-1 divide-y divide-border">
        {session.items.map((item, i) => {
          if (item.kind === 'single') {
            return (
              <ExerciseRow
                key={item.exercise.name}
                exercise={item.exercise}
                strengthLog={strengthLog}
                excludeSessionId={active?.id}
                level={level}
              />
            )
          }
          return (
            <li key={`superset-${i}`} className="py-3">
              <p className="text-sm font-semibold">Superset · {item.exercises.length} hareket</p>
              <p className="text-sm text-text-muted">Arka arkaya yap; dinlenme tur bitince.</p>
              <ol aria-label="Superset" className="mt-1 ml-1 divide-y divide-border border-l border-border-strong pl-3">
                {item.exercises.map((exercise) => (
                  <ExerciseRow
                    key={exercise.name}
                    exercise={exercise}
                    strengthLog={strengthLog}
                    excludeSessionId={active?.id}
                    level={level}
                  />
                ))}
              </ol>
            </li>
          )
        })}
      </ol>
    </Sheet>
  )
}
