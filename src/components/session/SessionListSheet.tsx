import { useId, useState } from 'react'
import { ChevronDown, Circle, CircleCheck, CircleDot, Flag, LogOut, Plus } from 'lucide-react'
import { Button, Sheet } from '@/components/ui'
import { cx } from '@/components/ui/cx'
import { setKind } from '@/lib/exerciseStats'
import { plan } from '@/lib/plan'
import type { ExerciseUnit } from '@/types/plan'
import type { StrengthSet } from '@/types/userData'
import { formatLoggedSet, groupMembers, supersetRounds } from './sessionModel'
import type { SessionExerciseRef, SessionGroup } from './sessionModel'

export interface SessionListSheetProps {
  open: boolean
  onClose: () => void
  groups: readonly SessionGroup[]
  currentIndex: number
  setsByName: ReadonlyMap<string, StrengthSet[]>
  unitOf: (name: string) => ExerciseUnit
  /** Switches the editor to this exercise. */
  onPick: (index: number) => void
  /** Splits (`true`) or rejoins one whole superset. */
  onSplit: (names: string[], split: boolean) => void
  onAdd: () => void
  /** "Seansı bitir": the screen confirms when the plan is not done yet. */
  onFinish: () => void
  /** Leaves without finishing; the sets stay. */
  onLeave: () => void
}

const workingOf = (sets: readonly StrengthSet[] | undefined) => sets?.filter((s) => setKind(s) === 'working') ?? []

/**
 * `Liste`: every exercise with its state (done / now / left) and what it logged, superset
 * split and rejoin, add an exercise, the session rules, and the ways out.
 */
export function SessionListSheet({
  open,
  onClose,
  groups,
  currentIndex,
  setsByName,
  unitOf,
  onPick,
  onSplit,
  onAdd,
  onFinish,
  onLeave,
}: SessionListSheetProps) {
  const [rulesOpen, setRulesOpen] = useState(false)
  const rulesId = useId()

  function row(ex: SessionExerciseRef) {
    const all = setsByName.get(ex.name) ?? []
    const working = workingOf(all)
    const warmups = all.length - working.length
    const planned = ex.planExercise?.sets
    const done = planned !== undefined ? working.length >= planned : working.length > 0
    const current = ex.index === currentIndex
    const Icon = current ? CircleDot : done ? CircleCheck : Circle
    const count = planned !== undefined ? `${working.length}/${planned} set` : `${working.length} set`
    const logged = working.map((s) => formatLoggedSet(s, unitOf(ex.name))).join(', ')
    return (
      <li key={ex.name}>
        <button
          type="button"
          aria-current={current ? 'step' : undefined}
          onClick={() => onPick(ex.index)}
          className={cx(
            'flex min-h-tap-lg w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors active:bg-raised',
            current && 'bg-raised',
          )}
        >
          <Icon
            size={22}
            aria-hidden
            className={cx('shrink-0', current ? 'text-volt' : done ? 'text-success' : 'text-text-faint')}
          />
          <span className="min-w-0 flex-1">
            <span className="block font-medium break-words">{ex.name}</span>
            <span className="block text-sm text-text-muted tabular-nums">
              {[count, warmups > 0 ? `${warmups} ısınma` : '', logged].filter(Boolean).join(' · ')}
            </span>
          </span>
          <span className="sr-only">{current ? 'şimdi' : done ? 'tamam' : 'kaldı'}</span>
        </button>
      </li>
    )
  }

  const headerClass = 'flex min-h-tap items-center justify-between gap-3 pl-2 text-sm font-medium text-text-muted'

  return (
    <Sheet open={open} onClose={onClose} title="Liste">
      <div className="flex flex-col gap-4 pt-1">
        <nav aria-label="Hareketler" className="flex flex-col gap-2">
          {groups.map((group, gi) => {
            const members = groupMembers(group)
            const key = members.map((m) => m.name).join('+')
            if (group.kind === 'superset') {
              const rounds = supersetRounds(members, (n) => workingOf(setsByName.get(n)).length)
              return (
                <section key={key} aria-label="Superset" className="flex flex-col">
                  <div className={headerClass}>
                    <span className="tabular-nums">{`Superset · ${rounds.done}/${rounds.total} tur`}</span>
                    <Button
                      variant="ghost"
                      aria-label="Superset'i ayır"
                      onClick={() => onSplit(members.map((m) => m.name), true)}
                    >
                      Ayır
                    </Button>
                  </div>
                  <ul className="flex flex-col gap-1">{members.map(row)}</ul>
                </section>
              )
            }
            const splitFrom = group.splitFrom
            const prev = groups[gi - 1]
            const firstOfSplit =
              splitFrom !== undefined && !(prev?.kind === 'single' && prev.splitFrom?.[0] === splitFrom[0])
            return (
              <div key={key} className="flex flex-col">
                {splitFrom && firstOfSplit && (
                  <div className={headerClass}>
                    <span>Ayrı yapılıyor</span>
                    <Button
                      variant="ghost"
                      aria-label={`${group.exercise.name}: superset'e geri al`}
                      onClick={() => onSplit(splitFrom, false)}
                    >
                      Birleştir
                    </Button>
                  </div>
                )}
                <ul className="flex flex-col gap-1">{row(group.exercise)}</ul>
              </div>
            )
          })}
        </nav>

        <Button variant="secondary" icon={Plus} fullWidth onClick={onAdd}>
          Hareket ekle
        </Button>

        <div className="border-y border-border">
          <button
            type="button"
            aria-expanded={rulesOpen}
            aria-controls={rulesId}
            onClick={() => setRulesOpen((o) => !o)}
            className="flex min-h-tap-lg w-full items-center justify-between gap-3 px-2 text-left font-medium"
          >
            Seans kuralları
            <ChevronDown
              size={20}
              aria-hidden
              className={cx(
                'shrink-0 text-text-faint transition-transform motion-reduce:transition-none',
                rulesOpen && 'rotate-180',
              )}
            />
          </button>
          <ul id={rulesId} hidden={!rulesOpen} className="flex list-disc flex-col gap-2 pr-2 pb-4 pl-7 text-base">
            {plan.sessionRules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col gap-2">
          <Button variant="secondary" icon={Flag} fullWidth onClick={onFinish}>
            Seansı bitir
          </Button>
          <Button variant="ghost" icon={LogOut} fullWidth onClick={onLeave}>
            Bitirmeden çık
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
