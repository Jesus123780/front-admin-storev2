import { isKnownStartPage } from '../../../src/utils/startPage'

/** Custom URL scheme the browser uses to open this app (registered with the OS). */
export const HANDOFF_PROTOCOL = 'pos-app'

const CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/

export interface DesktopHandoff {
  code: string
  to: string
}

/**
 * `pos-app://open?code=<one-time code>&to=<known start page>`.
 * Anything else (other host, malformed code, destination outside the known
 * list) is ignored: the URL is untrusted input from the OS.
 */
export const parseHandoffUrl = (raw: string): DesktopHandoff | null => {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== `${HANDOFF_PROTOCOL}:` || url.hostname !== 'open') {return null}

  const code = url.searchParams.get('code') ?? ''
  if (!CODE_PATTERN.test(code)) {return null}

  const to = url.searchParams.get('to') ?? ''
  return { code, to: isKnownStartPage(to) ? to : '/dashboard' }
}

/** First argument that looks like our protocol URL (Windows/Linux pass it in argv). */
export const findProtocolUrl = (argv: readonly string[]): string | null =>
  argv.find(arg => arg.startsWith(`${HANDOFF_PROTOCOL}://`)) ?? null

/**
 * Page of the running app that redeems the code. The code travels in the URL
 * fragment, which is never sent to the server nor written to access logs.
 */
export const handoffPageUrl = (currentAppUrl: string, handoff: DesktopHandoff): string => {
  const page = new URL('/handoff', new URL(currentAppUrl).origin)
  page.hash = new URLSearchParams({ code: handoff.code, to: handoff.to }).toString()
  return page.toString()
}
