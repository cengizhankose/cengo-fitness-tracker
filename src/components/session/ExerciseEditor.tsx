import { useEffect, useRef } from 'react'
import { History, Pencil, Trophy } from 'lucide-react'
import { Badge, Button, CheckRow } from '@/components/ui'
import { cx } from '@/components/ui/cx'
import { SetFields } from '@/components/strength/SetFields'
import { formatShortDate } from '@/lib/dates'
import { setKind } from '@/lib/exerciseStats'
import type { ExerciseSummary, NextTarget } from '@/lib/exerciseStats'
import { formatNumber, formatSetsReps, kg } from '@/lib/format'
import { scrollBehavior } from '@/lib/motion'
import type { SetRecord } from '@/lib/records'
import type { ExerciseUnit, PlanExercise } from '@/types/plan'
import type { StrengthSet } from '@/types/userData'
import type { DraftEdits, EditorDraft } from './editorDraft'
import { formatLoggedSet, recordBadgeText } from './sessionModel'
import type { SessionExerciseRef } from './sessionModel'

/** "Hedef 1 × 5 · 80 kg" for an exercise of the plan session. */
function targetLine(planExercise: PlanExercise, target: NextTarget): string {
  const reps = planExercise.reps === 'max' ? 'max' : (target.reps ?? planExercise.reps)
  let line = `Hedef ${formatSetsReps(planExercise.sets, reps, planExercise.unit)}`
  if (target.weightKg != null) {
    if (planExercise.unit === 'kg') line += ` · ${kg(target.weightKg)}`
    else if (planExercise.unit === 'bodyweight' && target.weightKg > 0) line += ` · +${kg(target.weightKg)}`
  }
  return line
}

/** Why the target is what it is; `adjusted` = lighter or held (plateau, recovery). */
function targetReason(planExercise: PlanExercise, target: NextTarget): { text: string; adjusted: boolean } | undefined {
  switch (target.hint) {
    case 'first':
      if (planExercise.unit !== 'kg') return undefined
      return {
        text: planExercise.startKg != null ? 'Şimdiki yükün' : 'İlk seans: hedef tekrarı RPE 8 ile çıkaran ağırlığı bul',
        adjusted: false,
      }
    case 'increase': {
      const by = formatNumber(target.increaseBy ?? 0, 2)
      const unit = target.unit === 'kg' ? 'kg' : target.unit === 'seconds' ? 'sn' : 'tekrar'
      return { text: `Geçen sefer kolaydı, +${by} ${unit} dene`, adjusted: false }
    }
    case 'hold':
      return target.reason ? { text: target.reason, adjusted: true } : { text: 'Geçen seferki yük', adjusted: false }
    case 'deload':
    case 'light':
      return target.reason ? { text: target.reason, adjusted: true } : undefined
  }
}

export interface ExerciseEditorProps {
  exercise: SessionExerciseRef
  /** "Set 2/3", "Tur 1/2 · Hareket 1/3", "Set 2". */
  position: string
  unit: ExerciseUnit
  stepKg?: number
  /** This session's sets of the exercise. */
  sets: StrengthSet[]
  /** Records each set broke, aligned with `sets`. */
  records: readonly (readonly SetRecord[] | undefined)[]
  /** History WITHOUT this session's own entries. */
  summary: ExerciseSummary
  target: NextTarget
  /** The draft shown (prefill plus edits, see editorDraft). */
  draft: EditorDraft
  /** Only the fields the user changed. */
  onEdit: (edits: DraftEdits) => void
  /** Opens a logged set (by its index in `sets`) for correction. */
  onEditSet: (index: number) => void
  /** The editor replaced another exercise's: bring its name into view under the header. */
  scrollIntoViewOnMount?: boolean
}

/**
 * The one editor of the running session: the current exercise with where it stands, its target
 * and why, last time, weight / reps / RPE, warmup, and the sets logged today. The draft's edits
 * live outside the screen (per session and exercise), so a rest ending, a switch or a trip to
 * the exercise's history never loses them.
 */
export function ExerciseEditor({
  exercise,
  position,
  unit,
  stepKg,
  sets,
  records,
  summary,
  target,
  draft,
  onEdit,
  onEditSet,
  scrollIntoViewOnMount = false,
}: ExerciseEditorProps) {
  const { name, planExercise } = exercise
  const ref = useRef<HTMLElement>(null)
  const lastTop = summary.last?.topSet
  const reason = planExercise ? targetReason(planExercise, target) : undefined
  const titleId = `exercise-${exercise.index}-title`

  useEffect(() => {
    if (scrollIntoViewOnMount) ref.current?.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
    // Mount only: the screen keys the editor by exercise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <section ref={ref} aria-labelledby={titleId} className="flex scroll-mt-20 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2
          id={titleId}
          tabIndex={-1}
          data-session-focus="exercise"
          className="text-xl font-bold tracking-tight break-words focus-visible:outline-none"
        >
          {name}
        </h2>
        <p className="text-sm font-medium text-text-muted tabular-nums">{position}</p>
      </div>

      {(planExercise || lastTop) && (
        <div className="flex flex-col gap-1">
          {planExercise && <p className="num text-num-sm">{targetLine(planExercise, target)}</p>}
          {reason && (
            <p className={cx('text-sm', reason.adjusted ? 'text-warning' : 'text-text-muted')}>{reason.text}</p>
          )}
          {lastTop && summary.last && (
            <p className="text-sm text-text-muted">
              Geçen sefer:{' '}
              <span className="font-semibold whitespace-nowrap text-text tabular-nums">
                {`${formatShortDate(summary.last.date)} · ${formatLoggedSet(lastTop, unit)}`}
              </span>
            </p>
          )}
        </div>
      )}

      <SetFields
        unit={unit}
        value={draft.set}
        onChange={(set) => {
          // Only what changed counts as edited: a new target still moves the other fields.
          const patch: DraftEdits = {}
          for (const key of ['weightKg', 'reps', 'rpe'] as const) {
            if (set[key] !== draft.set[key]) Object.assign(patch, { [key]: set[key] })
          }
          onEdit(patch)
        }}
        stepKg={stepKg}
        idPrefix={`set-${exercise.index}`}
      />
      <CheckRow
        label="Isınma seti"
        hint="İlerlemeye sayılmaz"
        checked={draft.warmup}
        onChange={(warmup) => onEdit({ warmup })}
      />

      {sets.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-medium text-text-muted">Bu seansın setleri</h3>
          <ul aria-label="Bu seansın setleri" className="divide-y divide-border border-y border-border">
            {sets.map((s, i) => {
              const record = recordBadgeText(records[i], unit)
              return (
                <li key={s.id ?? i}>
                  <button
                    type="button"
                    onClick={() => onEditSet(i)}
                    className="flex min-h-tap-lg w-full items-center gap-3 py-2 text-left transition-colors active:bg-raised"
                  >
                    <span className="num w-5 shrink-0 text-text-muted">{i + 1}</span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold tabular-nums">{formatLoggedSet(s, unit)}</span>
                      {setKind(s) === 'warmup' ? (
                        <Badge>Isınma</Badge>
                      ) : (
                        record && (
                          <Badge tone="success" icon={Trophy}>
                            {record}
                          </Badge>
                        )
                      )}
                    </span>
                    <Pencil size={18} aria-hidden className="shrink-0 text-text-faint" />
                    <span className="sr-only">Düzelt</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <Button variant="ghost" icon={History} to={`/exercises/${encodeURIComponent(name)}`} className="self-start">
        Geçmişi gör
      </Button>
    </section>
  )
}
