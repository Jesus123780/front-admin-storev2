'use client'

import { useLazyQuery, useMutation } from '@apollo/client'
import {
  type EmployeeAccessState,
  type EmployeeMember,
  type GeneratedEmployeeAccess,
  useEmployeeAccessQr,
  useEmployeeAccessStatus
} from 'npm-pkg-hook'
import { getDateFormatter } from 'npm-pkg-hook'
import {
  AwesomeModal,
  Button,
  CopyToClipboard,
  getGlobalStyle,
  ImageQRCode
} from 'pkg-components'
import {
 useCallback, useContext, useEffect, useRef, useState 
} from 'react'

import { Context } from '../../../../context/Context'
import {
  CREATE_PAIRING_CODE,
  type CreatedPairingCode,
  DEVICE_PAIRING_REQUIRED
} from '../../../configuration/devices/queries'
import access from './AccessQrModal.module.css'
import { errorMessage } from './labels'
import styles from './styles.module.css'

interface Props {
  employee: EmployeeMember | null
  onClose: () => void
}

type ViewStatus = 'GENERATING' | 'WAITING' | 'VERIFYING' | 'REDEEMED' | 'EXPIRED' | 'REVOKED' | 'ERROR'

const STATUS_COPY: Record<ViewStatus, { label: string, hint: string }> = {
  GENERATING: { label: 'Generando…', hint: 'Preparando un código de un solo uso.' },
  WAITING: { label: 'Generado', hint: 'Pide al empleado que lo escanee con su celular o desde “Ingresar con código QR”.' },
  VERIFYING: { label: 'Verificando identidad', hint: 'El empleado está confirmando su identidad con el código enviado a su correo.' },
  REDEEMED: { label: 'Utilizado', hint: 'El empleado ingresó con una sesión temporal limitada a su rol.' },
  EXPIRED: { label: 'Expirado', hint: 'El código venció sin usarse. Genera uno nuevo.' },
  REVOKED: { label: 'Revocado', hint: 'El código y la sesión que abrió quedaron sin efecto.' },
  ERROR: { label: 'No disponible', hint: 'No fue posible generar el acceso.' }
}

const formatClock = (seconds: number): string => {
  const safe = Math.max(0, seconds)
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

const timeOf = (value: string | null): string =>
  getDateFormatter().formatTime(value)

/** Status as the admin should read it (local countdown + backend truth). */
const viewStatus = (state: EmployeeAccessState | null, secondsLeft: number): ViewStatus => {
  if (!state) {return 'GENERATING'}
  if (state.status === 'GENERATED') {
    if (state.claimed) {return 'VERIFYING'}
    return secondsLeft > 0 ? 'WAITING' : 'EXPIRED'
  }
  return state.status
}

/**
 * "Generar acceso temporal": single-use QR (120 s) for an active employee.
 * Live status by polling (survives socket drops), countdown, copy,
 * regenerate and revoke (also closes the temporary session it opened).
 */
export const AccessQrModal = ({ employee, onClose }: Props) => {
  const { sendNotification } = useContext(Context) as unknown as {
    sendNotification: (payload: { title: string, description: string, backgroundColor: string }) => void
  }
  const { generate, revoke, generating, revoking } = useEmployeeAccessQr()

  const [generated, setGenerated] = useState<GeneratedEmployeeAccess | null>(null)
  const [deadline, setDeadline] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [failure, setFailure] = useState<string | null>(null)
  const requested = useRef<string | null>(null)
  /** Id of the current generation: late responses of a replaced QR or a closed modal are ignored. */
  const requestSeq = useRef(0)

  const latest = useEmployeeAccessStatus(generated?.codeId, {
    active: Boolean(generated) && !['EXPIRED', 'REVOKED'].includes(generated?.status ?? '')
  })
  const state: EmployeeAccessState | null = latest.state && latest.state.codeId === generated?.codeId ? latest.state : generated
  const status = failure ? 'ERROR' : viewStatus(state, secondsLeft)
  const final = status === 'EXPIRED' || status === 'REVOKED'

  const [readPairingRequirement] = useLazyQuery<{ devicePairingSettings: { requirePairing: boolean } | null }>(DEVICE_PAIRING_REQUIRED, { fetchPolicy: 'network-only' })
  const [createPairingCode] = useMutation<{ createDevicePairingCode: CreatedPairingCode }>(CREATE_PAIRING_CODE)
  /** Pairing code carried by the QR when the store only admits paired devices. */
  const [pairCode, setPairCode] = useState<string | null>(null)
  /** The requirement could not be read or the code could not be created: the QR may not pair the device. */
  const [pairingFailed, setPairingFailed] = useState(false)

  /** null = the store does not require pairing; throws when it cannot be determined or the code cannot be created. */
  const pairingCodeIfRequired = useCallback(async (): Promise<string | null> => {
    const settings = await readPairingRequirement()
    // Apollo 3 resolves lazy queries with `error` instead of rejecting.
    if (settings.error) {throw settings.error}
    if (!settings.data?.devicePairingSettings?.requirePairing) {return null}
    const created = await createPairingCode()
    const code = created.data?.createDevicePairingCode.code
    if (!code) {throw new Error('Pairing code unavailable')}
    return code
  }, [readPairingRequirement, createPairingCode])

  const create = useCallback(async (eId: string) => {
    const requestId = ++requestSeq.current
    setFailure(null)
    setGenerated(null)
    setPairCode(null)
    setPairingFailed(false)
    try {
      const [qr, pairing] = await Promise.all([
        generate(eId),
        // Never blocks the access QR: the employee can still type a code from Configuración › Dispositivos.
        pairingCodeIfRequired().then(
          code => ({ code, failed: false }),
          () => ({ code: null, failed: true })
        )
      ])
      if (requestId !== requestSeq.current) {return}
      // Countdown from the server TTL (immune to device clock skew).
      setDeadline(Date.now() + qr.ttlSeconds * 1000)
      setSecondsLeft(qr.ttlSeconds)
      setGenerated(qr)
      setPairCode(pairing.code)
      setPairingFailed(pairing.failed)
    } catch (error) {
      if (requestId !== requestSeq.current) {return}
      setFailure(errorMessage(error))
    }
  }, [generate, pairingCodeIfRequired])

  // The pairing code goes in the fragment: browsers never send it to a server.
  const accessUrl = generated ? (pairCode ? `${generated.url}#pair=${pairCode}` : generated.url) : ''

  useEffect(() => {
    if (!employee) {
      requestSeq.current += 1
      requested.current = null
      setGenerated(null)
      setFailure(null)
      return
    }
    if (requested.current === employee.eId) {return}
    requested.current = employee.eId
    void create(employee.eId)
  }, [employee, create])

  useEffect(() => {
    if (!generated) {return}
    const timer = window.setInterval(() => {
      setSecondsLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)))
    }, 250)
    return () => { window.clearInterval(timer) }
  }, [generated, deadline])

  const handleRevoke = async () => {
    if (!generated) {return}
    try {
      const next = await revoke(generated.codeId)
      setGenerated(previous => previous ? { ...previous, ...next } : previous)
      sendNotification({ title: 'Acceso temporal', description: 'Acceso revocado.', backgroundColor: 'success' })
    } catch (error) {
      sendNotification({ title: 'Acceso temporal', description: errorMessage(error), backgroundColor: 'error' })
    }
  }

  const progress = generated && generated.ttlSeconds > 0 ? Math.min(1, secondsLeft / generated.ttlSeconds) : 0
  const showQr = Boolean(generated) && (status === 'WAITING' || status === 'VERIFYING')

  return (
    <AwesomeModal
      customHeight='min-content'
      footer={false}
      header
      padding='var(--spacing-xl)'
      show={Boolean(employee)}
      size={styles.modal_wide}
      title='Acceso temporal'
      zIndex={getGlobalStyle('--z-index-99999')}
      onCancel={onClose}
      onHide={onClose}
    >
      <div className={access.layout}>
        <div className={access.qr_column}>
          <div
            aria-label={showQr ? 'Código QR de acceso temporal' : STATUS_COPY[status].label}
            className={`${access.qr_box} ${showQr ? '' : access.qr_faded}`}
            role='img'
          >
            {generated && <ImageQRCode size={200} value={accessUrl} />}
            {!showQr && (
              <span className={access.qr_overlay} data-status={status}>{STATUS_COPY[status].label}</span>
            )}
          </div>

          {generated && status === 'WAITING' && (
            <div className={access.countdown} aria-live='off'>
              <div
                aria-label={`Tiempo restante ${formatClock(secondsLeft)}`}
                aria-valuemax={generated.ttlSeconds}
                aria-valuemin={0}
                aria-valuenow={secondsLeft}
                className={access.progress}
                role='progressbar'
              >
                <span className={access.progress_bar} data-low={secondsLeft <= 20} style={{ transform: `scaleX(${progress})` }} />
              </div>
              <span className={access.clock} data-low={secondsLeft <= 20}>{formatClock(secondsLeft)}</span>
            </div>
          )}
        </div>

        <div className={access.info}>
          <div className={access.status} aria-live='polite' data-status={status}>
            <span className={access.dot} aria-hidden='true' />
            <strong>{STATUS_COPY[status].label}</strong>
            {latest.offline && <span className={access.offline}>Sin conexión · reintentando</span>}
          </div>
          <p className={styles.muted}>{failure ?? STATUS_COPY[status].hint}</p>

          {generated && (
            <dl className={access.details}>
              <dt>Empleado</dt><dd>{generated.employeeName}</dd>
              <dt>Rol</dt><dd>{generated.roleName}</dd>
              <dt>Comercio</dt><dd>{generated.storeName}</dd>
              {state?.status === 'REDEEMED' && (
                <>
                  <dt>Sesión</dt>
                  <dd>{state.sessionActive ? `Activa hasta las ${timeOf(state.sessionExpiresAt)}` : 'Finalizada'}</dd>
                </>
              )}
            </dl>
          )}

          {/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/i.test(generated?.url ?? '') && (
            <p className={styles.muted}>Este enlace solo abre en el POS. Activa el acceso en el menú Red local y genera un enlace nuevo.</p>
          )}

          {generated && showQr && pairCode && (
            <p className={styles.muted}>
              El QR también vincula el dispositivo del empleado (código {pairCode}, vence en 10 minutos), porque este comercio solo admite dispositivos vinculados.
            </p>
          )}

          {generated && showQr && pairingFailed && (
            <p className={styles.muted} role='status'>
              No se pudo generar el código de vinculación. Si el dispositivo del empleado no está vinculado, ingresa un código desde Configuración › Dispositivos.
            </p>
          )}

          {generated && showQr && (
            <div className={styles.copy_box}>
              <span className={styles.muted}>Enlace de un solo uso (no lo publiques):</span>
              <CopyToClipboard copiedMessage='Enlace copiado' label='Copiar enlace' text={accessUrl} />
            </div>
          )}

          <div className={access.actions}>
            {employee && (
              <Button loading={generating} type='button' onClick={() => { void create(employee.eId) }}>
                {final || status === 'ERROR' ? 'Generar nuevo QR' : 'Regenerar QR'}
              </Button>
            )}
            {generated && !final && (
              <Button loading={revoking} type='button' onClick={() => { void handleRevoke() }}>
                {state?.status === 'REDEEMED' ? 'Cerrar sesión temporal' : 'Revocar acceso'}
              </Button>
            )}
            <Button primary type='button' onClick={onClose}>Listo</Button>
          </div>
        </div>
      </div>
    </AwesomeModal>
  )
}
