import { execFileSync } from 'node:child_process'

import { logEvent } from '../runtime/log'
import type { DbLockOwner } from './startBackend'

export type DbLockChoice = 'stop-and-retry' | 'retry' | 'dismiss'

export interface DbLockRecoveryDeps {
  /** Shows the choice to the user; resolves with the clicked button index. */
  ask: (options: { message: string, detail: string, buttons: string[] }) => Promise<number>
  /** Command line of the owner, for the user to recognise it (null if unknown). */
  describe?: (pid: number) => string | null
  stop?: (pid: number) => Promise<boolean>
  selfPid?: number
}

const BUTTONS: Array<{ label: string, choice: DbLockChoice }> = [
  { label: 'Detener ese servidor y reintentar', choice: 'stop-and-retry' },
  { label: 'Reintentar', choice: 'retry' },
  { label: 'Cerrar', choice: 'dismiss' }
]

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** `ps` on macOS/Linux; Windows shows only the pid. */
export const describeProcess = (pid: number, platform: NodeJS.Platform = process.platform): string | null => {
  if (platform === 'win32') {return null}
  try {
    const command = execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8', timeout: 2000 }).trim()
    return command ? command.slice(0, 200) : null
  } catch {
    return null
  }
}

/**
 * Graceful stop only (SIGTERM → the server closes the database and releases its lock).
 * No SIGKILL: killing a server mid-write is worse than asking the user to close it.
 */
export const stopProcess = async (
  pid: number,
  timeoutMs = 15_000,
  alive: (pid: number) => boolean = isAlive,
  kill: (pid: number, signal: NodeJS.Signals) => void = (target, signal) => { process.kill(target, signal) }
): Promise<boolean> => {
  if (!alive(pid)) {return true}
  try {
    kill(pid, 'SIGTERM')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ESRCH') {return true}
    return false
  }
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    if (!alive(pid)) {return true}
  }
  return !alive(pid)
}

export const dbLockPrompt = (owner: DbLockOwner, command: string | null): { message: string, detail: string, buttons: string[] } => ({
  message: 'Otro servidor está usando la base de datos',
  detail: [
    `Proceso ${owner.pid}${owner.startedAt ? `, activo desde ${new Date(owner.startedAt).toLocaleString('es')}` : ''}.`,
    command ? `Comando: ${command}` : null,
    'Suele ser un servidor de desarrollo u otra copia de la aplicación. Mientras siga activo, la aplicación no puede iniciar su servidor local ni iniciar sesión.'
  ].filter(Boolean).join('\n\n'),
  buttons: BUTTONS.map((button) => button.label)
})

/**
 * Asks what to do with the live server holding the database and, if chosen, stops it.
 * Resolves with true when the caller should start the backend again.
 */
export const resolveDbLock = async (owner: DbLockOwner, deps: DbLockRecoveryDeps): Promise<boolean> => {
  // Never offer to stop this very process.
  if (owner.pid === (deps.selfPid ?? process.pid)) {return false}
  const command = (deps.describe ?? describeProcess)(owner.pid)
  const index = await deps.ask(dbLockPrompt(owner, command))
  const choice = BUTTONS[index]?.choice ?? 'dismiss'
  logEvent('backend', 'db_lock_choice', { choice, ownerPid: owner.pid })
  if (choice === 'dismiss') {return false}
  if (choice === 'retry') {return true}
  const stopped = await (deps.stop ?? stopProcess)(owner.pid)
  logEvent('backend', stopped ? 'db_lock_owner_stopped' : 'db_lock_owner_stop_failed', { ownerPid: owner.pid })
  // Retry either way: if the owner is still alive the start fails again and the user is asked again.
  return true
}
