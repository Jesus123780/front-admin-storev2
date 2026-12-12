import { jest } from '@jest/globals'

import {
 dbLockPrompt, resolveDbLock, stopProcess 
} from './dbLockRecovery'

const owner = { pid: 87253, startedAt: '2026-12-12T08:20:32.471Z' }

describe('resolveDbLock', () => {
  it('stops the owner and asks to retry when the user chooses so', async () => {
    const stop = jest.fn(async () => true)
    const retry = await resolveDbLock(owner, { ask: async () => 0, describe: () => 'node ./src/server.ts', stop, selfPid: 1 })
    expect(retry).toBe(true)
    expect(stop).toHaveBeenCalledWith(87253)
  })

  it('retries without stopping anything on "Reintentar"', async () => {
    const stop = jest.fn(async () => true)
    expect(await resolveDbLock(owner, { ask: async () => 1, describe: () => null, stop, selfPid: 1 })).toBe(true)
    expect(stop).not.toHaveBeenCalled()
  })

  it('does nothing on "Cerrar" or when the dialog is dismissed', async () => {
    const stop = jest.fn(async () => true)
    expect(await resolveDbLock(owner, { ask: async () => 2, describe: () => null, stop, selfPid: 1 })).toBe(false)
    expect(await resolveDbLock(owner, { ask: async () => -1, describe: () => null, stop, selfPid: 1 })).toBe(false)
    expect(stop).not.toHaveBeenCalled()
  })

  it('never offers to stop its own process', async () => {
    const ask = jest.fn(async () => 0)
    expect(await resolveDbLock(owner, { ask, describe: () => null, selfPid: owner.pid })).toBe(false)
    expect(ask).not.toHaveBeenCalled()
  })

  it('shows the pid and command so the user can recognise the process', () => {
    const { detail, buttons } = dbLockPrompt(owner, 'node ./src/server.ts')
    expect(detail).toContain('87253')
    expect(detail).toContain('node ./src/server.ts')
    expect(buttons).toHaveLength(3)
  })
})

describe('stopProcess', () => {
  it('sends only SIGTERM and waits until the process is gone', async () => {
    let alive = true
    const kill = jest.fn(() => { setTimeout(() => { alive = false }, 300) })
    expect(await stopProcess(42, 5000, () => alive, kill)).toBe(true)
    expect(kill).toHaveBeenCalledTimes(1)
    expect(kill).toHaveBeenCalledWith(42, 'SIGTERM')
  })

  it('reports failure (no SIGKILL) when the process ignores SIGTERM', async () => {
    const kill = jest.fn()
    expect(await stopProcess(42, 600, () => true, kill)).toBe(false)
    expect(kill).toHaveBeenCalledTimes(1)
  })
})
