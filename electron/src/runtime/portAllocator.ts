import type { Server } from 'node:http'
import {
 type AddressInfo, connect, createServer as createNetServer, type Server as NetServer
} from 'node:net'

import { logEvent } from './log'

export interface ListenOptions {
  service: string
  host: string
  /** Ports to try first (e.g. last used, historical default). Invalid entries are ignored. */
  preferred?: ReadonlyArray<number | null | undefined>
  /** Upper bound of attempts including the final OS-assigned one. */
  maxAttempts?: number
}

const RETRYABLE = new Set(['EADDRINUSE', 'EACCES'])

const listenOnce = (server: Server, port: number, host: string): Promise<number> =>
  new Promise((resolve, reject) => {
    const onError = (error: Error): void => {
      server.removeListener('listening', onListening)
      reject(error)
    }
    const onListening = (): void => {
      server.removeListener('error', onError)
      resolve((server.address() as AddressInfo).port)
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, host)
  })

/**
 * Binds the real listener: preferred ports first, then port 0 (OS-assigned).
 * There is no "probe, release, bind" step, so no other process can take the
 * port in between. Foreign processes holding a port are never touched.
 */
export async function listenWithFallback(server: Server, options: ListenOptions): Promise<number> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3)
  const preferred = [...new Set(options.preferred ?? [])].filter(
    (port): port is number => Number.isInteger(port) && (port as number) > 0 && (port as number) < 65536
  )
  const candidates = [...preferred.slice(0, maxAttempts - 1), 0]
  let lastError: unknown

  for (const candidate of candidates) {
    try {
      const port = await listenOnce(server, candidate, options.host)
      logEvent('ports', 'port_assigned', {
        service: options.service,
        host: options.host,
        port,
        requested: candidate,
        fallback: candidate === 0 && preferred.length > 0
      })
      return port
    } catch (error) {
      lastError = error
      const code = (error as NodeJS.ErrnoException).code ?? 'UNKNOWN'
      if (!RETRYABLE.has(code) || candidate === 0) {break}
      logEvent('ports', 'port_in_use', { service: options.service, port: candidate, errno: code })
    }
  }

  logEvent('ports', 'listen_failed', {
    service: options.service,
    message: lastError instanceof Error ? lastError.message : 'unknown'
  })
  throw lastError
}

/** IPv4 binds that leave [::1]:port free for another process. */
const LOOPBACK_V4_HOSTS = new Set(['127.0.0.1', '0.0.0.0'])

/** No IPv6 loopback on this machine: `localhost` can only resolve to 127.0.0.1. */
const IPV6_UNAVAILABLE = new Set(['EADDRNOTAVAIL', 'EAFNOSUPPORT', 'EPROTONOSUPPORT'])

const closeServer = (server: Server | NetServer): Promise<void> =>
  new Promise((resolve) => server.close(() => resolve()))

/**
 * Occupies [::1]:port and forwards raw TCP (HTTP and WebSocket upgrades) to
 * 127.0.0.1:port, so `http://localhost:port` can never reach another process
 * listening on the IPv6 loopback. Resolves null when IPv6 is unavailable;
 * rejects (e.g. EADDRINUSE) when the IPv6 port is taken.
 */
export async function guardIpv6Loopback(port: number, service: string): Promise<NetServer | null> {
  const guard = createNetServer((client) => {
    const upstream = connect(port, '127.0.0.1')
    const destroy = (): void => {
      client.destroy()
      upstream.destroy()
    }
    client.on('error', destroy).on('close', destroy)
    upstream.on('error', destroy).on('close', destroy)
    client.pipe(upstream).pipe(client)
  })
  try {
    await new Promise<void>((resolve, reject) => {
      guard.once('error', reject)
      guard.listen({ port, host: '::1', ipv6Only: true }, () => {
        guard.removeListener('error', reject)
        resolve()
      })
    })
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? 'UNKNOWN'
    if (IPV6_UNAVAILABLE.has(code)) {
      logEvent('ports', 'ipv6_loopback_unavailable', { service, port, errno: code })
      return null
    }
    throw error
  }
  guard.on('error', (error) => logEvent('ports', 'ipv6_guard_error', { service, message: error.message }))
  return guard
}

export interface ExclusiveListen {
  port: number
  /** IPv6 loopback forwarder (null when not needed or unavailable). */
  guard: NetServer | null
}

/**
 * listenWithFallback + exclusivity on loopback: when bound to 127.0.0.1 or 0.0.0.0 the
 * same port must also be held on ::1; if another process owns [::1]:port the
 * port is released and another one is allocated (bounded attempts).
 */
export async function listenExclusive(server: Server, options: ListenOptions): Promise<ExclusiveListen> {
  const rejected = new Set<number>()
  let lastError: unknown
  for (let attempt = 0; attempt < 3; attempt++) {
    const preferred = (options.preferred ?? []).filter((port) => !rejected.has(port as number))
    const port = await listenWithFallback(server, { ...options, preferred })
    // 0.0.0.0 is IPv4-only too: `localhost` → ::1 would reach another process.
    if (!LOOPBACK_V4_HOSTS.has(options.host)) {return { port, guard: null }}
    try {
      return { port, guard: await guardIpv6Loopback(port, options.service) }
    } catch (error) {
      lastError = error
      await closeServer(server)
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') {break}
      logEvent('ports', 'ipv6_loopback_in_use', { service: options.service, port })
      rejected.add(port)
    }
  }
  logEvent('ports', 'listen_failed', {
    service: options.service,
    message: lastError instanceof Error ? lastError.message : 'unknown'
  })
  throw lastError
}
