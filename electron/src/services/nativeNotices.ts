/**
 * Avisos nativos del negocio (ventas, devoluciones, caja, stock, facturas y WhatsApp).
 *
 * Electron no incluye el servicio push de Google: `pushManager.subscribe` siempre falla. La página ya recibe estos
 * eventos en vivo, así que los informa por IPC y el proceso principal decide si muestra el aviso del sistema.
 */
import {
  readFileSync, renameSync, writeFileSync
} from 'node:fs'
import { join } from 'node:path'

import { isLocalPageUrl } from './fiscalCredentials'

export const NOTICES_FILE = 'native-notices.json'
export const NOTICE_CHANNELS = {
  STATE: 'notices:get-state',
  ENABLE: 'notices:set-enabled',
  KIND: 'notices:set-kind',
  NOTIFY: 'notices:notify',
  TEST: 'notices:test',
  OPEN: 'notices:open'
} as const

export const NOTICE_KINDS = ['sales', 'refunds', 'cash', 'stock', 'payables', 'whatsapp'] as const
export type NoticeKind = typeof NOTICE_KINDS[number]

/** Con la ventana al frente la página ya los muestra; los demás no tienen otro aviso en pantalla. */
const BACKGROUND_ONLY: ReadonlySet<NoticeKind> = new Set<NoticeKind>(['sales', 'whatsapp'])

/** Ruta interna: nunca otro origen (`//host`) ni otro esquema. */
const INTERNAL_PATH = /^\/(?!\/)[\w\-./?=&%:]{0,200}$/
const MAX_SEEN = 500

const isKind = (value: unknown): value is NoticeKind => (NOTICE_KINDS as readonly unknown[]).includes(value)
const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.trim() !== '' && value.length <= max

export interface NoticeState { supported: boolean, enabled: boolean, kinds: Record<NoticeKind, boolean> }
export interface NativeNotice { title: string, body: string, onClick: () => void }
interface StoredPreference { enabled: boolean, muted: NoticeKind[] }

/** Preferencia de este equipo: el puerto de la página cambia en cada arranque y localStorage no sobrevive. */
export class NoticePreference {
  private cached: StoredPreference | undefined

  constructor(private readonly dataDir: string) {}

  get(): StoredPreference {
    if (!this.cached) {
      try {
        const stored = JSON.parse(readFileSync(join(this.dataDir, NOTICES_FILE), 'utf8')) as { enabled?: unknown, muted?: unknown } | null
        this.cached = { enabled: stored?.enabled === true, muted: Array.isArray(stored?.muted) ? stored.muted.filter(isKind) : [] }
      } catch {
        this.cached = { enabled: false, muted: [] }
      }
    }
    return this.cached
  }

  set(next: StoredPreference): void {
    const file = join(this.dataDir, NOTICES_FILE)
    writeFileSync(`${file}.tmp`, JSON.stringify(next), { mode: 0o600 })
    renameSync(`${file}.tmp`, file)
    this.cached = next
  }
}

export interface NoticeDeps {
  supported: () => boolean
  preference: Pick<NoticePreference, 'get' | 'set'>
  windowFocused: () => boolean
  show: (notice: NativeNotice) => void
  /** Trae la ventana al frente y, si hay ruta, la abre. */
  open: (path?: string) => void
}

export class NativeNotices {
  private readonly seen = new Set<string>()

  constructor(private readonly deps: NoticeDeps) {}

  state(): NoticeState {
    const supported = this.deps.supported()
    const { enabled, muted } = this.deps.preference.get()
    const kinds = Object.fromEntries(NOTICE_KINDS.map(kind => [kind, !muted.includes(kind)])) as Record<NoticeKind, boolean>
    return { supported, enabled: supported && enabled, kinds }
  }

  setEnabled(enabled: unknown): NoticeState {
    if (typeof enabled !== 'boolean') {throw new Error('Valor no válido')}
    this.deps.preference.set({ ...this.deps.preference.get(), enabled })
    return this.state()
  }

  setKind(value: unknown): NoticeState {
    const { kind, enabled } = (value ?? {}) as { kind?: unknown, enabled?: unknown }
    if (!isKind(kind) || typeof enabled !== 'boolean') {throw new Error('Valor no válido')}
    const current = this.deps.preference.get()
    const muted = current.muted.filter(item => item !== kind)
    this.deps.preference.set({ ...current, muted: enabled ? muted : [...muted, kind] })
    return this.state()
  }

  /** Devuelve true si se mostró. `key` identifica el hecho: avisa una sola vez aunque el evento se repita. */
  notify(value: unknown): boolean {
    const {
      kind, key, title, body, path
    } = (value ?? {}) as Record<string, unknown>
    if (!isKind(kind) || !isText(key, 200) || !isText(title, 80) || !isText(body, 200)) {return false}
    if (typeof path !== 'string' || !INTERNAL_PATH.test(path)) {return false}
    const { enabled, kinds } = this.state()
    if (!enabled || !kinds[kind]) {return false}
    const id = `${kind}:${key}`
    if (this.seen.has(id)) {return false}
    this.seen.add(id)
    if (this.seen.size > MAX_SEEN) {
      const oldest = this.seen.values().next().value
      if (oldest !== undefined) {this.seen.delete(oldest)}
    }
    if (BACKGROUND_ONLY.has(kind) && this.deps.windowFocused()) {return false}
    this.deps.show({ title, body, onClick: () => { this.deps.open(path) } })
    return true
  }

  test(): boolean {
    if (!this.state().enabled) {return false}
    this.deps.show({ title: 'Prueba de aviso', body: 'Así se ven los avisos en este equipo.', onClick: () => { this.deps.open() } })
    return true
  }
}

interface NoticeEvent { sender: unknown, senderFrame: { url: string } | null }
interface NoticeIpc { handle: (channel: string, listener: (event: NoticeEvent, value?: unknown) => unknown) => void }

export const registerNoticeChannels = (
  ipc: NoticeIpc,
  notices: NativeNotices,
  page: { mainPage: () => unknown, frontendUrl: () => string | undefined }
): void => {
  const handle = (channel: string, run: (value: unknown) => unknown): void => {
    ipc.handle(channel, (event, value) => {
      const main = page.mainPage()
      if (!main || event.sender !== main || !isLocalPageUrl(event.senderFrame?.url, page.frontendUrl())) {
        throw new Error('Solicitud IPC no autorizada')
      }
      return run(value)
    })
  }
  handle(NOTICE_CHANNELS.STATE, () => notices.state())
  handle(NOTICE_CHANNELS.ENABLE, value => notices.setEnabled(value))
  handle(NOTICE_CHANNELS.KIND, value => notices.setKind(value))
  handle(NOTICE_CHANNELS.NOTIFY, value => notices.notify(value))
  handle(NOTICE_CHANNELS.TEST, () => notices.test())
}
