import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { History, Plus, SearchX } from 'lucide-react'
import { AddEntrySheet } from '@/components/history/AddEntrySheet'
import { EditExerciseDaySheet } from '@/components/history/EditExerciseDaySheet'
import { HistoryDayRow } from '@/components/history/HistoryDayRow'
import { buildLookups } from '@/components/history/dayModel'
import { dayAnchorId } from '@/components/history/format'
import {
  Button,
  ConfirmDialog,
  EmptyState,
  FilterChips,
  IconButton,
  Screen,
  SectionTitle,
} from '@/components/ui'
import { formatActivityDistance } from '@/lib/activities'
import { formatShortDate, toLocalISODate } from '@/lib/dates'
import type { ExerciseDay } from '@/lib/exerciseStats'
import {
  TIMELINE_FILTER_LABEL,
  buildTimeline,
  filterTimeline,
  groupTimelineByWeek,
} from '@/lib/timeline'
import type { TimelineFilter } from '@/lib/timeline'
import { useStore } from '@/store'
import { useActivitiesStore } from '@/store/activities'
import { useCheckIns, useRunLog, useStrengthLog } from '@/store/selectors'
import { useToast } from '@/store/toast'
import type { IsoDate, RunLogEntry } from '@/types/userData'

/** Days rendered per "Daha fazla göster" step. */
const PAGE_DAYS = 30
const FILTERS: readonly TimelineFilter[] = ['all', 'strength', 'run', 'other']
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Geçmiş — everything ever recorded, newest first, grouped by week: one folded row per day
 * (what it was and its totals; Garmin activities, manual runs and the weigh-in as sibling
 * lines). Today starts unfolded. `?date=YYYY-MM-DD` scrolls to, unfolds and marks a day.
 */
export function HistoryScreen() {
  const today = toLocalISODate()
  const strengthLog = useStrengthLog()
  const runLog = useRunLog()
  const checkIns = useCheckIns()
  const finishedSessions = useStore((s) => s.finishedSessions)
  const activityMap = useActivitiesStore((s) => s.activities)
  const removeRunEntry = useStore((s) => s.removeRunEntry)
  const pushToast = useToast((s) => s.push)

  const [searchParams, setSearchParams] = useSearchParams()
  const dateParam = searchParams.get('date')
  const targetDate = dateParam && ISO_DATE.test(dateParam) ? dateParam : undefined

  const [filter, setFilter] = useState<TimelineFilter>('all')
  const [pages, setPages] = useState(1)
  /** Days folded or unfolded by hand; the rest follow the default (today, the `?date=` day). */
  const [toggled, setToggled] = useState<ReadonlyMap<IsoDate, boolean>>(new Map())
  const [editing, setEditing] = useState<ExerciseDay>()
  const [adding, setAdding] = useState(false)
  const [runToRemove, setRunToRemove] = useState<RunLogEntry>()
  const scrolledTo = useRef<string | undefined>(undefined)

  const timeline = useMemo(
    () =>
      buildTimeline({ strengthLog, runLog, activities: Object.values(activityMap), checkIns }),
    [strengthLog, runLog, activityMap, checkIns],
  )
  const lookups = useMemo(() => buildLookups(strengthLog, finishedSessions), [strengthLog, finishedSessions])
  const chips = useMemo(
    () =>
      FILTERS.map((f) => ({
        value: f,
        label: TIMELINE_FILTER_LABEL[f],
        count: filterTimeline(timeline, f).length,
      })),
    [timeline],
  )
  const days = useMemo(() => filterTimeline(timeline, filter), [timeline, filter])

  const targetIndex = targetDate ? days.findIndex((d) => d.date === targetDate) : -1
  const limit = Math.max(pages * PAGE_DAYS, Math.ceil((targetIndex + 1) / PAGE_DAYS) * PAGE_DAYS)
  const weeks = useMemo(() => groupTimelineByWeek(days.slice(0, limit), today), [days, limit, today])

  useEffect(() => {
    if (!targetDate || targetIndex < 0 || scrolledTo.current === targetDate) return
    const el = document.getElementById(dayAnchorId(targetDate))
    if (!el) return
    scrolledTo.current = targetDate
    el.scrollIntoView({ block: 'start' })
    el.focus({ preventScroll: true })
  }, [targetDate, targetIndex])

  const isOpen = (date: IsoDate) => toggled.get(date) ?? (date === today || date === targetDate)
  const toggle = useCallback(
    (date: IsoDate) =>
      setToggled((prev) => {
        const next = new Map(prev)
        next.set(date, !(prev.get(date) ?? (date === today || date === targetDate)))
        return next
      }),
    [today, targetDate],
  )

  function showDate(date: IsoDate) {
    setAdding(false)
    setFilter('all')
    scrolledTo.current = undefined
    setToggled((prev) => new Map(prev).set(date, true))
    setSearchParams({ date }, { replace: true })
  }

  function confirmRemoveRun() {
    if (!runToRemove) return
    removeRunEntry(runToRemove.id)
    setRunToRemove(undefined)
    pushToast('Silindi', 'success')
  }

  return (
    <Screen
      title="Geçmiş"
      titleSize="lg"
      action={
        <IconButton icon={Plus} variant="primary" aria-label="Kayıt ekle" onClick={() => setAdding(true)} />
      }
    >
      {timeline.length === 0 ? (
        <EmptyState
          icon={History}
          title="Henüz kayıt yok"
          hint="Antrenmanlar, koşular ve tartılar burada birikir. Geçmiş bir kaydı + ile ekleyebilirsin."
        />
      ) : (
        <>
          <FilterChips
            label="Kayıt türü"
            options={chips}
            value={filter}
            onChange={(f) => {
              setFilter(f)
              setPages(1)
            }}
          />

          {days.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Bu filtrede kayıt yok"
              action={
                <Button variant="secondary" onClick={() => setFilter('all')}>
                  Tümünü göster
                </Button>
              }
            />
          ) : (
            weeks.map((week) => (
              <section key={week.start} aria-labelledby={`hafta-${week.start}`} className="flex flex-col gap-2">
                <SectionTitle id={`hafta-${week.start}`}>{week.label}</SectionTitle>
                <ol className="divide-y divide-border overflow-hidden rounded-lg bg-card">
                  {week.days.map((day) => (
                    <HistoryDayRow
                      key={day.date}
                      day={day}
                      isToday={day.date === today}
                      open={isOpen(day.date)}
                      highlighted={day.date === targetDate}
                      lookups={lookups}
                      onToggle={toggle}
                      onEditExercise={setEditing}
                      onRemoveRun={setRunToRemove}
                    />
                  ))}
                </ol>
              </section>
            ))
          )}

          {days.length > limit && (
            <Button variant="secondary" fullWidth onClick={() => setPages(Math.ceil(limit / PAGE_DAYS) + 1)}>
              Daha fazla göster
            </Button>
          )}
        </>
      )}

      {editing && (
        <EditExerciseDaySheet
          key={`${editing.date}:${editing.exerciseName}`}
          exerciseDay={editing}
          onClose={() => setEditing(undefined)}
        />
      )}
      {adding && <AddEntrySheet onClose={() => setAdding(false)} onSaved={showDate} />}
      <ConfirmDialog
        open={runToRemove != null}
        destructive
        title="Koşu silinsin mi?"
        message={
          runToRemove &&
          `${formatShortDate(runToRemove.date)} · ${formatActivityDistance(runToRemove.distanceKm)}`
        }
        confirmLabel="Sil"
        onConfirm={confirmRemoveRun}
        onCancel={() => setRunToRemove(undefined)}
      />
    </Screen>
  )
}
