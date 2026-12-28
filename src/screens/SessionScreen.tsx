import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, Dumbbell, ListOrdered, Pencil, Plus, Trophy, X } from 'lucide-react'
import { Badge, Button, ConfirmDialog, IconButton, Screen } from '@/components/ui'
import { AddExerciseSheet } from '@/components/session/AddExerciseSheet'
import { applyEdits, prefillDraft, useDraftEdits } from '@/components/session/editorDraft'
import type { DraftEdits } from '@/components/session/editorDraft'
import { ExerciseEditor } from '@/components/session/ExerciseEditor'
import { RestTimerPanel } from '@/components/session/RestTimerPanel'
import { RecoveryNotice } from '@/components/session/RecoveryNotice'
import { primeRestAlarm } from '@/components/session/restAlarm'
import { SessionListSheet } from '@/components/session/SessionListSheet'
import { SessionPickerList } from '@/components/session/SessionPickerSheet'
import { SetEditSheet } from '@/components/session/SetEditSheet'
import {
  activeProgressText,
  activeSessionProgress,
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
import type { ActiveSession, SavedSetRef, SetKind, StrengthLogEntry, StrengthSet } from '@/types/userData'

/**
 * Wall-clock ms for the tap handlers (save, correction). Kept out of the component body so the
 * React purity lint does not take those handlers for render code.
 */
function wallClock(): number {
  return Date.now()
}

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

/** No edits yet (a stable empty map for the drafts selector). */
const NO_EDITS: Record<string, DraftEdits> = {}

function RunningSession({ active }: { active: ActiveSession }) {
  const navigate = useNavigate()
  const strengthLog = useStrengthLog()
  const pushToast = useToast((s) => s.push)
  const setSessionIndex = useStore((s) => s.setSessionIndex)
  const upsertSessionSets = useStore((s) => s.upsertSessionSets)
  const addSessionExercise = useStore((s) => s.addSessionExercise)
  const setSupersetSplit = useStore((s) => s.setSupersetSplit)
  const finishSession = useStore((s) => s.finishSession)
  const startRest = useStore((s) => s.startRest)
  const skipRest = useStore((s) => s.skipRest)
  const clearSessionRecovery = useStore((s) => s.clearSessionRecovery)
  const chooseNormalPlan = useRecoveryOverrideStore((s) => s.setNormal)
  const draftEdits = useDraftEdits((s) => (s.sessionId === active.id ? s.byExercise : NO_EDITS))
  const editDraft = useDraftEdits((s) => s.edit)
  const clearDraft = useDraftEdits((s) => s.clear)

  const [listOpen, setListOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [exitOpen, setExitOpen] = useState(false)
  /** The logged set open in SetEditSheet, and the one waiting for a delete confirmation. */
  const [editing, setEditing] = useState<SavedSetRef>()
  const [deleting, setDeleting] = useState<SavedSetRef>()
  /** "Bir set daha" (or a switch) after the plan was done: the footer offers "Seti kaydet" again. */
  const [extra, setExtra] = useState(false)
  /** The set saved without a rest after it (superset member, the plan's last set). */
  const [savedNoRest, setSavedNoRest] = useState<SavedSetRef>()
  /** The last set saved and when, so correcting its kind can redo what followed it. */
  const [lastSave, setLastSave] = useState<{ ref: SavedSetRef; at: number }>()
  const [announcement, setAnnouncement] = useState('')
  const overlayOpen = listOpen || addOpen || exitOpen || editing !== undefined || deleting !== undefined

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

  /** This session's entries of one exercise — read from the store, never kept locally. */
  const entriesOf = useCallback(
    (name: string) => sessionEntries(strengthLog, active.id, name),
    [strengthLog, active.id],
  )
  /** This session's sets per exercise, across its entries. */
  const setsByName = useMemo(
    () => new Map(names.map((name) => [name, entriesOf(name).flatMap((e) => e.sets)])),
    [entriesOf, names],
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
      return entriesOf(name).flatMap((e) => e.sets.map((_, i) => records.get(setKey(e.id, i))))
    },
    [strengthLog, entriesOf],
  )

  const progressText = activeProgressText(activeSessionProgress(active, strengthLog))
  const { planComplete, setsLeft } = useMemo(() => {
    if (!session) return { planComplete: false, setsLeft: 0 }
    const progress = sessionProgress(session, strengthLog, active.id)
    return { planComplete: progress.complete, setsLeft: progress.total - progress.done }
  }, [session, strengthLog, active.id])
  const loggedSets = [...setsByName.values()].flat()
  const anyWorking = loggedSets.some((s) => setKind(s) === 'working')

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
  const draft = current && editor ? applyEdits(editor.prefill, draftEdits[current.name], editor.unit) : undefined
  const nextSet =
    editor && draft ? toStrengthSet(editor.unit, draft.set, draft.warmup ? 'warmup' : 'working') : undefined
  const position = current ? positionLabel(groups, current, workingDone) : ''

  // ---- Footer: exactly one of save / rest / plan complete ----
  // A rest that ran out while the app was closed ends at once (RestTimerPanel's expiry).
  const footerState = !current ? 'empty' : active.rest ? 'rest' : planComplete && !extra ? 'complete' : 'save'
  // Any change under the finger, a sheet or dialog closing over the footer included, opens a
  // quiet window: the second tap of a double tap never reaches what now stands there.
  const guard = useTapGuard(`${footerState}:${active.currentIndex}:${loggedSets.length}:${overlayOpen}`)

  // When the focused control went away with the footer (or a sheet closed onto nothing), focus
  // moves to what is next: the rest, else the exercise's name. Never out of an open dialog.
  const focusKey = `${footerState}:${active.currentIndex}:${overlayOpen}`
  const lastFocusKey = useRef(focusKey)
  useEffect(() => {
    if (lastFocusKey.current === focusKey) return
    lastFocusKey.current = focusKey
    if (overlayOpen) return
    const focused = document.activeElement
    if (focused && focused !== document.body && focused.isConnected) return
    const target = footerState === 'rest' ? 'rest' : 'exercise'
    document.querySelector<HTMLElement>(`[data-session-focus="${target}"]`)?.focus({ preventScroll: true })
  }, [focusKey, overlayOpen, footerState])

  /** A logged set by reference: the entry holding it, its index among the exercise's sets, record text. */
  function findSet(ref: SavedSetRef | undefined) {
    if (!ref) return undefined
    const sets = setsByName.get(ref.exerciseName)
    const index = sets?.findIndex((s) => s.id === ref.setId) ?? -1
    const entry = entriesOf(ref.exerciseName).find((e) => e.sets.some((s) => s.id === ref.setId))
    if (!sets || index < 0 || !entry) return undefined
    const unit = unitOf(ref.exerciseName)
    return {
      ref,
      entry,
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

  /** Rewrites the entry holding a set, on that entry's own date. */
  function writeEntry(entry: StrengthLogEntry, sets: StrengthSet[]) {
    upsertSessionSets({ sessionId: active.id, date: entry.date, exerciseName: entry.exerciseName, sets })
  }

  function select(index: number) {
    setSessionIndex(index)
    setExtra(true)
  }

  /**
   * What follows a save (or the correction of the last one): rest or not, and where the cursor
   * goes. `at` is when the set was saved, so a corrected set's rest keeps its original start.
   * Returns what comes next, for the announcement.
   */
  function applyFlow(name: string, kind: SetKind, ref: SavedSetRef | undefined, at: number, completesPlan: boolean) {
    const log = useStore.getState().strengthLog
    const done = (n: string) => workingDoneIn(sessionEntries(log, active.id, n).flatMap((e) => e.sets))
    const flow = afterSave(groups, done, name, kind, completesPlan)
    if (flow.restSeconds === undefined) {
      skipRest()
      setSavedNoRest(ref)
    } else {
      if (at + flow.restSeconds * 1000 > wallClock()) startRest(flow.restSeconds, ref, at)
      else skipRest()
      setSavedNoRest(undefined)
    }
    const nextIndex = flow.nextIndex ?? names.indexOf(name)
    setSessionIndex(nextIndex)
    if (completesPlan) return 'Seansı bitir'
    const next = flat.find((ex) => ex.index === nextIndex)
    return next ? `${next.name} · ${positionLabel(groups, next, done)}` : ''
  }

  function logSet() {
    if (!current || !editor || !nextSet || !guard.allow()) return
    guard.stamp()
    const name = current.name
    // New sets always go to the session's own day, whatever older entries say.
    const sameDay = entriesOf(name).filter((e) => e.date === active.date)
    upsertSessionSets({
      sessionId: active.id,
      date: active.date,
      exerciseName: name,
      sets: [...sameDay.flatMap((e) => e.sets), nextSet],
    })

    const log = useStore.getState().strengthLog
    const entry = log.find((e) => e.sessionId === active.id && e.exerciseName === name && e.date === active.date)
    const savedId = entry?.sets.at(-1)?.id
    const ref = savedId ? { exerciseName: name, setId: savedId } : undefined
    const record =
      entry && recordBadgeText(exerciseRecords(log, name).get(setKey(entry.id, entry.sets.length - 1)), editor.unit)
    const at = wallClock()
    setLastSave(ref ? { ref, at } : undefined)
    // The next set of this exercise starts from what was just saved.
    clearDraft(active.id, name)
    setExtra(false)
    // Inside the "Seti kaydet" tap: the only moment iOS lets the page arm the end-of-rest beep.
    primeRestAlarm()
    const completesPlan = session !== undefined && !planComplete && sessionProgress(session, log, active.id).complete
    const next = applyFlow(name, setKind(nextSet), ref, at, completesPlan)
    const number = (setsByName.get(name)?.length ?? 0) + 1
    setAnnouncement(
      `Kaydedildi · ${name} · ${number}. set · ${formatLoggedSet(nextSet, editor.unit)}${record ? ` · ${record}` : ''}. Sırada: ${next}`,
    )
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
      pushToast('Set yok, seans kapatıldı. Antrenman sayılmadı.')
      navigate('/')
    }
  }

  /** Back to Bugün with the session still running; nothing is lost. */
  function pause() {
    setExitOpen(false)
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
  }

  /** After a deletion or a change to warmup, the exercise that lost the set is current again. */
  function lostSet(name: string) {
    const index = names.indexOf(name)
    if (index >= 0) setSessionIndex(index)
  }

  /** The set whose save decided the current rest, cursor and "Kaydedildi" line. */
  function isLastSave(ref: SavedSetRef): boolean {
    const last = lastSave?.ref ?? active.rest?.setRef
    return last?.setId === ref.setId && last.exerciseName === ref.exerciseName
  }

  const editingSet = findSet(editing)
  const deletingSet = findSet(deleting)
  const freeSession = session === undefined

  function saveCorrection(updated: StrengthSet) {
    if (!editingSet) return
    const { ref, entry, set } = editingSet
    setEditing(undefined)
    writeEntry(
      entry,
      entry.sets.map((s) => (s.id === ref.setId ? updated : s)),
    )
    if (setKind(set) === setKind(updated)) return
    if (isLastSave(ref)) {
      // Redo what followed the save, as if it had been saved as the corrected kind.
      const at = lastSave?.at ?? (active.rest ? Date.parse(active.rest.startedAt) : wallClock())
      const log = useStore.getState().strengthLog
      const complete = session !== undefined && sessionProgress(session, log, active.id).complete
      applyFlow(ref.exerciseName, setKind(updated), ref, at, complete)
      setExtra(false)
    } else if (setKind(updated) === 'warmup') {
      lostSet(ref.exerciseName)
    }
  }

  function confirmDelete() {
    setDeleting(undefined)
    if (!deletingSet) return
    const { ref, entry } = deletingSet
    writeEntry(
      entry,
      entry.sets.filter((s) => s.id !== ref.setId),
    )
    if (isLastSave(ref)) {
      // Its rest and its "Kaydedildi" line go with it.
      if (active.rest?.setRef?.setId === ref.setId) skipRest()
      setSavedNoRest(undefined)
      setLastSave(undefined)
    }
    lostSet(ref.exerciseName)
  }

  let exitMessage: string
  if (!anyWorking) {
    exitMessage =
      loggedSets.length > 0
        ? 'Isınma setleri kalır. Antrenman sayılmaz.'
        : 'Henüz set yok. Bitirince seans kapanır, antrenman sayılmaz.'
  } else if (session && !planComplete) {
    exitMessage = `Planda ${setsLeft} set kaldı. Kaydettiğin setler antrenman sayılır.`
  } else {
    exitMessage = 'Bitirince antrenman sayılır.'
  }

  let footer: ReactNode
  if (footerState === 'empty') {
    footer = (
      <Button size="lg" fullWidth icon={Plus} onClick={() => guard.allow() && setAddOpen(true)}>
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
      wrapTitle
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
          draft={draft}
          onEdit={(edits) => editDraft(active.id, current.name, edits)}
          onEditSet={(i) => {
            const id = editor.sets[i]?.id
            if (id) setEditing({ exerciseName: current.name, setId: id })
          }}
          scrollIntoViewOnMount={switched}
        />
      ) : (
        <div className="flex flex-col gap-1 pt-4">
          <h2 tabIndex={-1} data-session-focus="exercise" className="text-xl font-bold focus-visible:outline-none">
            Henüz hareket yok
          </h2>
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
          onSave={saveCorrection}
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
        onConfirm={confirmDelete}
      />

      <ConfirmDialog
        open={exitOpen}
        title="Seansı bitir?"
        message={
          <>
            <span className="block">{exitMessage}</span>
            <Button variant="secondary" fullWidth className="mt-4" onClick={pause}>
              Ara ver, seans sürsün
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
