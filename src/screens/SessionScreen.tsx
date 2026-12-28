import { useCallback, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Dumbbell, ListOrdered, Pencil, Plus, Trophy, X } from 'lucide-react'
import { Badge, Button, ConfirmDialog, IconButton, Screen } from '@/components/ui'
import { AddExerciseSheet } from '@/components/session/AddExerciseSheet'
import { prefillDraft } from '@/components/session/editorDraft'
import type { EditorDraft } from '@/components/session/editorDraft'
import { ExerciseEditor } from '@/components/session/ExerciseEditor'
import { RestTimerPanel } from '@/components/session/RestTimerPanel'
import { RecoveryNotice } from '@/components/session/RecoveryNotice'
import { primeRestAlarm } from '@/components/session/restAlarm'
import { SessionListSheet } from '@/components/session/SessionListSheet'
import { SessionPickerList } from '@/components/session/SessionPickerSheet'
import { SetEditSheet } from '@/components/session/SetEditSheet'
import {
  afterSave,
  formatLoggedSet,
  groupMembers,
  planExercisesByName,
  positionLabel,
  recordBadgeText,
  sessionLayout,
} from '@/components/session/sessionModel'
import { useStartSession } from '@/components/session/useStartSession'
import { useTapGuard } from '@/components/session/useTapGuard'
import { toStrengthSet } from '@/components/strength/setDraft'
import { toLocalISODate } from '@/lib/dates'
import { exerciseSummary, exerciseUnit, nextTarget, sessionEntries, sessionProgress, setKind } from '@/lib/exerciseStats'
import { defaultSessionForDate, findPlanExercise, sessionById } from '@/lib/plan'
import { exerciseRecords, setKey } from '@/lib/records'
import { useStore } from '@/store'
import { useRecoveryOverrideStore } from '@/store/recoveryOverride'
import { useActiveSession, useStrengthLog } from '@/store/selectors'
import { useToast } from '@/store/toast'
import type { ActiveSession, SavedSetRef, StrengthSet } from '@/types/userData'

/** Working sets in a set list (warmups never count toward progress). */
function workingDoneIn(sets: readonly StrengthSet[] | undefined): number {
  return sets?.filter((s) => setKind(s) === 'working').length ?? 0
}

/** `/session`: the running workout, or the session picker when none runs. */
export function SessionScreen() {
  const active = useActiveSession()
  return active ? <RunningSession active={active} /> : <PickSession />
}

function PickSession() {
  const start = useStartSession()
  const suggested = defaultSessionForDate(toLocalISODate())
  const suggestedSession = suggested ? sessionById(suggested) : undefined

  return (
    <Screen
      title="Antrenman"
      subtitle="Bir seans seç"
      back="/"
      footer={
        suggestedSession && (
          <Button size="lg" fullWidth icon={Dumbbell} onClick={() => start(suggestedSession.id)}>
            {`${suggestedSession.title} başlat`}
          </Button>
        )
      }
    >
      <SessionPickerList suggested={suggested} />
    </Screen>
  )
}

/**
 * "Kaydedildi · 45 kg × 8" (with the exercise when the editor stands elsewhere), a record, and
 * "Düzelt". The set itself never breaks across lines.
 */
function SavedLine({
  exercise,
  set,
  record,
  onEdit,
}: {
  exercise?: string
  set: string
  record?: string
  onEdit: () => void
}) {
  return (
    <div className="flex items-center gap-2">
      <Check size={18} aria-hidden className="shrink-0 text-success" />
      <p className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span>
          <span className="text-text-muted">Kaydedildi · </span>
          {exercise && <span className="font-semibold">{`${exercise} · `}</span>}
          <span className="font-semibold whitespace-nowrap tabular-nums">{set}</span>
        </span>
        {record && (
          <Badge tone="success" icon={Trophy}>
            {record}
          </Badge>
        )}
      </p>
      <Button variant="ghost" icon={Pencil} onClick={onEdit} className="-mr-2 shrink-0 px-2!">
        Düzelt
      </Button>
    </div>
  )
}

function RunningSession({ active }: { active: ActiveSession }) {
  const navigate = useNavigate()
  const strengthLog = useStrengthLog()
  const pushToast = useToast((s) => s.push)
  const setSessionIndex = useStore((s) => s.setSessionIndex)
  const upsertSessionSets = useStore((s) => s.upsertSessionSets)
  const addSessionExercise = useStore((s) => s.addSessionExercise)
  const setSupersetSplit = useStore((s) => s.setSupersetSplit)
  const finishSession = useStore((s) => s.finishSession)
  const discardSession = useStore((s) => s.discardSession)
  const startRest = useStore((s) => s.startRest)
  const skipRest = useStore((s) => s.skipRest)
  const clearSessionRecovery = useStore((s) => s.clearSessionRecovery)
  const chooseNormalPlan = useRecoveryOverrideStore((s) => s.setNormal)

  const [listOpen, setListOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [exitOpen, setExitOpen] = useState(false)
  /** The logged set open in SetEditSheet, and the one waiting for a delete confirmation. */
  const [editing, setEditing] = useState<SavedSetRef>()
  const [deleting, setDeleting] = useState<SavedSetRef>()
  /** The next set of each exercise as entered so far; absent = the prefill. */
  const [drafts, setDrafts] = useState<Record<string, EditorDraft>>({})
  /** "Bir set daha" (or a switch) after the plan was done: the footer offers "Seti kaydet" again. */
  const [extra, setExtra] = useState(false)
  /** The set saved without a rest after it (superset member, the plan's last set). */
  const [savedNoRest, setSavedNoRest] = useState<SavedSetRef>()
  const [announcement, setAnnouncement] = useState('')

  const session = sessionById(active.planSessionId)
  const names = active.exerciseNames
  const splitExercises = active.splitExercises
  const groups = useMemo(() => sessionLayout(names, session, splitExercises), [names, session, splitExercises])
  const planByName = useMemo(() => planExercisesByName(session), [session])
  const flat = useMemo(() => groups.flatMap(groupMembers), [groups])
  const current = flat.find((ex) => ex.index === active.currentIndex) ?? flat[0]
  /** The editor has switched exercise since the screen opened (a fresh screen starts at the top). */
  const [openedOn] = useState(active.currentIndex)
  const [switched, setSwitched] = useState(false)
  if (!switched && active.currentIndex !== openedOn) setSwitched(true)

  /** This session's sets per exercise — read from the store, never kept locally. */
  const setsByName = useMemo(
    () =>
      new Map(
        names.map((name) => [name, sessionEntries(strengthLog, active.id, name).flatMap((e) => e.sets)]),
      ),
    [strengthLog, active.id, names],
  )
  const workingDone = useCallback((name: string) => workingDoneIn(setsByName.get(name)), [setsByName])
  const unitOf = useCallback(
    (name: string) => planByName.get(name)?.unit ?? exerciseUnit(name),
    [planByName],
  )
  /** Records each of this exercise's sets broke, aligned with its sets (derived, never stored). */
  const recordsOf = useCallback(
    (name: string) => {
      const records = exerciseRecords(strengthLog, name)
      return sessionEntries(strengthLog, active.id, name).flatMap((e) =>
        e.sets.map((_, i) => records.get(setKey(e.id, i))),
      )
    },
    [strengthLog, active.id],
  )

  const { progressText, planComplete, setsLeft } = useMemo(() => {
    if (session) {
      const progress = sessionProgress(session, strengthLog, active.id)
      const doneCount = progress.exercises.filter((e) => e.done).length
      return {
        progressText: `${doneCount}/${progress.exercises.length} hareket`,
        planComplete: progress.complete,
        setsLeft: progress.total - progress.done,
      }
    }
    return { progressText: `${names.length} hareket`, planComplete: false, setsLeft: 0 }
  }, [session, strengthLog, active.id, names.length])

  // ---- The current exercise's editor ----
  /** "Last time" excludes this session, so a light set logged now never becomes the target. */
  const editor = useMemo(() => {
    if (!current) return undefined
    const sets = setsByName.get(current.name) ?? []
    const summary = exerciseSummary(
      strengthLog.filter((e) => e.sessionId !== active.id),
      current.name,
    )
    const unit = current.planExercise?.unit ?? summary.unit
    const target = nextTarget(current.planExercise, summary, { recovery: active.recovery?.level })
    const prefill = prefillDraft(current.planExercise, sets, summary, target)
    return { sets, summary, unit, target, prefill }
  }, [current, setsByName, strengthLog, active.id, active.recovery?.level])
  const draft = current && editor ? (drafts[current.name] ?? editor.prefill) : undefined
  const nextSet =
    editor && draft ? toStrengthSet(editor.unit, draft.set, draft.warmup ? 'warmup' : 'working') : undefined
  const position = current ? positionLabel(groups, current, workingDone) : ''

  // ---- Footer: exactly one of save / rest / plan complete ----
  // A rest that ran out while the app was closed ends at once (RestTimerPanel's expiry).
  const resting = active.rest !== undefined
  const footerState = !current ? 'empty' : resting ? 'rest' : planComplete && !extra ? 'complete' : 'save'
  const loggedCount = useMemo(() => [...setsByName.values()].reduce((n, s) => n + s.length, 0), [setsByName])
  const guard = useTapGuard(`${footerState}:${active.currentIndex}:${loggedCount}`)

  /** A logged set by reference: its exercise's sets, index and record text. */
  function findSet(ref: SavedSetRef | undefined) {
    if (!ref) return undefined
    const sets = setsByName.get(ref.exerciseName)
    const index = sets?.findIndex((s) => s.id === ref.setId) ?? -1
    if (!sets || index < 0) return undefined
    const unit = unitOf(ref.exerciseName)
    return {
      ref,
      sets,
      index,
      set: sets[index]!,
      unit,
      record: recordBadgeText(recordsOf(ref.exerciseName)[index], unit),
    }
  }

  function savedLine(ref: SavedSetRef | undefined): ReactNode {
    const found = findSet(ref)
    if (!found) return null
    const set = formatLoggedSet(found.set, found.unit)
    const exercise = found.ref.exerciseName === current?.name ? undefined : found.ref.exerciseName
    return <SavedLine exercise={exercise} set={set} record={found.record} onEdit={() => setEditing(found.ref)} />
  }

  function writeSets(name: string, sets: StrengthSet[]) {
    upsertSessionSets({ sessionId: active.id, date: active.date, exerciseName: name, sets })
  }

  function select(index: number) {
    setSessionIndex(index)
    setExtra(true)
  }

  function logSet() {
    if (!current || !editor || !nextSet || !guard.allow()) return
    guard.stamp()
    const name = current.name
    writeSets(name, [...editor.sets, nextSet])

    const log = useStore.getState().strengthLog
    const entry = log.find((e) => e.sessionId === active.id && e.exerciseName === name)
    const savedId = entry?.sets.at(-1)?.id
    const ref = savedId ? { exerciseName: name, setId: savedId } : undefined
    const record =
      entry && recordBadgeText(exerciseRecords(log, name).get(setKey(entry.id, entry.sets.length - 1)), editor.unit)
    setAnnouncement(
      `Kaydedildi · ${name} · ${entry?.sets.length ?? 1}. set · ${formatLoggedSet(nextSet, editor.unit)}${record ? ` · ${record}` : ''}`,
    )
    // The next set of this exercise starts from what was just saved.
    setDrafts((all) => {
      const next = { ...all }
      delete next[name]
      return next
    })
    setExtra(false)

    const done = (n: string) => workingDoneIn(sessionEntries(log, active.id, n).flatMap((e) => e.sets))
    const completesPlan = session !== undefined && !planComplete && sessionProgress(session, log, active.id).complete
    const next = afterSave(groups, done, name, setKind(nextSet), completesPlan)
    if (next.restSeconds !== undefined) {
      // Inside the "Seti kaydet" tap: the only moment iOS lets the page arm the end-of-rest beep.
      primeRestAlarm()
      startRest(next.restSeconds, ref)
      setSavedNoRest(undefined)
    } else {
      skipRest()
      setSavedNoRest(ref)
    }
    if (next.nextIndex !== undefined) setSessionIndex(next.nextIndex)
  }

  const nextText =
    planComplete && current
      ? 'Seansı bitir'
      : current
        ? `${current.name} · ${position}`
        : ''

  const onRestExpire = useCallback(() => {
    skipRest()
    setAnnouncement(`Dinlenme bitti. Sırada: ${nextText}`)
  }, [skipRest, nextText])

  function addExercise(name: string) {
    setAddOpen(false)
    setListOpen(false)
    addSessionExercise(name)
    const index = useStore.getState().activeSession?.exerciseNames.indexOf(name) ?? -1
    if (index >= 0) select(index)
  }

  /** A session that logged any set ends on its summary; an empty one goes back to Bugün. */
  function finish() {
    const logged = useStore.getState().strengthLog.some((e) => e.sessionId === active.id)
    finishSession()
    if (logged) navigate(`/session/summary/${encodeURIComponent(active.id)}`, { replace: true })
    else {
      pushToast('Kayıt yok, seans kapatıldı')
      navigate('/')
    }
  }

  function leave() {
    discardSession()
    pushToast('Seans bırakıldı, kayıtlar kalır')
    navigate('/')
  }

  /** Finishing before the plan is done (or a free session) asks first. */
  function requestFinish() {
    setListOpen(false)
    if (session && planComplete) finish()
    else setExitOpen(true)
  }

  function backToNormal() {
    clearSessionRecovery()
    chooseNormalPlan(active.date)
    // Untouched drafts follow the normal targets again.
    setDrafts({})
  }

  /** After a deletion or a change to warmup, the exercise that lost the set is current again. */
  function lostSet(name: string) {
    const index = names.indexOf(name)
    if (index >= 0) setSessionIndex(index)
  }

  const editingSet = findSet(editing)
  const deletingSet = findSet(deleting)
  const freeSession = session === undefined

  let footer: ReactNode
  if (footerState === 'empty') {
    footer = (
      <Button size="lg" fullWidth icon={Plus} onClick={() => setAddOpen(true)}>
        Hareket ekle
      </Button>
    )
  } else if (footerState === 'rest' && active.rest) {
    footer = (
      <RestTimerPanel
        rest={active.rest}
        saved={savedLine(active.rest.setRef)}
        next={nextText}
        guard={guard}
        onExpire={onRestExpire}
      />
    )
  } else if (footerState === 'complete') {
    footer = (
      <div className="flex flex-col gap-2">
        {savedLine(savedNoRest)}
        <p className="text-sm font-medium text-success">Plan tamam</p>
        <div className="grid grid-cols-2 gap-2">
          <Button
            size="lg"
            variant="secondary"
            onClick={() => {
              if (!guard.allow()) return
              setSavedNoRest(undefined)
              setExtra(true)
            }}
          >
            Bir set daha
          </Button>
          <Button size="lg" onClick={() => guard.allow() && finish()}>
            Seansı bitir
          </Button>
        </div>
      </div>
    )
  } else {
    footer = (
      <div className="flex flex-col gap-2">
        {savedLine(savedNoRest)}
        <Button size="lg" fullWidth disabled={!nextSet} onClick={logSet}>
          Seti kaydet
        </Button>
      </div>
    )
  }

  return (
    <Screen
      title={session?.title ?? 'Serbest antrenman'}
      subtitle={<span className="tabular-nums">{progressText}</span>}
      action={
        <>
          <Button variant="ghost" icon={ListOrdered} onClick={() => setListOpen(true)} className="px-3!">
            Liste
          </Button>
          {freeSession ? (
            <Button variant="ghost" onClick={() => setExitOpen(true)} className="px-3!">
              Bitir
            </Button>
          ) : (
            <IconButton icon={X} aria-label="Seanstan çık" onClick={() => setExitOpen(true)} />
          )}
        </>
      }
      footer={
        <div key={footerState} className="animate-fade-in motion-reduce:animate-none">
          {footer}
        </div>
      }
    >
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {active.recovery && <RecoveryNotice recovery={active.recovery} onNormal={backToNormal} />}

      {current && editor && draft ? (
        <ExerciseEditor
          key={current.name}
          exercise={current}
          position={position}
          unit={editor.unit}
          stepKg={(current.planExercise ?? findPlanExercise(current.name))?.stepKg}
          sets={editor.sets}
          records={recordsOf(current.name)}
          summary={editor.summary}
          target={editor.target}
          prefill={editor.prefill}
          draft={draft}
          onDraftChange={(d) => setDrafts((all) => ({ ...all, [current.name]: d }))}
          onEditSet={(i) => {
            const id = editor.sets[i]?.id
            if (id) setEditing({ exerciseName: current.name, setId: id })
          }}
          scrollIntoViewOnMount={switched}
        />
      ) : (
        <div className="flex flex-col gap-1 pt-4">
          <h2 className="text-xl font-bold">Henüz hareket yok</h2>
          <p className="text-base text-text-muted">İlk hareketini ekleyerek başla.</p>
        </div>
      )}

      <SessionListSheet
        open={listOpen}
        onClose={() => setListOpen(false)}
        groups={groups}
        currentIndex={active.currentIndex}
        setsByName={setsByName}
        unitOf={unitOf}
        onPick={(index) => {
          setListOpen(false)
          select(index)
        }}
        onSplit={setSupersetSplit}
        onAdd={() => {
          setListOpen(false)
          setAddOpen(true)
        }}
        onFinish={requestFinish}
        onLeave={() => {
          setListOpen(false)
          setExitOpen(true)
        }}
      />

      <AddExerciseSheet open={addOpen} onClose={() => setAddOpen(false)} sessionNames={names} onPick={addExercise} />

      {editingSet && (
        <SetEditSheet
          key={editingSet.ref.setId}
          exerciseName={editingSet.ref.exerciseName}
          number={editingSet.index + 1}
          set={editingSet.set}
          unit={editingSet.unit}
          stepKg={(planByName.get(editingSet.ref.exerciseName) ?? findPlanExercise(editingSet.ref.exerciseName))?.stepKg}
          onClose={() => setEditing(undefined)}
          onSave={(updated) => {
            const { ref, sets, index, set } = editingSet
            setEditing(undefined)
            writeSets(
              ref.exerciseName,
              sets.map((s, i) => (i === index ? updated : s)),
            )
            if (setKind(set) === 'working' && setKind(updated) === 'warmup') lostSet(ref.exerciseName)
          }}
          onDelete={() => {
            setEditing(undefined)
            setDeleting(editingSet.ref)
          }}
        />
      )}
      <ConfirmDialog
        open={deletingSet !== undefined}
        destructive
        title="Set silinsin mi?"
        message={deletingSet ? `${deletingSet.ref.exerciseName} · ${formatLoggedSet(deletingSet.set, deletingSet.unit)}` : undefined}
        confirmLabel="Sil"
        onCancel={() => setDeleting(undefined)}
        onConfirm={() => {
          setDeleting(undefined)
          if (!deletingSet) return
          writeSets(
            deletingSet.ref.exerciseName,
            deletingSet.sets.filter((_, i) => i !== deletingSet.index),
          )
          lostSet(deletingSet.ref.exerciseName)
        }}
      />

      <ConfirmDialog
        open={exitOpen}
        title="Seansı bitir?"
        message={
          <>
            <span className="block">
              {session && !planComplete
                ? `Planda ${setsLeft} set kaldı. Kaydettiğin setler kalır.`
                : 'Bitirince antrenman sayılır.'}
            </span>
            <span className="mt-2 block">Bitirmeden çıkarsan kayıtlar kalır, antrenman sayılmaz.</span>
            <Button variant="secondary" fullWidth className="mt-4" onClick={leave}>
              Bitirmeden çık
            </Button>
          </>
        }
        confirmLabel="Seansı bitir"
        onConfirm={finish}
        onCancel={() => setExitOpen(false)}
      />
    </Screen>
  )
}
