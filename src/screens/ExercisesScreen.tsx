import { useId, useMemo, useState } from 'react'
import { Gauge, SearchX } from 'lucide-react'
import { Button, Card, EmptyState, FilterChips, Screen, SectionTitle, TextField } from '@/components/ui'
import type { ChipOption } from '@/components/ui'
import { ExerciseRow } from '@/components/exercise/ExerciseRow'
import { rowDecision } from '@/components/exercise/exerciseView'
import { toLocalISODate } from '@/lib/dates'
import { REGION_LABEL, filterGroups, groupExercises } from '@/lib/exerciseGroups'
import type { RegionKey } from '@/lib/exerciseGroups'
import { allExerciseSummaries, nextTarget, targetSummary } from '@/lib/exerciseStats'
import { RECOVERY_EFFECT, readiness, sessionRecovery } from '@/lib/readiness'
import { exerciseRecords, setKey } from '@/lib/records'
import { useGarminDailyStore } from '@/store/garminDaily'
import { useRecoveryOverrideStore } from '@/store/recoveryOverride'
import { useActiveSession, useStrengthLog } from '@/store/selectors'

type RegionFilter = RegionKey | 'all'

/** Hareketler — find an exercise: search, region, grouped rows with the last set and a badge only when it matters. */
export function ExercisesScreen() {
  const strengthLog = useStrengthLog()
  const active = useActiveSession()
  const garminDays = useGarminDailyStore((s) => s.days)
  const normalChosenFor = useRecoveryOverrideStore((s) => s.date)
  const today = toLocalISODate()
  const [query, setQuery] = useState('')
  const [region, setRegion] = useState<RegionFilter>('all')
  const idPrefix = useId()

  const recovery = useMemo(
    () => (normalChosenFor === today ? undefined : sessionRecovery(readiness(Object.values(garminDays), today))),
    [garminDays, today, normalChosenFor],
  )
  const overviews = useMemo(() => allExerciseSummaries(strengthLog), [strengthLog])
  const rows = useMemo(
    () =>
      new Map(
        overviews.map((o) => {
          const { last } = o.summary
          const records = last ? exerciseRecords(strengthLog, o.exerciseName) : undefined
          const recordOnLastDay = last?.workingSets.some((s) => records?.has(setKey(s.entryId, s.setIndex))) ?? false
          // The target reads past the running session's own sets and, for its exercises, uses
          // that session's recovery adjustment, as Seans does.
          const running = active?.exerciseNames.includes(o.exerciseName) ? active : undefined
          const forTarget = active
            ? targetSummary(strengthLog, o.exerciseName, { excludeSessionId: active.id })
            : o.summary
          const level = running ? running.recovery?.level : recovery?.level
          const target = nextTarget(o.planExercise, forTarget, { recovery: level })
          return [o.exerciseName, { overview: o, decision: rowDecision(target, recordOnLastDay) }] as const
        }),
      ),
    [overviews, strengthLog, recovery?.level, active],
  )
  const groups = useMemo(() => groupExercises(overviews.map((o) => o.exerciseName)), [overviews])
  const logged = useMemo(() => overviews.filter((o) => o.summary.trainingDays > 0).length, [overviews])

  const chips = useMemo<ChipOption<RegionFilter>[]>(
    () => [
      { value: 'all', label: 'Tümü' },
      ...groups.map((g) => ({ value: g.region, label: REGION_LABEL[g.region], count: g.exercises.length })),
    ],
    [groups],
  )

  // Within a region, exercises with history come first; plan order is kept otherwise.
  const visible = useMemo(
    () =>
      filterGroups(groups, query)
        .filter((g) => region === 'all' || g.region === region)
        .map((g) => {
          const items = g.exercises.flatMap((name) => rows.get(name) ?? [])
          const trained = (r: (typeof items)[number]) => r.overview.summary.trainingDays > 0
          return { region: g.region, items: [...items.filter(trained), ...items.filter((r) => !trained(r))] }
        }),
    [groups, query, region, rows],
  )

  return (
    <Screen title="Hareketler" titleSize="lg" subtitle={`${overviews.length} hareket · ${logged} kayıtlı`}>
      <TextField
        type="search"
        label="Hareket ara"
        value={query}
        onChange={setQuery}
        placeholder="ör. Bench"
        autoComplete="off"
        enterKeyHint="search"
      />
      <FilterChips label="Bölge" options={chips} value={region} onChange={setRegion} />

      {recovery && (
        <p className="flex items-start gap-2 px-1 text-sm text-warning">
          <Gauge size={16} aria-hidden className="mt-0.5 shrink-0" />
          Toparlanma düşük: {RECOVERY_EFFECT[recovery.level]}.
        </p>
      )}
      {logged === 0 && (
        <div className="flex flex-col items-start gap-2 px-1">
          <p className="text-sm text-text-muted">
            Henüz kayıt yok. İlk seansı başlatınca son setler ve öneriler burada görünür.
          </p>
          <Button to="/" variant="secondary">
            Bugün'e git
          </Button>
        </div>
      )}

      {visible.length === 0 ? (
        <EmptyState icon={SearchX} title="Sonuç yok" hint="Başka bir isim dene ya da Tümü'ne dön." />
      ) : (
        visible.map((g) => {
          const headingId = `${idPrefix}-${g.region}`
          return (
            <section key={g.region} aria-labelledby={headingId} className="flex flex-col gap-2">
              <SectionTitle id={headingId} aside={g.items.length}>
                {REGION_LABEL[g.region]}
              </SectionTitle>
              <Card as="div" flush>
                {g.items.map(({ overview, decision }) => (
                  <ExerciseRow key={overview.exerciseName} summary={overview.summary} decision={decision} />
                ))}
              </Card>
            </section>
          )
        })
      )}
    </Screen>
  )
}
