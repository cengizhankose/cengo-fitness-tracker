import { Fragment, memo, useId } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ChevronRight, Footprints, Pencil, Scale, Trash2, Trophy } from 'lucide-react'
import { ActivityBlock } from '@/components/activity/ActivityBlock'
import { IconButton } from '@/components/ui'
import { cx } from '@/components/ui/cx'
import { SPORT_COLOR, SPORT_ICON } from '@/lib/activitiesMeta'
import { formatShortDate } from '@/lib/dates'
import { formatSet, formatNumber, kg } from '@/lib/format'
import type { ExerciseDay } from '@/lib/exerciseStats'
import { setKey } from '@/lib/records'
import type { TimelineDay } from '@/lib/timeline'
import type { IsoDate, RunLogEntry } from '@/types/userData'
import {
  activityLine,
  daySessionIds,
  formatTotals,
  runLine,
  strengthTitle,
  strengthTotals,
  type HistoryLookups,
} from './dayModel'
import { dayAnchorId, formatSetList } from './format'

export interface HistoryDayRowProps {
  day: TimelineDay
  isToday: boolean
  open: boolean
  /** Marks the day opened via `?date=`. */
  highlighted: boolean
  lookups: HistoryLookups
  onToggle: (date: IsoDate) => void
  onEditExercise: (exerciseDay: ExerciseDay) => void
  onRemoveRun: (run: RunLogEntry) => void
}

/**
 * One day of Geçmiş as a row of the week's surface. Folded: date, what it was and one line of
 * totals, Garmin activities and manual runs as sibling lines, the weigh-in as one small line.
 * Unfolded: coach comments first, then sets per exercise, warmups, notes and the actions.
 */
export const HistoryDayRow = memo(function HistoryDayRow({
  day,
  isToday,
  open,
  highlighted,
  lookups,
  onToggle,
  onEditExercise,
  onRemoveRun,
}: HistoryDayRowProps) {
  const panelId = useId()
  const hasStrength = day.strength.length > 0
  const weight = day.checkIn?.weightKg
  const waist = day.checkIn?.waistCm
  const expandable =
    hasStrength || day.activities.length > 0 || day.runs.length > 0 || day.checkIn?.notes != null
  const date = isToday ? `Bugün · ${formatShortDate(day.date)}` : formatShortDate(day.date)

  const summary = (
    <span className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="text-sm font-semibold text-text-muted">{date}</span>
      {hasStrength && (
        <span className="flex flex-col">
          <span className="text-base font-semibold break-words">{strengthTitle(day, lookups)}</span>
          <span className="num text-sm text-text-muted">{formatTotals(strengthTotals(day, lookups))}</span>
        </span>
      )}
      {/* Unfolded, the panel names each activity and run itself: list them here only when folded. */}
      {!open &&
        day.activities.map((a) => {
          const Icon = SPORT_ICON[a.sportGroup]
          return (
            <span key={a.id} className="flex items-start gap-2">
              <Icon size={16} aria-hidden className="mt-1 shrink-0" style={{ color: SPORT_COLOR[a.sportGroup] }} />
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
                <span className="min-w-0 text-base font-medium break-words">{a.name}</span>
                <span className="num text-sm text-text-muted">{activityLine(a)}</span>
              </span>
            </span>
          )
        })}
      {!open &&
        day.runs.map((run) => (
          <span key={run.id} className="flex items-start gap-2">
            <Footprints size={16} aria-hidden className="mt-1 shrink-0 text-run" />
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
              <span className="text-base font-medium">Koşu</span>
              <span className="num text-sm text-text-muted">{runLine(run)}</span>
            </span>
          </span>
        ))}
      {(weight != null || waist != null) && (
        <span className="num flex items-center gap-2 text-sm text-text-muted">
          <Scale size={14} aria-hidden className="shrink-0" />
          {[weight != null && `Tartı ${kg(weight)}`, waist != null && `Bel ${formatNumber(waist)} cm`]
            .filter(Boolean)
            .join(' · ')}
        </span>
      )}
    </span>
  )

  return (
    <li
      id={dayAnchorId(day.date)}
      tabIndex={-1}
      aria-current={highlighted ? 'date' : undefined}
      className={cx('scroll-mt-20 focus-visible:outline-none', highlighted && 'ring-2 ring-volt ring-inset')}
    >
      {expandable ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => onToggle(day.date)}
          className="flex min-h-tap-lg w-full items-start gap-3 px-4 py-3 text-left transition-colors active:bg-raised"
        >
          {summary}
          <ChevronDown
            size={20}
            aria-hidden
            className={cx('mt-0.5 shrink-0 text-text-faint transition-transform motion-reduce:transition-none', open && 'rotate-180')}
          />
        </button>
      ) : (
        <div className="flex px-4 py-3">{summary}</div>
      )}
      {expandable && open && <DayPanel id={panelId} day={day} lookups={lookups} onEditExercise={onEditExercise} onRemoveRun={onRemoveRun} />}
    </li>
  )
})

function DayPanel({
  id,
  day,
  lookups,
  onEditExercise,
  onRemoveRun,
}: {
  id: string
  day: TimelineDay
  lookups: HistoryLookups
  onEditExercise: (exerciseDay: ExerciseDay) => void
  onRemoveRun: (run: RunLogEntry) => void
}) {
  const summaries = daySessionIds(day).filter((sid) => lookups.finishedSessions[sid] != null)
  return (
    <div id={id} className="flex flex-col gap-5 px-4 pb-4">
      {day.activities.map((a) => (
        <ActivityBlock key={a.id} activity={a} />
      ))}

      {day.strength.length > 0 && (
        <ul aria-label="Kuvvet" className="-my-1 divide-y divide-border">
          {day.strength.map((ex) => (
            <StrengthRow key={ex.exerciseName} exerciseDay={ex} lookups={lookups} onEdit={() => onEditExercise(ex)} />
          ))}
        </ul>
      )}

      {day.runs.length > 0 && (
        <ul aria-label="Koşu" className="-my-1 divide-y divide-border">
          {day.runs.map((run) => (
            <li key={run.id} className="flex items-start gap-2 py-1">
              <div className="min-w-0 flex-1 py-2">
                <p className="font-semibold">Koşu</p>
                <p className="num text-base">{runLine(run)}</p>
                {run.notes && <p className="text-sm text-text-muted">{run.notes}</p>}
              </div>
              <IconButton icon={Trash2} variant="danger" aria-label="Koşuyu sil" onClick={() => onRemoveRun(run)} />
            </li>
          ))}
        </ul>
      )}

      {day.checkIn?.notes && <p className="text-sm text-text-muted">Tartı notu: {day.checkIn.notes}</p>}

      {summaries.map((sid) => (
        <Link
          key={sid}
          to={`/session/summary/${encodeURIComponent(sid)}`}
          className="-mx-2 inline-flex min-h-tap items-center gap-2 self-start rounded-sm px-2 text-sm font-semibold text-volt"
        >
          Seans özetini aç
          <ChevronRight size={16} aria-hidden />
        </Link>
      ))}
    </div>
  )
}

function StrengthRow({
  exerciseDay,
  lookups,
  onEdit,
}: {
  exerciseDay: ExerciseDay
  lookups: HistoryLookups
  onEdit: () => void
}) {
  const { exerciseName, unit, sets, workingSets } = exerciseDay
  const warmups = sets.filter((s) => s.kind === 'warmup')
  const recordSets = workingSets.filter((s) => lookups.records.has(setKey(s.entryId, s.setIndex)))
  const notes = exerciseDay.entryIds
    .map((eid) => lookups.entries.get(eid)?.progressionNote)
    .filter((n): n is string => !!n)
  return (
    <li className="flex items-start gap-2 py-1">
      <div className="min-w-0 flex-1 py-1">
        <Link
          to={`/exercises/${encodeURIComponent(exerciseName)}`}
          className="inline-flex min-h-tap items-center font-semibold break-words underline-offset-4 active:underline"
        >
          {exerciseName}
        </Link>
        {workingSets.length > 0 && <SetList className="num text-base" text={formatSetList(workingSets, unit)} />}
        {recordSets.length > 0 && (
          <p className="num flex items-center gap-1.5 text-sm text-success">
            <Trophy size={14} aria-hidden className="shrink-0" />
            Rekor · {recordSets.map((s) => formatSet(s, unit)).join(', ')}
          </p>
        )}
        {warmups.length > 0 && (
          <SetList className="num text-sm text-text-muted" text={`Isınma: ${formatSetList(warmups, unit)}`} />
        )}
        {exerciseDay.splitFromSuperset && <p className="text-sm text-text-muted">Superset'ten ayrı yapıldı</p>}
        {notes.map((n) => (
          <p key={n} className="text-sm text-text-muted">
            {n}
          </p>
        ))}
      </div>
      <IconButton icon={Pencil} aria-label={`${exerciseName} düzenle`} onClick={onEdit} />
    </li>
  )
}

/** A set list that only breaks between sets, never inside "40 kg × 10 (RPE 8)". */
function SetList({ text, className }: { text: string; className: string }) {
  const parts = text.split(', ')
  return (
    <p className={className}>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && ', '}
          <span className="whitespace-nowrap">{part}</span>
        </Fragment>
      ))}
    </p>
  )
}
