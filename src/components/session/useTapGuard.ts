import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'

/** How long the footer ignores taps after it changed under the finger. */
export const TAP_GUARD_MS = 500

export interface TapGuard {
  /** False while a tap could still belong to what stood here a moment ago. */
  allow: () => boolean
  /** Starts a new quiet window now (call it in the tap that changes the footer). */
  stamp: () => void
}

/**
 * Quiet window for the session footer: whenever `key` (what the footer shows) changes, taps are
 * ignored for TAP_GUARD_MS, so a second quick tap never lands on the button that just took the
 * place of the first one. The first render is not guarded.
 */
export function useTapGuard(key: string): TapGuard {
  const since = useRef(Number.NEGATIVE_INFINITY)
  const previous = useRef(key)

  useLayoutEffect(() => {
    if (previous.current === key) return
    previous.current = key
    since.current = Date.now()
  }, [key])

  const allow = useCallback(() => Date.now() - since.current >= TAP_GUARD_MS, [])
  const stamp = useCallback(() => {
    since.current = Date.now()
  }, [])
  return useMemo(() => ({ allow, stamp }), [allow, stamp])
}
