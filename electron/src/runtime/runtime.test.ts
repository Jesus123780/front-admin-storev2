import {
 mkdtempSync, readFileSync, writeFileSync 
} from 'node:fs'
import {
 createServer, get, type Server 
} from 'node:http'
import { type AddressInfo, createServer as createNetServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { jest } from '@jest/globals'
import { WebSocket } from 'ws'

import {
 attachRealtimeHub, closeRealtimeHub, REALTIME_PATH 
} from '../../../src/server/realtime/realtimeHub'
import { createBackendRecovery } from '../services/backendRecovery'
import {
 type BackendHandle, BackendStartAbortedError, DB_LOCKED_CODE, parseDbLockedLine, parseReadyLine, parseStartingLine, START_TIMEOUT_CODE, startBackendProcess, withoutPlanEnv 
} from '../services/startBackend'
import { startNextJSServer } from '../services/startNextServer'
import { lanIpv4, watchLanAddress } from './networkDiscovery'
import { listenExclusive, listenWithFallback } from './portAllocator'
import { type OrchestratorDeps, ServiceOrchestrator } from './serviceOrchestrator'
import { ServiceRegistry } from './serviceRegistry'

jest.spyOn(console, 'info').mockImplementation(() => undefined)
jest.spyOn(console, 'error').mockImplementation(() => undefined)

const FAKE_BACKEND = join(__dirname, '__fixtures__', 'fake-backend.cjs')
const node = process.execPath

const occupy = async (): Promise<{ server: Server; port: number }> => {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { server, port: (server.address() as AddressInfo).port }
}
const close = (server: Server): Promise<void> => new Promise((resolve) => server.close(() => resolve()))
const getJson = (url: string): Promise<Record<string, unknown>> =>
  new Promise((resolve, reject) => {
    get(url, (res) => {
      let body = ''
      res.on('data', (chunk: Buffer) => { body += chunk.toString() })
      res.on('end', () => resolve(JSON.parse(body)))
    }).on('error', reject)
  })

/** Polls a condition with a bound (no fixed sleeps). */
const waitFor = async (check: () => boolean, timeoutMs = 5000): Promise<void> => {
  const deadline = Date.now() + timeoutMs
  while (!check()) {
    if (Date.now() > deadline) {throw new Error('waitFor: condition not met in time')}
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}
const env = (values: Record<string, string>) => values as NodeJS.ProcessEnv

/** Wraps the fixture so startBackendProcess can spawn it as if it were the executable. */
const spawnFake = (extraEnv: NodeJS.ProcessEnv = env({})) => ((_file: string, _args: string[], options: { env: NodeJS.ProcessEnv }) => {
  const { spawn } = jest.requireActual<typeof import('node:child_process')>('node:child_process')
  return spawn(node, [FAKE_BACKEND], { ...options, env: { ...options.env, ...extraEnv } } as never)
}) as never

describe('listenWithFallback', () => {
  it('uses the preferred port when it is free', async () => {
    const { server: probe, port } = await occupy()
    await close(probe)
    const server = createServer()
    expect(await listenWithFallback(server, { service: 't', host: '127.0.0.1', preferred: [port] })).toBe(port)
    await close(server)
  })

  it('falls back to an OS-assigned port when the preferred one is taken (e.g. 40000, Next, backend)', async () => {
    const blocker = await occupy()
    const server = createServer()
    const port = await listenWithFallback(server, { service: 't', host: '127.0.0.1', preferred: [blocker.port] })
    expect(port).not.toBe(blocker.port)
    expect(port).toBeGreaterThan(0)
    await close(server)
    await close(blocker.server)
  })

  it('bounds attempts and never loops', async () => {
    const a = await occupy()
    const b = await occupy()
    const server = createServer()
    const listen = jest.spyOn(server, 'listen')
    await listenWithFallback(server, { service: 't', host: '127.0.0.1', preferred: [a.port, b.port], maxAttempts: 2 })
    expect(listen).toHaveBeenCalledTimes(2)
    await close(server)
    await close(a.server)
    await close(b.server)
  })

  it('does not hide non-retryable errors (no further candidates are tried)', async () => {
    const server = createServer()
    const listen = jest.spyOn(server, 'listen')
    await expect(listenWithFallback(server, { service: 't', host: '203.0.113.1', preferred: [45001, 45002] })).rejects.toBeDefined()
    expect(listen).toHaveBeenCalledTimes(1)
  })
})

describe('listenExclusive (loopback must be exclusive on IPv4 and IPv6)', () => {
  it('forwards [::1]:port to the IPv4 listener (HTTP via localhost cannot reach another process)', async () => {
    const server = createServer((_req, res) => res.end(JSON.stringify({ owner: 'pos' })))
    const { port, guard } = await listenExclusive(server, { service: 't', host: '127.0.0.1' })
    if (guard) {expect(await getJson(`http://[::1]:${port}/`)).toEqual({ owner: 'pos' })}
    guard?.close()
    server.closeAllConnections()
    await close(server)
  })

  it('also guards [::1] when listening on all IPv4 interfaces (LAN mode)', async () => {
    const server = createServer((_req, res) => res.end(JSON.stringify({ owner: 'pos' })))
    const probe = createNetServer()
    const ipv6 = await new Promise<boolean>((resolve) => {
      probe.once('error', () => resolve(false))
      probe.listen({ port: 0, host: '::1', ipv6Only: true }, () => resolve(true))
    })
    if (ipv6) {await new Promise<void>((resolve) => probe.close(() => resolve()))}
    const { port, guard } = await listenExclusive(server, { service: 't', host: '0.0.0.0' })
    expect(guard !== null).toBe(ipv6)
    if (ipv6) {expect(await getJson(`http://[::1]:${port}/`)).toEqual({ owner: 'pos' })}
    guard?.close()
    server.closeAllConnections()
    await close(server)
  })

  it('moves to another port when [::1]:port belongs to another process', async () => {
    const intruder = createNetServer()
    const ipv6 = await new Promise<boolean>((resolve) => {
      intruder.once('error', () => resolve(false))
      intruder.listen({ port: 0, host: '::1', ipv6Only: true }, () => resolve(true))
    })
    if (!ipv6) {return}
    const taken = (intruder.address() as AddressInfo).port
    const server = createServer()
    const { port, guard } = await listenExclusive(server, { service: 't', host: '127.0.0.1', preferred: [taken] })
    expect(port).not.toBe(taken)
    expect(guard).not.toBeNull()
    guard?.close()
    await close(server)
    await new Promise<void>((resolve) => intruder.close(() => resolve()))
  })
})

describe('ServiceRegistry', () => {
  const dir = () => mkdtempSync(join(tmpdir(), 'pos-registry-'))

  it('persists atomically and recovers stale ports as hints only', () => {
    const file = join(dir(), 'services.json')
    const first = new ServiceRegistry(file)
    first.upsert({ id: 'backend', protocol: 'http', host: '127.0.0.1', port: 45555, internalUrl: 'http://localhost:45555', status: 'ready', pid: 1 })
    const data = JSON.parse(readFileSync(file, 'utf8'))
    data.pid = 999_999_9 // dead process
    writeFileSync(file, JSON.stringify(data))
    const second = new ServiceRegistry(file, () => false)
    expect(second.previousPorts()).toEqual({ backend: 45555 })
    expect(second.get('backend')).toBeUndefined()
  })

  it('ignores ports of an instance that is still alive', () => {
    const file = join(dir(), 'services.json')
    writeFileSync(file, JSON.stringify({ pid: 424242, services: { backend: { id: 'backend', port: 4000 } } }))
    expect(new ServiceRegistry(file, () => true).previousPorts()).toEqual({})
  })

  it('tolerates a corrupt snapshot', () => {
    const file = join(dir(), 'services.json')
    writeFileSync(file, '{not json')
    expect(new ServiceRegistry(file).previousPorts()).toEqual({})
  })
})

describe('backend process lifecycle', () => {
  it('parses only valid READY lines', () => {
    expect(parseReadyLine('POS_READY {"service":"backend","pid":1,"port":4100}')).toMatchObject({ port: 4100 })
    expect(parseReadyLine('POS_READY {"service":"backend","pid":1,"port":0}')).toBeNull()
    expect(parseReadyLine('random log line')).toBeNull()
    expect(parseReadyLine('POS_READY {oops')).toBeNull()
  })

  it('resolves when the real listener is ready and stops it in order', async () => {
    const handle = await startBackendProcess({
      executable: node,
      env: { ...process.env, PORT: '0', POS_BIND_HOST: '127.0.0.1', POS_INSTANCE_ID: 'abc' },
      spawnProcess: spawnFake()
    })
    expect(handle.port).toBeGreaterThan(0)
    expect(await getJson(`http://127.0.0.1:${handle.port}/`)).toMatchObject({ instance: 'abc' })
    await handle.stop()
    await expect(handle.exited).resolves.toBe(0)
  })

  it('a cancelled start stops the process before rejecting (no orphan while starting)', async () => {
    const controller = new AbortController()
    const spawned: number[] = []
    const spawnSlow = ((file: string, args: string[], options: { env: NodeJS.ProcessEnv }) => {
      const child = (spawnFake(env({ FAKE_READY_DELAY_MS: '60000' })) as unknown as (...a: unknown[]) => { pid: number })(file, args, options)
      spawned.push(child.pid)
      return child
    }) as never
    const starting = startBackendProcess({ executable: node, env: { ...process.env }, spawnProcess: spawnSlow, signal: controller.signal })
    await waitFor(() => spawned.length === 1)
    controller.abort()
    await expect(starting).rejects.toBeInstanceOf(BackendStartAbortedError)
    expect(() => process.kill(spawned[0], 0)).toThrow()
  })

  it('a cancelled start kills a process that ignores the graceful stop', async () => {
    const controller = new AbortController()
    const spawned: number[] = []
    const spawnStubborn = ((file: string, args: string[], options: { env: NodeJS.ProcessEnv }) => {
      const child = (spawnFake(env({ FAKE_READY_DELAY_MS: '60000', FAKE_IGNORE_STDIN: '1' })) as unknown as (...a: unknown[]) => { pid: number })(file, args, options)
      spawned.push(child.pid)
      return child
    }) as never
    const starting = startBackendProcess({ executable: node, env: { ...process.env }, spawnProcess: spawnStubborn, signal: controller.signal })
    await waitFor(() => spawned.length === 1)
    controller.abort()
    await expect(starting).rejects.toBeInstanceOf(BackendStartAbortedError)
    expect(() => process.kill(spawned[0], 0)).toThrow()
  }, 15_000)

  it('lee la fase solo de una línea POS_STARTING válida', () => {
    expect(parseStartingLine('POS_STARTING {"phase":"copia"}')).toBe('copia')
    expect(parseStartingLine('POS_STARTING {"phase":"<b>"}')).toBeNull()
    expect(parseStartingLine('POS_STARTING {oops')).toBeNull()
    expect(parseStartingLine('otra línea {"phase":"copia"}')).toBeNull()
  })

  it('cada línea POS_STARTING reinicia el plazo: una migración larga llega a READY y su salida se guarda', async () => {
    const lines: string[] = []
    const handle = await startBackendProcess({
      executable: node, env: { ...process.env }, readyTimeoutMs: 1000, onOutput: line => { lines.push(line) },
      spawnProcess: spawnFake(env({ FAKE_READY_DELAY_MS: '2500', FAKE_STARTING_EVERY_MS: '200' }))
    })
    expect(handle.port).toBeGreaterThan(0)
    expect(lines).toContain('POS_STARTING {"phase":"migraciones"}')
    expect(lines.at(-1)).toMatch(/^POS_READY /)
    await handle.stop()
  }, 15_000)

  it('sin progreso vence en el plazo corto', async () => {
    await expect(startBackendProcess({
      executable: node, env: { ...process.env }, readyTimeoutMs: 300, spawnProcess: spawnFake(env({ FAKE_READY_DELAY_MS: '60000' }))
    })).rejects.toMatchObject({ code: START_TIMEOUT_CODE, message: 'El backend no confirmó disponibilidad a tiempo' })
  })

  it('el tope absoluto vence aunque siga informando progreso, y dice que preparaba la base', async () => {
    await expect(startBackendProcess({
      executable: node, env: { ...process.env }, readyTimeoutMs: 5000, maxStartMs: 1500,
      spawnProcess: spawnFake(env({ FAKE_READY_DELAY_MS: '60000', FAKE_STARTING_EVERY_MS: '100' }))
    })).rejects.toMatchObject({ code: START_TIMEOUT_CODE, message: 'El servidor estaba preparando la base de datos (migraciones) y no terminó a tiempo' })
  }, 15_000)

  it('la configuración del plan de este equipo no llega al backend instalado; el resto sí', () => {
    expect(withoutPlanEnv(env({ POS_LICENSING_MODE: 'off', pos_licensing_mode: 'off', POS_BILLING_URL: 'http://x', POS_BILLING_KEY: 'k', POS_LAN_ENABLED: '1', PATH: '/bin' })))
      .toEqual({ POS_LAN_ENABLED: '1', PATH: '/bin' })
  })

  it('never spawns once the start was cancelled', async () => {
    const controller = new AbortController()
    controller.abort()
    const spawnProcess = jest.fn()
    await expect(startBackendProcess({ executable: node, env: env({}), spawnProcess: spawnProcess as never, signal: controller.signal }))
      .rejects.toBeInstanceOf(BackendStartAbortedError)
    expect(spawnProcess).not.toHaveBeenCalled()
  })

  it('parses only valid DB_LOCKED lines', () => {
    expect(parseDbLockedLine('POS_DB_LOCKED {"pid":87253,"startedAt":"x"}')).toEqual({ pid: 87253, startedAt: 'x' })
    expect(parseDbLockedLine('POS_DB_LOCKED {"pid":0}')).toBeNull()
    expect(parseDbLockedLine('POS_DB_LOCKED {oops')).toBeNull()
    expect(parseDbLockedLine('other')).toBeNull()
  })

  it('rejects with DB_LOCKED_CODE and the owner when another server holds the database', async () => {
    await expect(startBackendProcess({
      executable: node,
      env: { ...process.env },
      spawnProcess: spawnFake(env({ FAKE_DB_LOCKED_BY: '87253' }))
    })).rejects.toMatchObject({ code: DB_LOCKED_CODE, lockOwner: { pid: 87253 } })
  })

  it('rejects when the backend dies before READY', async () => {
    await expect(startBackendProcess({
      executable: node,
      env: { ...process.env },
      spawnProcess: spawnFake(env({ FAKE_EXIT_BEFORE_READY: '1' }))
    })).rejects.toThrow(/antes de estar disponible/)
  })

  it('exposes EADDRINUSE from the backend diagnostics in the rejection', async () => {
    const blocker = await occupy()
    try {
      await expect(startBackendProcess({
        executable: node,
        env: { ...process.env, PORT: String(blocker.port), POS_BIND_HOST: '127.0.0.1' },
        spawnProcess: spawnFake()
      })).rejects.toMatchObject({ code: 'EADDRINUSE' })
    } finally {
      await close(blocker.server)
    }
  })
})

describe('ServiceOrchestrator', () => {
  const makeOrchestrator = (registryFile: string, runtimeEnv: NodeJS.ProcessEnv, extra: Partial<ConstructorParameters<typeof ServiceOrchestrator>[0]> = {}) =>
    new ServiceOrchestrator({
      registry: new ServiceRegistry(registryFile),
      nextDir: '/unused',
      backendExecutable: node,
      baseEnv: env({ ...process.env, POS_LAN_ENABLED: '0' }),
      runtimeEnv,
      startNext: async ({ host, preferred }) => {
        const server = createServer((_req, res) => res.end('page'))
        const port = await listenWithFallback(server, { service: 'frontend', host, preferred })
        return { server, host, port, close: () => close(server) }
      },
      startBackend: (options) => startBackendProcess({ ...options, spawnProcess: spawnFake() }),
      ...extra
    })

  it('starts frontend then backend, publishes endpoints and CORS origins, and shuts down', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    const runtimeEnv = env({})
    const orchestrator = makeOrchestrator(file, runtimeEnv)
    const endpoints = await orchestrator.start()
    expect(runtimeEnv.POS_BACKEND_URL).toBe(endpoints.backendUrl)
    expect(runtimeEnv.POS_LAN_ENABLED).toBe('0')
    const backendPort = Number(new URL(endpoints.backendUrl).port)
    const health = await getJson(`http://127.0.0.1:${backendPort}/`)
    expect(String(health.origins)).toContain(endpoints.frontendUrl)
    await orchestrator.stop()
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    expect(saved.services.backend.status).toBe('stopped')
  })

  it('reuses the last ports after a full restart, and moves when they are taken', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    const first = makeOrchestrator(file, env({}))
    const before = await first.start()
    await first.stop()
    // Simulate the previous process being gone.
    const data = JSON.parse(readFileSync(file, 'utf8'))
    data.pid = 999_999_9
    writeFileSync(file, JSON.stringify(data))

    const backendPort = Number(new URL(before.backendUrl).port)
    const blocker = createServer()
    await new Promise<void>((resolve) => blocker.listen(backendPort, '127.0.0.1', resolve))
    const second = makeOrchestrator(file, env({}))
    const after = await second.start()
    expect(after.frontendUrl).toBe(before.frontendUrl)
    expect(after.backendUrl).not.toBe(before.backendUrl)
    await second.stop()
    await close(blocker)
  })

  it('restarts a crashed backend (bounded) and reports new endpoints', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    const changed = jest.fn()
    const orchestrator = makeOrchestrator(file, env({}), { onEndpointsChanged: changed, restartPolicy: { max: 1, windowMs: 60_000 } })
    const endpoints = await orchestrator.start()
    const pid = JSON.parse(readFileSync(file, 'utf8')).services.backend.pid as number
    process.kill(pid, 'SIGKILL')
    await waitFor(() => changed.mock.calls.length > 0)
    expect(changed).toHaveBeenCalledTimes(1)
    const restarted = changed.mock.calls[0][0] as { backendUrl: string }
    expect(await getJson(`${restarted.backendUrl.replace('localhost', '127.0.0.1')}/`)).toMatchObject({ service: 'backend' })
    expect(restarted.backendUrl).toBe(endpoints.backendUrl)
    await orchestrator.stop()
  })

  it('LAN restarts do not consume the crash budget; reaching the crash limit is reported', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    const changed = jest.fn()
    const orchestrator = makeOrchestrator(file, env({}), { onEndpointsChanged: changed, restartPolicy: { max: 1, windowMs: 60_000 } })
    await orchestrator.start()
    await orchestrator.restartBackend('network_changed')
    await orchestrator.restartBackend('network_changed') // over the network budget: ignored
    expect(changed).toHaveBeenCalledTimes(1)
    const pid = () => JSON.parse(readFileSync(file, 'utf8')).services.backend.pid as number
    process.kill(pid(), 'SIGKILL')
    await waitFor(() => changed.mock.calls.length === 2)
    expect((changed.mock.calls[1][0] as { backendUrl: string }).backendUrl).not.toBe('')
    process.kill(pid(), 'SIGKILL') // over the crash budget: the window is told
    await waitFor(() => changed.mock.calls.length === 3)
    expect((changed.mock.calls[2][0] as { backendUrl: string }).backendUrl).toBe('')
    await orchestrator.stop()
  })

  /** Controlled handle: exits only when told to. */
  const fakeHandle = (port: number) => {
    let exit: (code: number) => void = () => undefined
    const exited = new Promise<number | null>((resolve) => { exit = resolve })
    const handle: BackendHandle = { pid: 1, host: '127.0.0.1', port, graphqlPath: '/graphql', printManagerPort: null, exited, stop: async () => undefined }
    return { handle, exit }
  }
  const stubNext = async ({ host }: { host: string }) => ({ server: createServer(), host, port: 1, close: async () => undefined })

  it('an old backend exiting after a restart does not trigger another restart', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    const handles = [fakeHandle(4101), fakeHandle(4102)]
    const startBackend = jest.fn(async () => handles[startBackend.mock.calls.length - 1].handle)
    const orchestrator = makeOrchestrator(file, env({}), { startNext: stubNext, startBackend })
    await orchestrator.start()
    await orchestrator.restartBackend('network_changed')
    handles[0].exit(0)
    await handles[0].handle.exited
    // Negative check: give a (wrong) crash restart the chance to start; stop() awaits it.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(orchestrator.endpoints().backendUrl).toBe('http://localhost:4102')
    await orchestrator.stop()
    expect(startBackend).toHaveBeenCalledTimes(2)
  })

  it('offers the https side of the LAN gateway with a certificate per address, and survives without one', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    let address: string | null = '192.168.1.40'
    let reportChange = () => {}
    let failing = false
    const lanCertificate = jest.fn((host: string) => {
      if (failing) {throw new Error('disk full')}
      return { key: `key-${host}`, cert: `cert-${host}` }
    })
    const startLan = jest.fn(async ({ address: host, tls }: Parameters<NonNullable<OrchestratorDeps['startLan']>>[0]) => ({
      port: 45678, url: `http://${host}:45678`,
      securePort: tls ? 45679 : null, secureUrl: tls ? `https://${host}:45679` : null,
      close: async () => undefined
    }))
    const orchestrator = makeOrchestrator(file, env({}), {
      baseEnv: env({ POS_LAN_ENABLED: '1' }),
      lanAddress: () => address,
      watchLan: (onChange) => {
        reportChange = () => onChange(address, null)
        return () => undefined
      },
      startNext: stubNext,
      startBackend: jest.fn(async () => fakeHandle(4112).handle),
      startLan,
      lanCertificate
    })
    const initial = await orchestrator.start()
    expect(initial.lanSecureUrl).toBe('https://192.168.1.40:45679')
    expect(startLan.mock.calls[0][0].tls).toEqual({ key: 'key-192.168.1.40', cert: 'cert-192.168.1.40' })

    // New address: new certificate (it must cover that IP), same https port when possible.
    address = '10.0.0.9'
    reportChange()
    await waitFor(() => orchestrator.endpoints().lanSecureUrl === 'https://10.0.0.9:45679')
    expect(startLan.mock.calls[1][0].tls).toEqual({ key: 'key-10.0.0.9', cert: 'cert-10.0.0.9' })
    expect(startLan.mock.calls[1][0].securePreferred).toBe(45679)

    // A certificate failure costs only https: the LAN address keeps working over http.
    failing = true
    address = '10.0.0.10'
    reportChange()
    await waitFor(() => orchestrator.endpoints().lanUrl === 'http://10.0.0.10:45678')
    expect(orchestrator.endpoints().lanSecureUrl).toBeNull()
    expect(startLan.mock.calls[2][0].tls).toBeNull()

    await orchestrator.setLanEnabled(false)
    expect(orchestrator.endpoints().lanSecureUrl).toBeNull()
    await orchestrator.stop()
  })

  it('rebinds LAN without restarting the backend or print manager', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    const startBackend = jest.fn(async () => fakeHandle(4111).handle)
    const closeLan = jest.fn(async () => undefined)
    let address: string | null = '192.168.1.40'
    let reportChange = () => {}
    const startLan = jest.fn(async ({ address: host }: Parameters<NonNullable<OrchestratorDeps['startLan']>>[0]) => ({ port: 45678, url: `http://${host}:45678`, close: closeLan }))
    const orchestrator = makeOrchestrator(file, env({}), {
      baseEnv: env({ POS_LAN_ENABLED: '1' }),
      lanAddress: () => address,
      watchLan: (onChange) => {
        reportChange = () => onChange(address, null)
        return () => undefined
      },
      startNext: stubNext,
      startBackend,
      startLan
    })
    const initial = await orchestrator.start()
    expect(initial.lanUrl).toBe('http://192.168.1.40:45678')
    address = '10.0.0.9'
    reportChange()
    await waitFor(() => orchestrator.endpoints().lanUrl === 'http://10.0.0.9:45678')
    expect(startLan.mock.calls[1][0].preferred).toBe(45678)
    expect(orchestrator.endpoints().backendUrl).toBe(initial.backendUrl)
    expect(orchestrator.endpoints().printManagerPort).toBe(initial.printManagerPort)
    expect(startBackend).toHaveBeenCalledTimes(1)
    await orchestrator.setLanEnabled(false)
    expect(orchestrator.endpoints().lanUrl).toBeNull()
    expect(closeLan).toHaveBeenCalledTimes(2)
    expect(startBackend).toHaveBeenCalledTimes(1)
    await orchestrator.stop()
  })

  it('stop() during a slow backend start ends it (no orphan) and never spawns again', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    const changed = jest.fn()
    const spawned: number[] = []
    const runtimeEnv = env({})
    const orchestrator = makeOrchestrator(file, runtimeEnv, {
      startNext: stubNext,
      onEndpointsChanged: changed,
      startBackend: (options) => startBackendProcess({
        ...options,
        spawnProcess: ((f: string, a: string[], o: { env: NodeJS.ProcessEnv }) => {
          const child = (spawnFake(env({ FAKE_READY_DELAY_MS: '60000' })) as unknown as (...x: unknown[]) => { pid: number })(f, a, o)
          spawned.push(child.pid)
          return child
        }) as never
      })
    })
    await orchestrator.startFrontend()
    const backend = orchestrator.startBackend()
    await waitFor(() => spawned.length === 1)
    const started = Date.now()
    await orchestrator.stop()
    expect(Date.now() - started).toBeLessThan(10_000)
    expect(() => process.kill(spawned[0], 0)).toThrow()
    expect((await backend).backendUrl).toBe('')
    expect(spawned).toHaveLength(1)
    expect(changed).not.toHaveBeenCalled()
    expect(runtimeEnv.POS_BACKEND_URL).toBeUndefined()
    expect(runtimeEnv.POS_RUNTIME_MANAGED).toBe('1')
  }, 20_000)

  it('opens the frontend first and reports the backend when it becomes ready', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    const changed = jest.fn()
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => { release = resolve })
    const runtimeEnv = env({})
    const orchestrator = makeOrchestrator(file, runtimeEnv, {
      startNext: stubNext,
      startBackend: async () => { await gate; return fakeHandle(4121).handle },
      onEndpointsChanged: changed
    })
    const frontend = await orchestrator.startFrontend()
    expect(frontend.frontendUrl).toBe('http://localhost:1')
    expect(frontend.backendUrl).toBe('')
    const backend = orchestrator.startBackend()
    expect(changed).not.toHaveBeenCalled()
    release()
    expect((await backend).backendUrl).toBe('http://localhost:4121')
    expect(changed).toHaveBeenCalledWith(expect.objectContaining({ backendUrl: 'http://localhost:4121' }))
    expect(runtimeEnv.POS_BACKEND_URL).toBe('http://localhost:4121')
    await orchestrator.stop()
  })

  it('retries on an OS-assigned port only when the preferred one is in use', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    writeFileSync(file, JSON.stringify({ pid: 999_999_9, services: { backend: { id: 'backend', port: 45555 } } }))
    const fail = (code?: string) => jest.fn(async () => {
      const error: NodeJS.ErrnoException = new Error('boom')
      if (code) {error.code = code}
      throw error
    })
    const other = fail()
    await makeOrchestrator(file, env({}), { startNext: stubNext, startBackend: other }).start()
    expect(other).toHaveBeenCalledTimes(1)
    writeFileSync(file, JSON.stringify({ pid: 999_999_9, services: { backend: { id: 'backend', port: 45555 } } }))
    const inUse = fail('EADDRINUSE')
    await makeOrchestrator(file, env({}), { startNext: stubNext, startBackend: inUse }).start()
    expect(inUse).toHaveBeenCalledTimes(2)
  })

  it('exposes a locked-database start failure and starts again on retryBackend()', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    const locked = Object.assign(new Error('locked'), { code: DB_LOCKED_CODE, lockOwner: { pid: 87253, startedAt: null } })
    let calls = 0
    const startBackend = jest.fn(async () => {
      calls++
      if (calls === 1) {throw locked}
      return fakeHandle(4131).handle
    })
    const orchestrator = makeOrchestrator(file, env({}), { startNext: stubNext, startBackend })
    const first = await orchestrator.start()
    expect(first.backendUrl).toBe('')
    expect(orchestrator.backendStartFailure()).toMatchObject({ code: DB_LOCKED_CODE, lockOwner: { pid: 87253 } })
    const second = await orchestrator.retryBackend()
    expect(second.backendUrl).toBe('http://localhost:4131')
    expect(orchestrator.backendStartFailure()).toBeUndefined()
    // Already running: no second backend.
    await orchestrator.retryBackend()
    expect(startBackend).toHaveBeenCalledTimes(2)
    await orchestrator.stop()
  })

  describe('caída del backend en plena jornada', () => {
    const boom = (): Promise<BackendHandle> => Promise.reject(new Error('El backend terminó antes de estar disponible'))
    const settle = () => new Promise((resolve) => setTimeout(resolve, 50))
    /** Orquestador y recuperación conectados como en main.ts; `starts` son los arranques, en orden. */
    const setup = async (starts: Array<() => Promise<BackendHandle>>, max = 3) => {
      const startBackend = jest.fn(() => starts[startBackend.mock.calls.length - 1]())
      const state = { stopping: false }
      const lost = jest.fn()
      const resolveLock = jest.fn(async (_owner: { pid: number }) => false)
      const reportFailure = jest.fn(async (_detail: string) => false)
      const orchestrator = makeOrchestrator(join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json'), env({}), {
        startNext: stubNext, startBackend, restartPolicy: { max, windowMs: 60_000 },
        onBackendLost: () => { lost(); void recover() }
      })
      const recover = createBackendRecovery({
        failure: () => orchestrator.backendStartFailure(), stopping: () => state.stopping, resolveLock, reportFailure,
        retry: () => orchestrator.retryBackend()
      })
      await orchestrator.start()
      return { orchestrator, recover, startBackend, reportFailure, resolveLock, lost, state }
    }

    it('si el reinicio falla avisa una sola vez y «Reintentar» lo vuelve a iniciar', async () => {
      const first = fakeHandle(4141)
      const app = await setup([async () => first.handle, boom, async () => fakeHandle(4142).handle])
      let answer: (retry: boolean) => void = () => undefined
      app.reportFailure.mockImplementation(() => new Promise<boolean>((resolve) => { answer = resolve }))
      first.exit(1)
      await waitFor(() => app.reportFailure.mock.calls.length === 1)
      expect(app.reportFailure).toHaveBeenCalledWith('El backend terminó antes de estar disponible')
      // Con el aviso abierto, otra llamada no abre un segundo ni el de base bloqueada.
      await app.recover()
      expect(app.startBackend).toHaveBeenCalledTimes(2)
      answer(true)
      await waitFor(() => app.orchestrator.endpoints().backendUrl === 'http://localhost:4142')
      await settle()
      expect(app.lost).toHaveBeenCalledTimes(1)
      expect(app.reportFailure).toHaveBeenCalledTimes(1)
      expect(app.resolveLock).not.toHaveBeenCalled()
      expect(app.startBackend).toHaveBeenCalledTimes(3)
      await app.orchestrator.stop()
    })

    it('si el reinicio automático funciona no avisa', async () => {
      const first = fakeHandle(4143)
      const app = await setup([async () => first.handle, async () => fakeHandle(4144).handle])
      first.exit(1)
      await waitFor(() => app.orchestrator.endpoints().backendUrl === 'http://localhost:4144')
      await settle()
      expect(app.lost).not.toHaveBeenCalled()
      await app.orchestrator.stop()
    })

    it('al llegar al límite de reinicios avisa; sin reintento no arranca nada', async () => {
      const handles = [fakeHandle(4145), fakeHandle(4146)]
      const app = await setup(handles.map(({ handle }) => async () => handle), 1)
      handles[0].exit(1)
      await waitFor(() => app.orchestrator.endpoints().backendUrl === 'http://localhost:4146')
      handles[1].exit(1)
      await waitFor(() => app.reportFailure.mock.calls.length === 1)
      await settle()
      expect(app.reportFailure.mock.calls).toEqual([['El servidor local se cerró varias veces seguidas']])
      expect(app.startBackend).toHaveBeenCalledTimes(2)
      await app.orchestrator.stop()
    })

    it('si al reiniciar otro servidor tiene la base, solo sale el diálogo de base bloqueada', async () => {
      const first = fakeHandle(4147)
      const locked = Object.assign(new Error('locked'), { code: DB_LOCKED_CODE, lockOwner: { pid: 87253, startedAt: null } })
      const app = await setup([async () => first.handle, () => Promise.reject(locked)])
      first.exit(1)
      await waitFor(() => app.resolveLock.mock.calls.length === 1)
      await settle()
      expect(app.resolveLock).toHaveBeenCalledWith({ pid: 87253, startedAt: null })
      expect(app.reportFailure).not.toHaveBeenCalled()
      await app.orchestrator.stop()
    })

    it('durante el cierre no avisa: ni si cae al cerrar, ni si el reinicio se corta', async () => {
      const first = fakeHandle(4148)
      let failRestart: () => void = () => undefined
      const app = await setup([async () => first.handle, () => new Promise((_resolve, reject) => { failRestart = () => reject(new Error('cancelado')) })])
      first.exit(1)
      await waitFor(() => app.startBackend.mock.calls.length === 2)
      const stopped = app.orchestrator.stop()
      failRestart()
      await stopped
      await settle()
      expect(app.lost).not.toHaveBeenCalled()
    })

    it('si la app se cierra con el aviso abierto, «Reintentar» ya no arranca nada', async () => {
      const first = fakeHandle(4149)
      const app = await setup([async () => first.handle, boom])
      app.reportFailure.mockImplementation(async () => { app.state.stopping = true; return true })
      const retry = jest.spyOn(app.orchestrator, 'retryBackend')
      first.exit(1)
      await waitFor(() => app.reportFailure.mock.calls.length === 1)
      await settle()
      expect(retry).not.toHaveBeenCalled()
      await app.recover()
      expect(app.reportFailure).toHaveBeenCalledTimes(1)
      await app.orchestrator.stop()
    })

    it('un reintento mientras se reinicia solo espera: nunca dos backends', async () => {
      const first = fakeHandle(4150)
      let ready: () => void = () => undefined
      const second = fakeHandle(4151)
      const app = await setup([async () => first.handle, () => new Promise((resolve) => { ready = () => resolve(second.handle) }), async () => fakeHandle(4152).handle])
      first.exit(1)
      await waitFor(() => app.startBackend.mock.calls.length === 2)
      const retried = app.orchestrator.retryBackend()
      await settle()
      expect(app.startBackend).toHaveBeenCalledTimes(2)
      ready()
      expect((await retried).backendUrl).toBe('http://localhost:4151')
      expect(app.startBackend).toHaveBeenCalledTimes(2)
      await app.orchestrator.stop()
    })
  })

  it('stop() resolves while a WebSocket client is connected (Cmd+Q / quitAndInstall)', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    const createNextApp = (() => ({
      prepare: async () => undefined,
      getRequestHandler: () => async (_req: unknown, res: { end: (body: string) => void }) => res.end('page')
    })) as never
    const orchestrator = makeOrchestrator(file, env({}), {
      startNext: (options) => startNextJSServer({ ...options, createNextApp }),
      attachRealtime: attachRealtimeHub,
      shutdownTimeoutMs: 60_000
    })
    try {
      const endpoints = await orchestrator.start()
      const ws = new WebSocket(`${endpoints.frontendUrl.replace('localhost', '127.0.0.1')}${REALTIME_PATH}`.replace('http', 'ws'))
      await new Promise((resolve, reject) => { ws.once('message', resolve); ws.once('error', reject) })
      const result = await Promise.race([
        orchestrator.stop().then(() => 'stopped'),
        new Promise((resolve) => setTimeout(() => resolve('hang'), 3000))
      ])
      expect(result).toBe('stopped')
    } finally {
      await closeRealtimeHub()
    }
  })

  it('stop() is bounded even if a service never closes', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    const orchestrator = makeOrchestrator(file, env({}), {
      startNext: async ({ host }) => ({ server: createServer(), host, port: 1, close: () => new Promise<void>(() => undefined) }),
      startBackend: async () => fakeHandle(4103).handle,
      shutdownTimeoutMs: 100
    })
    await orchestrator.start()
    await expect(orchestrator.stop()).resolves.toBeUndefined()
  })
})

describe('network discovery', () => {
  const nic = (address: string, internal = false) => [{ address, family: 'IPv4', internal } as never]

  it('prefers Wi‑Fi/Ethernet and skips VPN, loopback and link-local', () => {
    expect(lanIpv4(env({}), { lo0: nic('127.0.0.1', true), utun3: nic('10.8.0.2'), en5: nic('169.254.1.1'), en0: nic('192.168.1.40') })).toBe('192.168.1.40')
  })

  it('honours an explicit interface', () => {
    expect(lanIpv4(env({}), { 'Local Area Connection': nic('192.168.1.41'), 'vEthernet (Default Switch)': nic('10.0.0.7') })).toBe('192.168.1.41')
    expect(lanIpv4(env({ POS_LAN_INTERFACE: 'eth1' }), { en0: nic('192.168.1.40'), eth1: nic('10.0.0.7') })).toBe('10.0.0.7')
  })

  it('reports IP changes', () => {
    jest.useFakeTimers()
    try {
      const values = ['192.168.1.2', '192.168.1.2', '10.0.0.9']
      const onChange = jest.fn()
      const stop = watchLanAddress(onChange, 1000, () => values.shift() ?? '10.0.0.9')
      jest.advanceTimersByTime(2000)
      expect(onChange).toHaveBeenCalledWith('10.0.0.9', '192.168.1.2')
      stop()
    } finally {
      jest.useRealTimers()
    }
  })
})

describe('packaging edge cases', () => {
  it('keeps the window path alive when the backend cannot start (e.g. binary missing)', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'pos-orch-')), 'services.json')
    const runtimeEnv = env({ POS_BACKEND_URL: 'http://stale' })
    const orchestrator = new ServiceOrchestrator({
      registry: new ServiceRegistry(file),
      nextDir: '/unused',
      backendExecutable: '/does/not/exist',
      baseEnv: env({ POS_LAN_ENABLED: '0' }),
      runtimeEnv,
      startNext: async ({ host }) => {
        const server = createServer()
        const port = await listenWithFallback(server, { service: 'frontend', host })
        return { server, host, port, close: () => close(server) }
      }
    })
    const endpoints = await orchestrator.start()
    expect(endpoints.frontendUrl).toMatch(/^http:\/\/localhost:\d+$/)
    expect(endpoints.backendUrl).toBe('')
    expect(runtimeEnv.POS_BACKEND_URL).toBeUndefined()
    expect(JSON.parse(readFileSync(file, 'utf8')).services.backend.status).toBe('unavailable')
    await orchestrator.stop()
  })

  it('allows overriding the backend executable for support/testing', async () => {
    const { backendExecutable } = await import('../services/startBackend')
    expect(backendExecutable('win32', 'x64', '/res', env({}))).toBe(join('/res', 'front-back-server.exe'))
    expect(backendExecutable('linux', 'x64', '/res', env({ POS_BACKEND_EXECUTABLE: '/opt/backend' }))).toBe('/opt/backend')
    expect(() => backendExecutable('linux', 'x64', '/res', env({}))).toThrow(/no soportada/)
  })

  it('loads the standalone Next config like Next’s own server.js', async () => {
    const { loadStandaloneConfig } = await import('../services/startNextServer')
    const dir = mkdtempSync(join(tmpdir(), 'pos-next-'))
    const standaloneEnv = env({})
    expect(loadStandaloneConfig(dir, standaloneEnv)).toBe(false)
    const { mkdirSync } = await import('node:fs')
    mkdirSync(join(dir, '.next'))
    writeFileSync(join(dir, '.next', 'required-server-files.json'), JSON.stringify({ config: { reactStrictMode: true } }))
    expect(loadStandaloneConfig(dir, standaloneEnv)).toBe(true)
    expect(JSON.parse(standaloneEnv.__NEXT_PRIVATE_STANDALONE_CONFIG ?? '{}')).toEqual({ reactStrictMode: true })
  })
})
