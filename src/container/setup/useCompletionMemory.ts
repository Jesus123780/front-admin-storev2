'use client'

import {
 useEffect, useMemo, useRef 
} from 'react'

import type { SetupStepKey, SetupStepView } from './steps'

interface Memory { done: SetupStepKey[], percent: number }

const keyOf = (idStore: string): string => `pos:setup-seen:${idStore}`

const read = (idStore: string): Memory | null => {
  try {
    const raw = window.sessionStorage.getItem(keyOf(idStore))
    return raw ? JSON.parse(raw) as Memory : null
  } catch {
    return null
  }
}

/**
 * What changed since the merchant last saw /setup in this session: tasks completed
 * meanwhile (to celebrate) and the previous percentage (to animate the progress from).
 * The first visit celebrates nothing.
 */
export const useCompletionMemory = (idStore: string, steps: SetupStepView[], percent: number) => {
  const previous = useRef<Memory | null | undefined>(undefined)
  if (previous.current === undefined && idStore && steps.length && typeof window !== 'undefined') {
    previous.current = read(idStore)
  }

  const justCompleted = useMemo(() => {
    const seen = previous.current
    if (!seen) {return new Set<SetupStepKey>()}
    return new Set(steps.filter(step => step.done && !seen.done.includes(step.key)).map(step => step.key))
  }, [steps])

  useEffect(() => {
    if (!idStore || !steps.length) {return}
    const memory: Memory = { done: steps.filter(step => step.done).map(step => step.key), percent }
    try { window.sessionStorage.setItem(keyOf(idStore), JSON.stringify(memory)) } catch { /* storage unavailable */ }
  }, [idStore, percent, steps])

  return { justCompleted, fromPercent: previous.current?.percent ?? null }
}
