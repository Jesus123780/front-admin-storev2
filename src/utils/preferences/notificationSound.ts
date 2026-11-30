type AudioContextCtor = typeof AudioContext

let context: AudioContext | null = null

const getContext = (): AudioContext | null => {
  if (typeof window === 'undefined') {return null}
  if (context) {return context}
  const Ctor: AudioContextCtor | undefined = window.AudioContext ??
    (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext
  if (!Ctor) {return null}
  try {
    context = new Ctor()
  } catch {
    return null
  }
  return context
}

/**
 * Two-note chime synthesized with Web Audio (no asset to download).
 * `volume` is 0–100. Browsers keep the context suspended until a user gesture;
 * in that case the chime is silently skipped.
 */
export const playChime = (volume = 70): void => {
  const ctx = getContext()
  const gainLevel = Math.max(0, Math.min(100, volume)) / 100
  if (!ctx || gainLevel === 0) {return}
  if (ctx.state === 'suspended') { void ctx.resume().catch(() => undefined) }

  const start = ctx.currentTime + 0.01
  const notes: Array<[frequency: number, offset: number]> = [[880, 0], [1318.5, 0.14]]

  for (const [frequency, offset] of notes) {
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    const at = start + offset
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.35 * gainLevel + 0.0001, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.35)
    oscillator.connect(gain).connect(ctx.destination)
    oscillator.start(at)
    oscillator.stop(at + 0.4)
  }
}
