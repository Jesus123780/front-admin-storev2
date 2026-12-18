'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button, InputHooks } from 'pkg-components'
import {
 type FormEvent, useCallback, useContext, useEffect, useRef, useState
} from 'react'

import { AuthBackButton } from '@/components/AuthBackButton'
import { SecurityNote } from '@/components/SecurityNote'

import { Context } from '../../context/Context'
import styles from '../invitation/styles.module.css'
import local from './QrLogin.module.css'
import { accessTokenFrom } from './qrToken'

interface DetectedBarcode { rawValue: string }
interface BarcodeDetectorLike { detect (source: CanvasImageSource): Promise<DetectedBarcode[]> }
type BarcodeDetectorCtor = new (options: { formats: string[] }) => BarcodeDetectorLike

const detectorCtor = (): BarcodeDetectorCtor | null =>
  typeof window !== 'undefined' && 'BarcodeDetector' in window
    ? (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector
    : null

/**
 * "Ingresar con código QR": scans with the camera when the browser supports
 * it (BarcodeDetector) and always accepts the pasted link. The phone's own
 * camera app also works: it opens /access/<token> directly.
 */
export const QrLogin = () => {
  const router = useRouter()
  const { sendNotification } = useContext(Context)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [scanning, setScanning] = useState(false)
  const [link, setLink] = useState('')
  const [error, setError] = useState<string | null>(null)
  const reportError = useCallback((description: string) => {
    setError(description)
    sendNotification({ title: 'Acceso con QR', description, backgroundColor: 'warning' })
  }, [sendNotification])
  const supported = Boolean(detectorCtor())

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
    setScanning(false)
  }, [])

  useEffect(() => stop, [stop])

  const go = useCallback((value: string) => {
    const token = accessTokenFrom(value)
    if (!token) {
      reportError('Ese código no es un acceso temporal válido.')
      return false
    }
    stop()
    router.push(`/access/${token}`)
    return true
  }, [router, stop, reportError])

  const startCamera = async () => {
    const Detector = detectorCtor()
    if (!Detector) {return}
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      streamRef.current = stream
      setScanning(true)
      const video = videoRef.current
      if (!video) {return}
      video.srcObject = stream
      await video.play()

      const detector = new Detector({ formats: ['qr_code'] })
      const tick = async () => {
        if (!streamRef.current) {return}
        try {
          const codes = await detector.detect(video)
          for (const item of codes) {
            stop()
            go(item.rawValue)
            return
          }
        } catch {
          // Frame not ready yet.
        }
        window.setTimeout(() => { void tick() }, 300)
      }
      void tick()
    } catch {
      stop()
      reportError('No pudimos usar la cámara. Revisa los permisos o pega el enlace.')
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    go(link)
  }

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <AuthBackButton />
        <header className={styles.header}>
          <h1>Ingresar con código QR</h1>
          <p className={styles.muted}>Escanea el código que te muestra el administrador. Después confirmarás tu identidad.</p>
        </header>

        {supported && (
          <div className={local.scanner}>
            <video aria-label='Vista de la cámara' className={scanning ? local.video : local.hidden} muted playsInline ref={videoRef} />
            {scanning
              ? <Button type='button' width='100%' onClick={stop}>Detener cámara</Button>
              : <Button primary type='button' width='100%' onClick={() => { void startCamera() }}>Escanear con la cámara</Button>}
          </div>
        )}

        <form className={styles.form} noValidate onSubmit={submit}>
          <InputHooks
            autoComplete='off'
            marginBottom='none'
            name='link'
            title='O pega el enlace de acceso'
            value={link}
            onChange={event => { setLink(event.target.value); setError(null) }}
          />
          <Button disabled={!link.trim()} primary={!supported} type='submit' width='100%'>Continuar</Button>
        </form>

        {error && <p className={styles.error} role='alert'>{error}</p>}
        <Link className={styles.link} href='/login'>Volver a otras opciones de ingreso</Link>
        <SecurityNote
          description='El código QR vence en pocos minutos y solo se puede usar una vez.'
          items={['Código de un solo uso', 'Identidad verificada', 'Contraseña protegida']}
        />
      </section>
    </main>
  )
}
