import { randomUUID } from 'node:crypto'

/** Identifies this desktop process in logs, the registry and the backend health check. */
export const INSTANCE_ID = randomUUID()

const SENSITIVE_KEY = /(token|password|secret|cookie|authorization|code|key)/i

export type LogFields = Record<string, string | number | boolean | null | undefined>

/** One JSON line per event. Keys that may carry secrets are dropped, never logged. */
export function logEvent(scope: string, event: string, fields: LogFields = {}): void {
  const safe: LogFields = {}
  for (const [name, value] of Object.entries(fields)) {
    if (!SENSITIVE_KEY.test(name)) {safe[name] = value}
  }
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    scope,
    event,
    instance: INSTANCE_ID,
    pid: process.pid,
    ...safe
  })
  // Main-process logs go to stdout/stderr (electron-log captures them).
  /* eslint-disable no-console */
  if (event.endsWith('failed') || event.endsWith('error')) {console.error(line)}
  else {console.info(line)}
  /* eslint-enable no-console */
}
