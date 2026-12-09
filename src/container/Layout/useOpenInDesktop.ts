'use client'

import { useEffect } from 'react'

import { useUserPreferences } from '../../hooks/useAppSettings'
import {
  buildDesktopLink,
  HANDOFF_OFFERED_FLAG,
  isDesktopRuntime,
  requestDesktopHandoff
} from '../../utils/session/desktopHandoff'
import { DASHBOARD_PAGE, isKnownStartPage } from '../../utils/startPage'

/**
 * Opt-in (preference `openInDesktop`): once per browser session, a signed-in browser asks the
 * backend for a one-time code and opens `pos-app://…`, so the installed desktop app continues
 * with the same account. The browser asks for confirmation; if the app is not installed
 * nothing happens and the web keeps working. Never runs inside the desktop app itself.
 */
export const useOpenInDesktop = (): void => {
  const { settings, loading } = useUserPreferences()
  const enabled = settings.openInDesktop
  const startPage = settings.startPage

  useEffect(() => {
    if (loading || !enabled || isDesktopRuntime()) {return}
    try {
      if (window.sessionStorage.getItem(HANDOFF_OFFERED_FLAG)) {return}
      window.sessionStorage.setItem(HANDOFF_OFFERED_FLAG, '1')
    } catch {
      return
    }

    void requestDesktopHandoff()
      .then(code => {
        if (!code) {return}
        window.location.href = buildDesktopLink(code, isKnownStartPage(startPage) ? startPage : DASHBOARD_PAGE)
      })
      .catch(() => undefined)
  }, [loading, enabled, startPage])
}
