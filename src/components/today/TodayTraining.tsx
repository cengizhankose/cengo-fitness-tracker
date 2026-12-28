import { useMemo, useState } from 'react'
import { CalendarClock, Check, Plus, Shuffle } from 'lucide-react'
import { Badge, Button, Card, ProgressBar, Stat } from '@/components/ui'
import { SessionSheet } from '@/components/plan/SessionSheet'
import { SessionPickerSheet } from '@/components/session/SessionPickerSheet'
import { activeProgressText, activeSessionProgress } from '@/components/session/sessionModel'
import { exerciseSummary, nextTarget } from '@/lib/exerciseStats'
import { blocksForDate, sessionById, sessionExercises } from '@/lib/plan'
import type { WeekDayOverview } from '@/lib/week'
import { useStore } from '@/store'
import { useActiveSession, useStrengthLog } from '@/store/selectors'
import type { RunBlock, Session, SessionId } from '@/types/plan'
import type { ActiveSession, IsoDate } from '@/types/userData'
import { BlockRow } from './BlockRow'
import { FoldRow } from './FoldRow'
import { LoggedToday } from './LoggedToday'
import { RecoveryLine } from './RecoveryLine'
import {
  RUN_HR_RULE,
  doneToday,
  formatIncrease,
  formatTarget,
  loggedTitle,
  nextPlannedText,
  runTargetLabel,
} from './todayModel'
import type { TodayMode } from './todayModel'
import { useLoggedToday } from './useLoggedToday'
import type { TodayRecovery } from './useTodayRecovery'

export interface TodayTrainingProps {
  today: IsoDate
  mode: TodayMode
  /** Today's entry of the week overview (done flags). */
  day?: WeekDayOverview
  recovery: TodayRecovery
  /** Undone blocks of today follow as their own rows, so "Sırada" points at tomorrow only without them. */
  laterToday: boolean
}

/**
 * The session block of Bugün, one of: the running session, what was done today, today's
 * session before it starts (recovery line, first exercise, preview and switch), the optional
 * Saturday, the Sunday run, or a rest day. The start / resume button is the screen's footer.
 */
export function TodayTraining({ today, mode, day, recovery, laterToday }: TodayTrainingProps) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [sheetSession, setSheetSession] = useState<SessionId>()
  const openPicker = () => setPickerOpen(true)
  const suggested = blocksForDate(today).find((b) => b.type === 'strength')

  let main
  switch (mode.kind) {
    case 'active':
      main = <ActiveBlock />
      break
    case 'done':
      main = <DoneBlock today={today} showNext={!laterToday} onAdd={openPicker} />
      break
    case 'planned':
      main = (
        <PlannedBlock
          today={today}
          session={mode.session}
          recovery={recovery}
          onShow={() => setSheetSession(mode.session.id)}
          onPick={openPicker}
        />
      )
      break
    case 'optional':
      main = (
        <OptionalBlock today={today} day={day} recovery={recovery} onOpen={setSheetSession} onPick={openPicker} />
      )
      break
    case 'run':
      main = <RunDayBlock block={mode.run} date={today} done={doneToday(day, mode.run)} onAdd={openPicker} />
      break
    case 'rest':
      main = (
        <Card title="Dinlenme günü">
          <div className="flex flex-col gap-3">
            <p className="text-sm text-text-muted">Bugün planda antrenman yok.</p>
            <Button variant="secondary" fullWidth icon={Plus} onClick={openPicker}>
              Antrenman ekle
            </Button>
          </div>
        </Card>
      )
  }

  return (
    <>
      {main}
      <SessionPickerSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        suggested={suggested?.type === 'strength' ? suggested.sessionId : undefined}
      />
      <SessionSheet sessionId={sheetSession} onClose={() => setSheetSession(undefined)} />
    </>
  )
}

interface PlannedBlockProps {
  today: IsoDate
  session: Session
  recovery: TodayRecovery
  onShow: () => void
  onPick: () => void
}

/** Today's session before it starts: recovery (when it changes something), the first exercise and its target. */
function PlannedBlock({ today, session, recovery, onShow, onPick }: PlannedBlockProps) {
  const strengthLog = useStrengthLog()
  const first = sessionExercises(session)[0]
  const target = useMemo(
    () => first && nextTarget(first, exerciseSummary(strengthLog, first.name), { recovery: recovery.effective?.level }),
    [first, strengthLog, recovery.effective?.level],
  )
  const increase = target && formatIncrease(target)
  const note = target?.hint === 'deload' ? target.reason : increase && `Geçen sefer kolaydı, ${increase}`

  return (
    <Card
      title={<span className="text-xl font-bold">{session.title}</span>}
      aside={`${session.durationMin} dk · ${sessionExercises(session).length} hareket`}
    >
      <div className="flex flex-col gap-3">
        <RecoveryLine today={today} recovery={recovery} />
        {first && target && (
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-semibold text-text-muted">İlk hareket</span>
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-base font-semibold">{first.name}</span>
              <span className="num shrink-0 text-num-sm">{formatTarget(target)}</span>
            </div>
            {note && <p className="text-sm text-text-muted">{note}</p>}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" className="px-2!" onClick={onShow}>
            Seansı gör
          </Button>
          <Button variant="secondary" className="px-2!" onClick={onPick}>
            Başka seans
          </Button>
        </div>
      </div>
    </Card>
  )
}

/** The running session: progress and the exercise it is on; "Devam et" is the footer. */
function ActiveBlock() {
  const active = useActiveSession() as ActiveSession
  const strengthLog = useStrengthLog()
  const progress = useMemo(() => activeSessionProgress(active, strengthLog), [active, strengthLog])
  const current = active.exerciseNames[active.currentIndex]
  return (
    <Card
      title={<span className="text-xl font-bold">{sessionById(active.planSessionId)?.title ?? 'Serbest antrenman'}</span>}
      aside={<Badge>Sürüyor</Badge>}
    >
      <div className="flex flex-col gap-3">
        {progress.total !== undefined ? (
          <ProgressBar label="Hareket" value={progress.done} max={progress.total} valueText={activeProgressText(progress)} />
        ) : (
          <p className="text-sm font-medium tabular-nums">{activeProgressText(progress)}</p>
        )}
        {current && (
          <p className="text-sm text-text-muted">
            Şu an <span className="font-semibold text-text">{current}</span>
          </p>
        )}
      </div>
    </Card>
  )
}

interface DoneBlockProps {
  today: IsoDate
  /** Show the next planned day (nothing else is left today). */
  showNext: boolean
  onAdd: () => void
}

/** Strength logged today: title, what was done (sets folded), the next planned thing and a quiet way to add more. */
function DoneBlock({ today, showNext, onAdd }: DoneBlockProps) {
  const logged = useLoggedToday(today)
  const finished = useStore((s) => s.finishedSessions)
  const planned = blocksForDate(today).find((b) => b.type === 'strength' && !b.optional)
  const daySession = planned?.type === 'strength' ? sessionById(planned.sessionId) : undefined
  const sets = logged.reduce((n, d) => n + d.workingSets.length, 0)
  const next = showNext ? nextPlannedText(today) : undefined

  return (
    <Card
      title={<span className="text-xl font-bold">{loggedTitle(logged, daySession, finished)}</span>}
      aside={
        <span className="flex items-center gap-1 font-semibold text-success">
          <Check size={16} aria-hidden />
          Yapıldı
        </span>
      }
      flush
      footer={
        <Button variant="ghost" fullWidth icon={Plus} onClick={onAdd}>
          Başka seans ekle
        </Button>
      }
    >
      <FoldRow title={`${logged.length} hareket · ${sets} set`} aside="Setler" body="flush">
        <LoggedToday days={logged} />
      </FoldRow>
      {next && (
        <p className="flex min-h-tap-lg items-center gap-3 px-4 py-2.5 text-base">
          <CalendarClock size={20} aria-hidden className="shrink-0 text-text-faint" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-text-muted">Sırada</span>
            <span className="block font-medium">{next}</span>
          </span>
        </p>
      )}
    </Card>
  )
}

interface OptionalBlockProps {
  today: IsoDate
  day?: WeekDayOverview
  recovery: TodayRecovery
  onOpen: (id: SessionId) => void
  onPick: () => void
}

/** An optional day (Saturday): the alternatives as quiet rows, resting is fine too. */
function OptionalBlock({ today, day, recovery, onOpen, onPick }: OptionalBlockProps) {
  const blocks = blocksForDate(today)
  return (
    <Card
      title="Seçmeli gün"
      aside="İstersen, ya da dinlen"
      flush
      footer={
        <Button variant="ghost" fullWidth icon={Shuffle} onClick={onPick}>
          Başka seans seç
        </Button>
      }
    >
      {recovery.suggested && (
        <div className="px-4 py-3">
          <RecoveryLine today={today} recovery={recovery} />
        </div>
      )}
      {blocks.map((block, i) => (
        <BlockRow key={i} block={block} date={today} done={doneToday(day, block)} onOpen={onOpen} />
      ))}
    </Card>
  )
}

interface RunDayBlockProps {
  block: RunBlock
  date: IsoDate
  done: boolean
  onAdd: () => void
}

/** A run as the day's only plan (Sunday): target and pulse rule; adding strength stays a quiet link. */
function RunDayBlock({ block, date, done, onAdd }: RunDayBlockProps) {
  const target = runTargetLabel(block, date)
  return (
    <Card
      title={<span className="text-xl font-bold">{block.title}</span>}
      aside={
        done ? (
          <span className="flex items-center gap-1 font-semibold text-success">
            <Check size={16} aria-hidden />
            Yapıldı
          </span>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        {target && <Stat label="Hedef" value={target} size="lg" />}
        <p className="text-sm text-text-muted">{RUN_HR_RULE}</p>
        <Button variant="ghost" fullWidth icon={Plus} onClick={onAdd}>
          Antrenman ekle
        </Button>
      </div>
    </Card>
  )
}
