import { useMemo } from 'react'
import { useParams } from 'react-router-dom'
import { Dumbbell, SearchX } from 'lucide-react'
import { Button, Card, EmptyState, Screen, rpeWord } from '@/components/ui'
import { FoldRow } from '@/components/today/FoldRow'
import { ExerciseCharts } from '@/components/exercise/ExerciseCharts'
import { ExerciseHistoryList } from '@/components/exercise/ExerciseHistoryList'
import { TargetCard } from '@/components/exercise/TargetCard'
import { formatSetWithEffort, planPlacements, setStatParts, upcomingSession } from '@/components/exercise/exerciseView'
import { formatDayMonth, toLocalISODate } from '@/lib/dates'
import { REGION_LABEL, regionOf } from '@/lib/exerciseGroups'
import { exerciseSummary, targetSummary } from '@/lib/exerciseStats'
import type { LoggedSet } from '@/lib/exerciseStats'
import { formatNumber } from '@/lib/format'
import { canonicalExerciseName, findPlanExercise } from '@/lib/plan'
import { readiness, sessionRecovery } from '@/lib/readiness'
import { useGarminDailyStore } from '@/store/garminDaily'
import { useRecoveryOverrideStore } from '@/store/recoveryOverride'
import { useActiveSession, useStrengthLog } from '@/store/selectors'
import type { ExerciseUnit } from '@/types/plan'
import type { IsoDate } from '@/types/userData'

/** The route param, tolerating names that are still percent-encoded or contain a bare "%". */
function decodeName(raw: string): string {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

const TREND_TEXT = { up: 'arttı', flat: 'aynı', down: 'düştü', new: 'ilk gün' } as const

/**
 * Hareket: the next target first (running or next planned session, with its reason), then
 * last and best side by side, one chart (load / RPE), the dated history, and folded the
 * remaining statistics.
 */
export function ExerciseDetailScreen() {
  const { name: rawName = '' } = useParams()
  const name = canonicalExerciseName(decodeName(rawName))
  const strengthLog = useStrengthLog()
  const active = useActiveSession()
  const garminDays = useGarminDailyStore((s) => s.days)
  const normalChosenFor = useRecoveryOverrideStore((s) => s.date)
  const today = toLocalISODate()

  const summary = useMemo(() => exerciseSummary(strengthLog, name), [strengthLog, name])
  /** Targets read past the running session's own sets; history and stats keep them. */
  const forTarget = useMemo(
    () => targetSummary(strengthLog, name, { excludeSessionId: active?.id }),
    [strengthLog, name, active?.id],
  )
  const placements = useMemo(() => planPlacements(name), [name])
  const known = findPlanExercise(name) != null || summary.history.length > 0

  const running = active?.exerciseNames.includes(name) ? active : undefined
  const upcoming = useMemo(
    () =>
      upcomingSession(placements, today, {
        runningPlanSessionId: running?.planSessionId,
        doneToday: summary.last?.date === today,
      }),
    [placements, today, running?.planSessionId, summary.last?.date],
  )
  const todayRecovery = useMemo(
    () =>
      normalChosenFor === today ? undefined : sessionRecovery(readiness(Object.values(garminDays), today))?.level,
    [garminDays, today, normalChosenFor],
  )
  const recovery = running ? running.recovery?.level : upcoming.date === today ? todayRecovery : undefined

  if (!known) {
    return (
      <Screen title="Hareket" back="/exercises">
        <EmptyState
          icon={SearchX}
          title="Bu hareket yok"
          hint="Planda ya da kayıtlarında bulunamadı. Listeden bir hareket seç."
          action={
            <Button to="/exercises" variant="secondary">
              Hareketlere dön
            </Button>
          }
        />
      </Screen>
    )
  }

  const { unit, last, previous, best, bestE1rm, lastRpe, trainingDays, trend, history } = summary
  const lastTop = last?.topSet

  return (
    <Screen title={name} wrapTitle subtitle={REGION_LABEL[regionOf(name)]} back="/exercises">
      <TargetCard summary={forTarget} placements={placements} upcoming={upcoming} recovery={recovery} />

      {last && lastTop && (
        <Card>
          <div className="grid grid-cols-2 gap-4">
            <SetSummary label="Son" set={lastTop} date={last.date} unit={unit} />
            {best && <SetSummary label="En iyi" set={best.set} date={best.date} unit={unit} />}
          </div>
          {unit === 'kg' && bestE1rm && (
            <p className="mt-3 text-sm text-text-muted tabular-nums">
              Tahmini 1TM {formatNumber(bestE1rm.value, 1)} kg · {formatDayMonth(bestE1rm.date)}
            </p>
          )}
        </Card>
      )}

      <ExerciseCharts summary={summary} />

      {history.length > 0 ? (
        <ExerciseHistoryList days={history} />
      ) : (
        <Card title="Geçmiş">
          <EmptyState
            icon={Dumbbell}
            title="Henüz kayıt yok"
            hint="Seansta ilk setini kaydedince burada görünür."
            action={
              <Button to="/" variant="secondary">
                Bugün'e git
              </Button>
            }
          />
        </Card>
      )}

      {last && lastTop && (
        <Card flush>
          <FoldRow title="Diğer istatistikler" as="h2">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div>
                <dt className="text-text-muted">Antrenman günü</dt>
                <dd className="font-semibold tabular-nums">{trainingDays}</dd>
              </div>
              <div>
                <dt className="text-text-muted">Son efor</dt>
                <dd className="font-semibold tabular-nums">
                  {lastRpe != null ? `RPE ${formatNumber(lastRpe)} · ${rpeWord(lastRpe)}` : '—'}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-text-muted">Önceki güne göre</dt>
                <dd className="font-semibold tabular-nums">
                  {TREND_TEXT[trend]}
                  {previous?.topSet && (
                    <span className="font-normal text-text-muted">
                      {' · önce '}
                      {formatSetWithEffort(previous.topSet, unit)}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </FoldRow>
        </Card>
      )}
    </Screen>
  )
}

interface SetSummaryProps {
  label: string
  set: LoggedSet
  date: IsoDate
  unit: ExerciseUnit
}

/** "Son · 25 Ara" over the set in large numerals and its RPE. */
function SetSummary({ label, set, date, unit }: SetSummaryProps) {
  const parts = setStatParts(set, unit)
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-sm text-text-muted">
        {label} · {formatDayMonth(date)}
      </span>
      <span className="flex flex-wrap items-baseline gap-x-1">
        <span className="num text-num">{formatNumber(parts.value, 2)}</span>
        <span className="text-sm font-medium text-text-muted">{parts.unit}</span>
      </span>
      {set.rpe != null && <span className="text-sm text-text-muted tabular-nums">RPE {formatNumber(set.rpe)}</span>}
    </div>
  )
}
