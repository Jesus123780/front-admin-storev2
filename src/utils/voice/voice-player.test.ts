import type { VoiceAnnouncement, VoiceSegment } from './announcements'
import { CLIP_RAMP_SECONDS, PHRASE_GAP_SECONDS, VoicePlayer } from './voice-player'

// Duración de cada clip falso = bytes / 10 segundos.
const CLIP_BYTES: Record<string, number> = { a: 5, b: 3, c: 2, 'importe-7': 4, 'ev-7': 6 }
const EVENTS = {
  ea: { clip: 'a', monto: false },
  eb: { clip: 'b', monto: false },
  ec: { clip: 'c', monto: false },
  ev: { clip: 'a', monto: true }
}

class FakeGain {
  events: Array<[string, number, number]> = []
  gain = {
    value: 1,
    setValueAtTime: (value: number, at: number) => { this.events.push(['set', value, at]) },
    linearRampToValueAtTime: (value: number, at: number) => { this.events.push(['ramp', value, at]) }
  }
  connect<T> (target: T) { return target }
}

class FakeSource {
  buffer: { duration: number } | null = null
  playbackRate = { value: 1 }
  onended: (() => void) | null = null
  startedAt: number | null = null
  stopped = false
  connect<T> (target: T) { return target }
  start (at: number) { this.startedAt = at }
  stop () { this.stopped = true }
}

const setup = ({ state = 'running', manifest }: { state?: AudioContextState, manifest?: unknown } = {}) => {
  const sources: FakeSource[] = []
  const gains: FakeGain[] = []
  const ctx = {
    state,
    currentTime: 1,
    destination: {},
    createGain: () => { const gain = new FakeGain(); gains.push(gain); return gain },
    createBufferSource: () => { const source = new FakeSource(); sources.push(source); return source },
    resume: jest.fn(() => Promise.resolve()),
    decodeAudioData: jest.fn(async (data: ArrayBuffer) => ({ duration: data.byteLength / 10 }))
  }
  const body = manifest ?? Object.fromEntries(Object.keys(CLIP_BYTES).map(key => [key, { archivo: `avisos/${key}.flac` }]))
  const fetchImpl = jest.fn(async (url: string) => {
    if (url.endsWith('manifest.json')) {return { ok: true, json: async () => body }}
    if (url.endsWith('eventos.json')) {return { ok: true, json: async () => EVENTS }}
    const key = /avisos\/([a-z0-9-]+)\.flac$/.exec(url)?.[1] ?? ''
    return { ok: key in CLIP_BYTES, status: 404, arrayBuffer: async () => new ArrayBuffer(CLIP_BYTES[key] ?? 0) }
  })
  let now = 0
  const player = new VoicePlayer({
    baseUrl: '/voice/es-CO-marcia/',
    createContext: () => ctx as unknown as AudioContext,
    fetchImpl: fetchImpl as unknown as typeof fetch,
    now: () => now
  })
  return { player, ctx, sources, gains, fetchImpl, advance: (ms: number) => { now += ms } }
}

const flush = async () => { for (let i = 0; i < 80; i++) {await Promise.resolve()} }
const item = (channel: VoiceAnnouncement['channel'], segments: VoiceSegment[], id: string = channel): VoiceAnnouncement => ({ id, channel, segments })
const ev = (event: string, amount?: number): VoiceSegment => ({ event, ...(amount === undefined ? {} : { amount }) })
const played = (sources: FakeSource[]) => sources.map(source => source.buffer?.duration)

describe('VoicePlayer', () => {
  beforeEach(() => { jest.useFakeTimers() })
  afterEach(() => { jest.useRealTimers() })

  it('programa las locuciones seguidas con 200 ms entre ellas, a velocidad normal', async () => {
    const { player, sources } = setup()
    player.unlock()
    player.announce(item('total', [ev('ea'), ev('eb')]))
    await flush()
    expect(sources.map(source => source.startedAt)).toEqual([1.03, 1.03 + 0.5 + PHRASE_GAP_SECONDS])
    expect(sources.every(source => source.playbackRate.value === 1)).toBe(true)
  })

  it('resuelve montos con la frase completa del paquete si existe', async () => {
    const { player, sources } = setup()
    player.unlock()
    player.announce(item('total', [ev('ev', 7)]))
    await flush()
    expect(played(sources)).toEqual([0.6])
  })

  it('evento ausente: usa su alternativa u omite el segmento sin descartar el anuncio', async () => {
    const { player, sources } = setup()
    player.unlock()
    await flush()
    const before = sources.length
    player.announce(item('payment', [{ event: 'pago', amount: 25500, fallback: ev('eb') }, ev('cambio', 4500), ev('gracias')]))
    await flush()
    // pago → alternativa «eb»; cambio y gracias no existen en el paquete: se omiten.
    expect(played(sources.slice(before))).toEqual([0.3])
  })

  it('clip del importe faltante (p. ej. centavos): usa la alternativa del segmento', async () => {
    const { player, sources } = setup()
    player.unlock()
    await flush()
    const before = sources.length
    player.announce(item('payment', [{ event: 'total', amount: 100.5, fallback: ev('eb') }]))
    await flush()
    expect(played(sources.slice(before))).toEqual([0.3])
  })

  it('sin nada que decir (total sin cifras en el paquete) no reproduce', async () => {
    const { player, sources } = setup()
    player.unlock()
    await flush()
    const before = sources.length
    player.announce(item('total', [ev('total', 25500)]))
    await flush()
    expect(sources).toHaveLength(before)
  })

  it('cada clip lleva envolvente de entrada y salida (sin clics en las uniones)', async () => {
    const { player, gains } = setup()
    player.unlock()
    player.announce(item('total', [ev('eb')]))
    await flush()
    const envelope = gains[gains.length - 1]
    expect(envelope.events).toEqual([
      ['set', 0, 1.03], ['ramp', 1, 1.03 + CLIP_RAMP_SECONDS], ['set', 1, 1.33 - CLIP_RAMP_SECONDS], ['ramp', 0, 1.33]
    ])
  })

  it('no solapa: el siguiente anuncio espera al fin del actual', async () => {
    const { player, sources } = setup()
    player.unlock()
    await flush()
    player.announce(item('payment', [ev('ea')], 'p1'))
    player.announce(item('pending', [ev('eb')]))
    await flush()
    const before = sources.length
    sources[before - 1].onended?.()
    await flush()
    expect(sources.length).toBe(before + 1)
    expect(played(sources).slice(-2)).toEqual([0.5, 0.3])
  })

  it('un anuncio nuevo descarta el obsoleto en cola y corta el declarado en replaces', async () => {
    const { player, sources } = setup()
    player.unlock()
    await flush()
    player.announce(item('total', [ev('ea')], 't1'))
    await flush()
    const playing = sources[sources.length - 1]
    player.announce(item('pending', [ev('eb')]))
    player.announce(item('payment', [ev('ec')]), { replaces: ['total', 'pending'] })
    await flush()
    expect(playing.stopped).toBe(true)
    expect(played(sources).slice(-1)).toEqual([0.2])
    expect(played(sources)).not.toContain(0.3)
  })

  it('cancel descarta un pendiente obsoleto', async () => {
    const { player, sources } = setup()
    player.unlock()
    await flush()
    player.announce(item('payment', [ev('ea')]))
    player.announce(item('pending', [ev('eb')]))
    player.cancel('pending')
    await flush()
    sources[sources.length - 1].onended?.()
    await flush()
    expect(played(sources)).not.toContain(0.3)
  })

  it('silenciar detiene lo que suena y vacía la cola', async () => {
    const { player, sources } = setup()
    player.unlock()
    player.announce(item('payment', [ev('ea')]))
    await flush()
    player.setMuted(true)
    expect(sources[sources.length - 1].stopped).toBe(true)
    expect(player.announce(item('total', [ev('eb')]))).toBe(false)
  })

  it('sin interacción (contexto suspendido) descarta el aviso en vez de sonar tarde', async () => {
    const { player, sources, ctx } = setup({ state: 'suspended' })
    player.unlock()
    player.announce(item('total', [ev('ea')]))
    await flush()
    expect(sources).toHaveLength(0)
    expect(ctx.resume).toHaveBeenCalled()
  })

  it('descarta anuncios vencidos', async () => {
    const { player, sources, advance } = setup()
    player.unlock()
    await flush()
    player.announce(item('payment', [ev('ea')]))
    player.announce(item('total', [ev('eb')]), { ttlMs: 100 })
    await flush()
    advance(200)
    sources[sources.length - 1].onended?.()
    await flush()
    expect(played(sources)).not.toContain(0.3)
  })

  it('si el onended no llega, la cola se libera por tiempo', async () => {
    const { player, sources } = setup()
    player.unlock()
    await flush()
    player.announce(item('payment', [ev('ea')]))
    player.announce(item('pending', [ev('eb')]))
    await flush()
    await jest.advanceTimersByTimeAsync(2000)
    expect(played(sources).slice(-1)).toEqual([0.3])
  })

  it('rutas fuera del paquete, eventos desconocidos o clips ausentes no lanzan ni reproducen', async () => {
    const broken = setup({ manifest: { a: { archivo: '../../secret.flac' } } })
    broken.player.unlock()
    expect(() => broken.player.announce(item('total', [ev('ea')]))).not.toThrow()
    await flush()
    expect(broken.sources).toHaveLength(0)

    const unknown = setup()
    unknown.player.unlock()
    await flush()
    const before = unknown.sources.length
    unknown.player.announce(item('total', [ev('no-existe')]))
    await flush()
    expect(unknown.sources).toHaveLength(before)
  })

  it('carga los clips bajo demanda y no el paquete entero', async () => {
    const { player, fetchImpl } = setup()
    player.unlock()
    await flush()
    const clipUrls = fetchImpl.mock.calls.map(([url]) => url).filter(url => url.endsWith('.flac'))
    // Solo los clips de inicio de los eventos (a, b, c), no importe-7 ni ev-7.
    expect(clipUrls.sort()).toEqual(['/voice/es-CO-marcia/avisos/a.flac', '/voice/es-CO-marcia/avisos/b.flac', '/voice/es-CO-marcia/avisos/c.flac'])
  })

  it('volumen 0 descarta el aviso', () => {
    const { player } = setup()
    player.setVolume(0)
    expect(player.announce(item('total', [ev('ea')]))).toBe(false)
  })
})
