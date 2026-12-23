'use client'

import { useSyncExternalStore } from 'react'

/**
 * Below 64em (1024 px) the 15-column grid leaves cells too narrow for their content
 * (phones and portrait tablets): the dashboard switches to the mobile composition.
 * Same breakpoint as the rest of the app (`min-width: 64em`).
 */
export const DASHBOARD_MOBILE_QUERY = '(max-width: 63.99em)'

export type DashboardViewport = 'mobile' | 'desktop' | 'pending'

const subscribe = (listener: () => void): (() => void) => {
  const query = window.matchMedia?.(DASHBOARD_MOBILE_QUERY)
  query?.addEventListener('change', listener)
  return () => query?.removeEventListener('change', listener)
}

const getSnapshot = (): DashboardViewport =>
  window.matchMedia?.(DASHBOARD_MOBILE_QUERY)?.matches ? 'mobile' : 'desktop'

// The server cannot know the width: hydration renders the neutral state, then the real one.
const getServerSnapshot = (): DashboardViewport => 'pending'

/** Which dashboard layout fits the current viewport; `pending` until the client knows it. */
export const useDashboardViewport = (): DashboardViewport =>
  useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
