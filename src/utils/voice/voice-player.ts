import type { VoiceAnnouncement, VoiceChannel, VoiceSegment } from './announcements'
import { eventKeys, type VoiceEventDefinition, type VoiceEvents } from './sequence'

/** Pausa entre locuciones completas. Los clips de una misma locución van seguidos según su duración. */
export const PHRASE_GAP_SECONDS = 0.2
/** Margen para programar el primer buffer en el futuro (evita recortar su inicio). */
const START_LEAD_SECONDS = 0.03
/** Un anuncio que no pudo empezar en este tiempo ya no describe la caja: se descarta. */
export const DEFAULT_ANNOUNCEMENT_TTL_MS = 8000
/** Si `onended` no llega (contexto suspendido a mitad), la cola se libera igualmente. */
const END_SAFETY_MS = 750
/** Envolvente por clip: rampa corta de entrada/salida para que ninguna unión produzca clic. */
export const CLIP_RAMP_SECONDS = 0.004
/** Clips decodificados en memoria (LRU). El paquete completo no se decodifica de una vez. */
export const DECODED_CACHE_LIMIT = 160
/** Solo rutas relativas dentro de la carpeta de voz. */
const CLIP_PATH = /^[a-z]+\/[a-z0-9-]+\.(?:flac|wav)$/

interface VoiceIndex {
  files: ReadonlyMap<string, string>
  events: VoiceEvents
}

export interface VoicePlayerOptions {
  /** URL base de los clips, con barra final (p. ej. /voice/es-CO-avisos/). Servida en local, sin red externa. */
  baseUrl: string
  createContext?: () => AudioContext | null
  fetchImpl?: typeof fetch
  now?: () => number
}

export interface AnnounceOptions {
  ttlMs?: number
  /**
   * Canales que este anuncio vuelve obsoletos: se quitan de la cola y, si suenan, se detienen.
   * Lo encolado de su propio canal siempre se reemplaza; lo que ya suena de él no se corta salvo que se incluya aquí.
   */
  replaces?: readonly VoiceChannel[]
}

interface QueueItem {
  announcement: VoiceAnnouncement
  expiresAt: number
}

interface Playback {
  channel: VoiceChannel
  sources: AudioBufferSourceNode[]
  token: number
  timer: ReturnType<typeof setTimeout> | null
}

const defaultContext = (): AudioContext | null => {
  if (typeof window === 'undefined') {return null}
  const Ctor = window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) {return null}
  try { return new Ctor() } catch { return null }
}

const isEventDefinition = (value: unknown): value is VoiceEventDefinition =>
  typeof (value as VoiceEventDefinition)?.clip === 'string' && typeof (value as VoiceEventDefinition)?.monto === 'boolean'

/**
 * Reproduce anuncios hechos de clips locales con Web Audio. Un anuncio a la vez (sin solapes),
 * sin red externa y sin lanzar nunca: si el audio falla, la caja sigue igual.
 */
export class VoicePlayer {
  private readonly options: Required<Omit<VoicePlayerOptions, 'fetchImpl'>> & { fetchImpl: typeof fetch | null }
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private index: Promise<VoiceIndex> | null = null
  private readonly decoded = new Map<string, Promise<AudioBuffer>>()
  private queue: QueueItem[] = []
  private current: Playback | null = null
  private token = 0
  private pumping = false
  private muted = false
  private volume = 0.7

  constructor (options: VoicePlayerOptions) {
    this.options = {
      baseUrl: options.baseUrl,
      createContext: options.createContext ?? defaultContext,
      fetchImpl: options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null),
      now: options.now ?? (() => Date.now())
    }
  }

  /** Lee manifest.json y eventos.json (sin contexto de audio: se puede llamar antes de la interacción). */
  preload (): Promise<void> {
    return this.loadIndex().then(() => undefined, () => undefined)
  }

  /**
   * Crea/reanuda el AudioContext. Debe llamarse desde una interacción del usuario.
   * @returns se resuelve cuando el contexto quedó reanudado (o no se pudo); nunca rechaza
   */
  unlock (): Promise<void> {
    let resumed: Promise<void> = Promise.resolve()
    try {
      if (!this.ctx) {
        const ctx = this.options.createContext()
        if (!ctx) {return resumed}
        const master = ctx.createGain()
        master.gain.value = this.volume
        master.connect(ctx.destination)
        this.ctx = ctx
        this.master = master
      }
      if (this.ctx.state === 'suspended') {resumed = this.ctx.resume().catch(() => undefined)}
      // Precarga los inicios de locución (total, pago, cambio, gracias…): siempre se usan.
      void this.loadIndex()
        .then(index => Promise.all(Object.values(index.events).map(event => this.buffer(index, event.clip))))
        .catch(() => undefined)
    } catch { /* sin audio la caja continúa */ }
    return resumed
  }

  get unlocked (): boolean {
    return this.ctx?.state === 'running'
  }

  setMuted (muted: boolean): void {
    this.muted = muted
    if (muted) {
      this.queue = []
      this.stopCurrent()
    }
  }

  /** @param volume 0–100, como la preferencia soundVolume */
  setVolume (volume: number): void {
    const level = Number.isFinite(volume) ? Math.max(0, Math.min(100, volume)) / 100 : 0.7
    this.volume = level
    try { if (this.master) {this.master.gain.value = level} } catch { /* ignorado */ }
  }

  /** @returns false si se descartó (silenciado o volumen 0) */
  announce (announcement: VoiceAnnouncement, options: AnnounceOptions = {}): boolean {
    if (this.muted || this.volume === 0 || announcement.segments.length === 0) {return false}
    const obsolete = new Set<VoiceChannel>([announcement.channel, ...(options.replaces ?? [])])
    this.queue = this.queue.filter(item => !obsolete.has(item.announcement.channel))
    // Solo se interrumpe lo que suena si el llamador lo declara obsoleto de forma explícita.
    if (this.current && options.replaces?.includes(this.current.channel)) {
      this.stopCurrent()
    }
    this.queue.push({ announcement, expiresAt: this.options.now() + (options.ttlMs ?? DEFAULT_ANNOUNCEMENT_TTL_MS) })
    void this.pump()
    return true
  }

  /** Quita de la cola y detiene lo que suene de ese canal (p. ej. un pendiente ya resuelto). */
  cancel (channel: VoiceChannel): void {
    this.queue = this.queue.filter(item => item.announcement.channel !== channel)
    if (this.current?.channel === channel) {
      this.stopCurrent()
      void this.pump()
    }
  }

  private loadIndex (): Promise<VoiceIndex> {
    if (this.index) {return this.index}
    const fetchImpl = this.options.fetchImpl
    if (!fetchImpl) {return Promise.reject(new Error('fetch no disponible'))}
    const readJson = async (name: string): Promise<Record<string, unknown>> => {
      const response = await fetchImpl(`${this.options.baseUrl}${name}`)
      if (!response.ok) {throw new Error(`${name} ${response.status}`)}
      return await response.json() as Record<string, unknown>
    }
    const load = async (): Promise<VoiceIndex> => {
      const [manifest, rawEvents] = await Promise.all([readJson('manifest.json'), readJson('eventos.json')])
      const files = new Map<string, string>()
      for (const [key, entry] of Object.entries(manifest)) {
        const file = (entry as { archivo?: unknown })?.archivo
        if (typeof file === 'string' && CLIP_PATH.test(file)) {files.set(key, file)}
      }
      const events: Record<string, VoiceEventDefinition> = {}
      for (const [name, entry] of Object.entries(rawEvents)) {
        if (isEventDefinition(entry) && files.has(entry.clip)) {events[name] = { clip: entry.clip, monto: entry.monto }}
      }
      return { files, events }
    }
    this.index = load().catch((error: unknown) => {
      this.index = null // permite reintentar en el siguiente anuncio
      throw error
    })
    return this.index
  }

  /** Lee y decodifica un clip; caché LRU de buffers decodificados. */
  private buffer (index: VoiceIndex, key: string): Promise<AudioBuffer> {
    const cached = this.decoded.get(key)
    if (cached) {
      this.decoded.delete(key)
      this.decoded.set(key, cached)
      return cached
    }
    const ctx = this.ctx
    const file = index.files.get(key)
    const fetchImpl = this.options.fetchImpl
    if (!ctx || !file || !fetchImpl) {return Promise.reject(new Error(`clip no disponible: ${key}`))}
    const pending = fetchImpl(`${this.options.baseUrl}${file}`)
      .then(response => {
        if (!response.ok) {throw new Error(`clip ${key} ${response.status}`)}
        return response.arrayBuffer()
      })
      .then(data => ctx.decodeAudioData(data))
      .catch((error: unknown) => {
        this.decoded.delete(key)
        throw error
      })
    this.decoded.set(key, pending)
    if (this.decoded.size > DECODED_CACHE_LIMIT) {
      const oldest = this.decoded.keys().next().value
      if (oldest !== undefined) {this.decoded.delete(oldest)}
    }
    return pending
  }

  /**
   * Clips de cada locución. Un evento que el paquete no trae usa su alternativa o se omite;
   * null si no queda nada que decir o falta algún clip (el anuncio se descarta entero).
   */
  private async resolve (announcement: VoiceAnnouncement): Promise<AudioBuffer[][] | null> {
    const index = await this.loadIndex()
    const has = (key: string) => index.files.has(key)
    // Evento ausente: alternativa del segmento o se omite el segmento.
    // Clip faltante (p. ej. centavos sin locución): alternativa del segmento; sin ella no se anuncia,
    // para nunca decir un importe distinto al de la caja.
    const keysOf = (segment: VoiceSegment): string[] | null => {
      if (!Object.prototype.hasOwnProperty.call(index.events, segment.event)) {
        return segment.fallback ? keysOf(segment.fallback) : []
      }
      const keys = eventKeys(segment.event, segment.amount, has, index.events)
      if (keys.every(has)) {return keys}
      return segment.fallback ? keysOf(segment.fallback) : null
    }
    const resolved = announcement.segments.map(keysOf)
    if (resolved.some(keys => keys === null)) {return null}
    const phrases = (resolved as string[][]).filter(keys => keys.length > 0)
    if (phrases.length === 0) {return null}
    return Promise.all(phrases.map(keys => Promise.all(keys.map(key => this.buffer(index, key)))))
  }

  private stopCurrent (): void {
    const playback = this.current
    if (!playback) {return}
    this.current = null
    this.token++
    if (playback.timer) {clearTimeout(playback.timer)}
    for (const source of playback.sources) {
      try { source.onended = null; source.stop() } catch { /* ya terminó */ }
    }
  }

  private finish (token: number): void {
    if (!this.current || this.current.token !== token) {return}
    if (this.current.timer) {clearTimeout(this.current.timer)}
    this.current = null
    void this.pump()
  }

  private async pump (): Promise<void> {
    if (this.pumping) {return}
    this.pumping = true
    try {
      while (!this.current && !this.muted && this.queue.length > 0) {
        const item = this.queue.shift() as QueueItem
        if (item.expiresAt <= this.options.now()) {continue}
        const ctx = this.ctx
        if (!ctx || ctx.state !== 'running') {
          // Sin interacción previa no hay audio: el aviso se descarta en vez de sonar tarde.
          if (ctx) {void ctx.resume().catch(() => undefined)}
          continue
        }
        let clips: AudioBuffer[][] | null
        try { clips = await this.resolve(item.announcement) } catch { continue }
        if (!clips || this.muted || this.current || item.expiresAt <= this.options.now()) {continue}
        // Un anuncio nuevo del mismo canal pudo llegar durante la carga.
        if (this.queue.some(queued => queued.announcement.channel === item.announcement.channel)) {continue}
        this.play(ctx, item.announcement.channel, clips)
      }
    } finally {
      this.pumping = false
    }
  }

  private play (ctx: AudioContext, channel: VoiceChannel, clips: AudioBuffer[][]): void {
    if (!this.master) {return}
    const token = ++this.token
    const sources: AudioBufferSourceNode[] = []
    const playback: Playback = { channel, sources, token, timer: null }
    this.current = playback
    try {
      let at = ctx.currentTime + START_LEAD_SECONDS
      clips.forEach((phrase, index) => {
        if (index > 0) {at += PHRASE_GAP_SECONDS}
        for (const buffer of phrase) {
          const source = ctx.createBufferSource()
          source.buffer = buffer
          source.playbackRate.value = 1
          const envelope = ctx.createGain()
          const end = at + buffer.duration
          const ramp = Math.min(CLIP_RAMP_SECONDS, buffer.duration / 4)
          envelope.gain.setValueAtTime(0, at)
          envelope.gain.linearRampToValueAtTime(1, at + ramp)
          envelope.gain.setValueAtTime(1, end - ramp)
          envelope.gain.linearRampToValueAtTime(0, end)
          source.connect(envelope).connect(this.master as GainNode)
          source.start(at)
          sources.push(source)
          at = end
        }
      })
      const last = sources[sources.length - 1]
      if (last) {last.onended = () => this.finish(token)}
      playback.timer = setTimeout(() => this.finish(token), Math.max(0, (at - ctx.currentTime) * 1000) + END_SAFETY_MS)
    } catch {
      this.stopCurrent()
    }
  }
}
