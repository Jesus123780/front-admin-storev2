import { randomUUID } from 'node:crypto'
import {
 mkdirSync, readFileSync, renameSync, writeFileSync 
} from 'node:fs'
import { dirname, join } from 'node:path'

import { INSTANCE_ID, logEvent } from './log'

export type ServiceId = 'frontend' | 'backend' | 'realtime' | 'print-manager' | 'lan'
export type ServiceStatus = 'starting' | 'ready' | 'unavailable' | 'stopped'

export interface ServiceRecord {
  id: ServiceId
  protocol: 'http' | 'ws'
  /** Listen address. */
  host: string
  port: number
  /** URL other local processes use (loopback). */
  internalUrl: string
  status: ServiceStatus
  pid: number
  updatedAt: string
}

interface RegistryFile {
  instance: string
  pid: number
  updatedAt: string
  services: Partial<Record<ServiceId, ServiceRecord>>
}

export const isPidAlive = (pid: number): boolean => {
  if (!Number.isInteger(pid) || pid <= 0) {return false}
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/**
 * Single source of truth for the effective endpoints of this desktop instance.
 *
 * Memory is authoritative; the file is a crash-safe snapshot (atomic
 * rename) used only as a *hint* on the next launch (reuse the last ports so
 * the page origin, and therefore its local storage, stays the same). A port
 * in the file never means the service is up: availability is confirmed by
 * readiness signals and health checks.
 */
export class ServiceRegistry {
  private readonly services = new Map<ServiceId, ServiceRecord>()

  constructor(
    readonly file: string,
    private readonly pidAlive: (pid: number) => boolean = isPidAlive
  ) {}

  /** Ports used by a previous, no longer running instance. */
  previousPorts(): Partial<Record<ServiceId, number>> {
    let data: RegistryFile
    try {
      data = JSON.parse(readFileSync(this.file, 'utf8')) as RegistryFile
    } catch {
      return {}
    }
    if (data.pid !== process.pid && this.pidAlive(data.pid)) {
      // Another live instance owns those ports: never reuse them.
      logEvent('registry', 'previous_instance_alive', { previousPid: data.pid })
      return {}
    }
    const ports: Partial<Record<ServiceId, number>> = {}
    for (const record of Object.values(data.services ?? {})) {
      if (record && Number.isInteger(record.port) && record.port > 0 && record.port < 65536) {
        ports[record.id] = record.port
      }
    }
    logEvent('registry', 'stale_snapshot_recovered', { services: Object.keys(ports).join(',') })
    return ports
  }

  upsert(record: Omit<ServiceRecord, 'updatedAt'> & { updatedAt?: string }): ServiceRecord {
    const next: ServiceRecord = { ...record, updatedAt: new Date().toISOString() }
    this.services.set(record.id, next)
    logEvent('registry', `service_${record.status}`, {
      service: record.id,
      host: record.host,
      port: record.port,
      servicePid: record.pid
    })
    this.persist()
    return next
  }

  setStatus(id: ServiceId, status: ServiceStatus): void {
    const current = this.services.get(id)
    if (current && current.status !== status) {
      this.upsert({ ...current, status })
    }
  }

  get(id: ServiceId): ServiceRecord | undefined {
    return this.services.get(id)
  }

  snapshot(): ServiceRecord[] {
    return [...this.services.values()].map((record) => ({ ...record }))
  }

  private persist(): void {
    const data: RegistryFile = {
      instance: INSTANCE_ID,
      pid: process.pid,
      updatedAt: new Date().toISOString(),
      services: Object.fromEntries(this.services)
    }
    try {
      mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 })
      const tmp = join(dirname(this.file), `.services-${randomUUID()}.tmp`)
      writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600, flag: 'wx' })
      renameSync(tmp, this.file)
    } catch (error) {
      // The in-memory registry keeps working; only the restart hint is lost.
      logEvent('registry', 'persist_failed', { message: error instanceof Error ? error.message : 'unknown' })
    }
  }
}
