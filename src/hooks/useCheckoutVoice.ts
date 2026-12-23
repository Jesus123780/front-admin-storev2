import { useCallback, useEffect, useMemo, useRef } from 'react'

import { paymentAnnouncement, pendingAnnouncement, rejectionAnnouncement, totalAnnouncement, type PaymentInput } from '../utils/voice/announcements'
import { VoicePlayer } from '../utils/voice/voice-player'
import { isWithinQuietHours, useStoreSettings, useUserPreferences } from './useAppSettings'

/** Clips servidos desde public/ por el servidor local de Next (también en Electron empaquetado). */
export const VOICE_BASE_URL = '/voice/es-pos/'
/** El total se anuncia cuando deja de cambiar (edición de propina, domicilio, cantidades). */
export const TOTAL_VOICE_SETTLE_MS = 700
const TOTAL_TTL_MS = 4000
const PENDING_TTL_MS = 5000
const RECENT_IDS_LIMIT = 64

let sharedPlayer: VoicePlayer | null = null
const getPlayer = (): VoicePlayer | null => {
  if (typeof window === 'undefined') {return null}
  sharedPlayer ??= new VoicePlayer({ baseUrl: VOICE_BASE_URL })
  return sharedPlayer
}

/**
 * Ejemplo para decidir si activar la voz (p. ej. en /setup). Debe llamarse desde un clic:
 * usa su propio reproductor, así no depende de que la voz esté activada.
 * @param volume 0–100, la preferencia soundVolume
 */
export function playVoiceSample (volume = 70): void {
  if (typeof window === 'undefined') {return}
  const sample = new VoicePlayer({ baseUrl: VOICE_BASE_URL })
  sample.setVolume(volume)
  const payment = paymentAnnouncement({ id: `sample-${Date.now()}`, paid: 25500, change: 4500 })
  void sample.unlock().then(() => { sample.announce(payment) })
}

export interface CheckoutVoice {
  /** Anuncia el total a pagar una vez por importe; repetirlo con el mismo importe no hace nada. */
  announceTotal: (total: number | null) => void
  /** Olvida el último total (el panel de cobro se cerró) y calla el que esté en cola. */
  resetTotal: () => void
  /** Solo tras la confirmación del servidor. Una vez por id, aunque haya reintentos o renders. */
  announcePayment: (input: PaymentInput) => void
  announcePending: (reference: string) => void
  /** El cobro dejó de estar pendiente: descarta el aviso si aún no sonó o lo corta. */
  clearPending: () => void
  /** Rechazo definitivo del cobro; una vez por referencia. */
  announceRejection: (reference: string, hasAlternative: boolean) => void
}

/**
 * Anuncios por voz de la caja. Respeta las preferencias personales de sonido (interruptor general,
 * volumen, horario silencioso y anuncios por voz). Nunca lanza: si el audio falla, la caja sigue.
 */
export function useCheckoutVoice (): CheckoutVoice {
  const { settings } = useUserPreferences()
  const { settings: storeSettings } = useStoreSettings()
  const player = useMemo(getPlayer, [])
  // Interruptor del comercio (elegido en /setup o Configuración) + preferencia personal.
  const enabled = Boolean(storeSettings.checkoutVoice && settings.soundEnabled && settings.voiceAnnouncements)
  const prefsRef = useRef({ ...settings, storeEnabled: storeSettings.checkoutVoice })
  prefsRef.current = { ...settings, storeEnabled: storeSettings.checkoutVoice }
  const recentIdsRef = useRef<string[]>([])
  const lastTotalRef = useRef<string | null>(null)

  useEffect(() => {
    if (!player || !enabled) {return}
    void player.preload()
    // El navegador exige una interacción para activar el AudioContext.
    const unlock = () => { void player.unlock() }
    window.addEventListener('pointerdown', unlock, true)
    window.addEventListener('keydown', unlock, true)
    return () => {
      window.removeEventListener('pointerdown', unlock, true)
      window.removeEventListener('keydown', unlock, true)
    }
  }, [player, enabled])

  useEffect(() => {
    if (!player) {return}
    player.setVolume(settings.soundVolume)
    player.setMuted(!enabled)
  }, [player, enabled, settings.soundVolume])

  // Al salir de la caja no queda nada sonando ni en cola.
  useEffect(() => () => { player?.setMuted(true) }, [player])

  const canSpeak = useCallback((): boolean => {
    const prefs = prefsRef.current
    if (!player || !prefs.storeEnabled || !prefs.soundEnabled || !prefs.voiceAnnouncements) {return false}
    return !(prefs.quietHoursEnabled && isWithinQuietHours(prefs.quietHoursFrom, prefs.quietHoursTo))
  }, [player])

  const firstTime = useCallback((id: string): boolean => {
    const recent = recentIdsRef.current
    if (recent.includes(id)) {return false}
    recent.push(id)
    if (recent.length > RECENT_IDS_LIMIT) {recent.shift()}
    return true
  }, [])

  const announceTotal = useCallback((total: number | null) => {
    const announcement = totalAnnouncement(total)
    if (!announcement || lastTotalRef.current === announcement.id) {return}
    lastTotalRef.current = announcement.id
    if (canSpeak()) {player?.announce(announcement, { replaces: ['total'], ttlMs: TOTAL_TTL_MS })}
  }, [player, canSpeak])

  const resetTotal = useCallback(() => {
    lastTotalRef.current = null
    player?.cancel('total')
  }, [player])

  const announcePayment = useCallback((input: PaymentInput) => {
    const announcement = paymentAnnouncement(input)
    if (!firstTime(announcement.id)) {return}
    lastTotalRef.current = null
    if (canSpeak()) {player?.announce(announcement, { replaces: ['total', 'pending'] })}
  }, [player, canSpeak, firstTime])

  const announcePending = useCallback((reference: string) => {
    const announcement = pendingAnnouncement(reference)
    if (!firstTime(announcement.id)) {return}
    if (canSpeak()) {player?.announce(announcement, { replaces: ['total'], ttlMs: PENDING_TTL_MS })}
  }, [player, canSpeak, firstTime])

  const clearPending = useCallback(() => { player?.cancel('pending') }, [player])

  const announceRejection = useCallback((reference: string, hasAlternative: boolean) => {
    const announcement = rejectionAnnouncement(reference, hasAlternative)
    if (!firstTime(announcement.id)) {return}
    if (canSpeak()) {player?.announce(announcement, { replaces: ['total', 'pending'] })}
  }, [player, canSpeak, firstTime])

  return useMemo(
    () => ({ announceTotal, resetTotal, announcePayment, announcePending, clearPending, announceRejection }),
    [announceTotal, resetTotal, announcePayment, announcePending, clearPending, announceRejection]
  )
}
