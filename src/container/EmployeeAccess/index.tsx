'use client'

import Link from 'next/link'
import {
 type RedeemEmployeeAccessResult, useEmployeeAccessPreview, useEmployeeAccessRedemption 
} from 'npm-pkg-hook'
import {
  Button, getGlobalStyle, Icon, InputHooks, InputOTPHook, Tag
} from 'pkg-components'
import {
 type FormEvent, useContext, useEffect, useRef, useState 
} from 'react'

import { AuthBackButton } from '@/components/AuthBackButton'
import { SecurityNote } from '@/components/SecurityNote'

import { Context } from '../../context/Context'
import { pairingCodeFromHash } from '../../utils/session/devicePairing'
import { buildSessionCookies } from '../../utils/session/buildSessionCookies'
import { loginWithPassword } from '../../utils/session/loginWithPassword'
import { resetPassword } from '../../utils/session/passwordReset'
import { queueSessionNotice } from '../../utils/session/sessionNotice'
import { useSetSession } from '../../utils/session/useSetSession'
import styles from '../invitation/styles.module.css'
import { AuthNextSteps } from '../PasswordRecovery/AuthNextSteps'
import { PasswordFields } from '../PasswordRecovery/PasswordFields'
import { isSubmittable } from '../PasswordRecovery/passwordPolicy'
import otp from '../PasswordRecovery/WhatsappRecovery.module.css'
import { DevicePairingStep } from './DevicePairingStep'
import local from './styles.module.css'

type Step = 'choose' | 'code' | 'setup'
type Channel = 'EMAIL' | 'WHATSAPP'

const STATUS_COPY: Record<string, string> = {
  INVALID: 'Este código QR no es válido.',
  REDEEMED: 'Este código QR ya fue utilizado. Pide uno nuevo al administrador.',
  EXPIRED: 'Este código QR venció. Pide uno nuevo al administrador.',
  REVOKED: 'Este código QR fue revocado.'
}

const message = (error: unknown): string =>
  error instanceof Error ? error.message : 'No fue posible validar el acceso.'

/**
 * Temporary access by QR. Holding the QR is not enough: the employee proves
 * their identity (own session, password or a code sent to their verified
 * email) before a store-bound, short session is opened.
 */
export const EmployeeAccess = ({ token }: { token: string }) => {
  const { sendNotification } = useContext(Context)
  const { preview, loading, refetch } = useEmployeeAccessPreview(token)
  const { startChallenge, redeem, sendingCode, redeeming } = useEmployeeAccessRedemption()
  const [handleSession] = useSetSession()

  const [step, setStep] = useState<Step>('choose')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [otpKey, setOtpKey] = useState(0)
  const [channel, setChannel] = useState<Channel>('EMAIL')
  const [claim, setClaim] = useState<string | null>(null)
  const [destination, setDestination] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<RedeemEmployeeAccessResult | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)

  // Pairing code that the administrator's QR carries in the fragment (stores that require
  // paired devices). Read once and removed from the address bar and history.
  const [pairCode, setPairCode] = useState<string | null>(null)
  useEffect(() => {
    const { hash, pathname, search } = window.location
    if (!hash) {return}
    setPairCode(pairingCodeFromHash(hash))
    window.history.replaceState(window.history.state, '', `${pathname}${search}`)
  }, [])

  const lastNotice = useRef<string | null>(null)
  const invalidStatus = !loading && step === 'choose' && !result && preview?.status !== 'GENERATED'
    ? preview?.status ?? 'INVALID' : null
  useEffect(() => {
    if (lastNotice.current === invalidStatus) {return}
    lastNotice.current = invalidStatus
    if (invalidStatus) {
      sendNotification({ title: 'Acceso temporal no disponible', description: STATUS_COPY[invalidStatus] ?? STATUS_COPY.INVALID, backgroundColor: 'warning' })
    }
  }, [invalidStatus, sendNotification])

  const reportError = (cause: unknown) => {
    const description = message(cause)
    setError(description)
    // The store may have started requiring paired devices meanwhile: the preview says so.
    refetch().catch(() => undefined)
    sendNotification({ title: 'No se pudo validar el acceso', description, backgroundColor: 'error' })
  }

  const openSession = async (data: RedeemEmployeeAccessResult) => {
    const { cookies } = buildSessionCookies({
      user: data.user,
      token: data.token,
      store: { idStore: data.idStore, storeName: data.storeName },
      temporary: true,
      expiresAt: data.expiresAt
    })
    await handleSession({ cookies })
  }

  const finish = (data: RedeemEmployeeAccessResult) => {
    if (data.idStore) {queueSessionNotice('login')}
    window.location.assign(data.idStore ? '/dashboard' : '/login')
  }

  const complete = async (method: 'SESSION' | 'PASSWORD' | 'EMAIL_CODE') => {
    setError(null)
    try {
      const data = await redeem({
        token,
        method,
        password: method === 'PASSWORD' ? password : null,
        claim: method === 'EMAIL_CODE' ? claim : null,
        code: method === 'EMAIL_CODE' ? code.trim() : null
      })
      setPassword('')
      setCode('')
      await openSession(data)
      setResult(data)
      if (data.passwordSetupToken) {
        setStep('setup')
        return
      }
      finish(data)
    } catch (cause) {
      reportError(cause)
    }
  }

  const sendCode = async (via: Channel = channel) => {
    setError(null)
    try {
      const challenge = await startChallenge(token, claim, via)
      setClaim(challenge.claim)
      setDestination(challenge.destination)
      setChannel(via)
      setCode('')
      setOtpKey(key => key + 1)
      setStep('code')
      sendNotification({ title: 'Código enviado', description: 'Revisa el código de verificación para continuar.', backgroundColor: 'success' })
    } catch (cause) {
      reportError(cause)
    }
  }

  const createPassword = async (event: FormEvent) => {
    event.preventDefault()
    if (!result?.passwordSetupToken || saving || !isSubmittable(newPassword, confirm)) {return}
    setSaving(true)
    setError(null)
    try {
      await resetPassword(result.passwordSetupToken, newPassword)
      // Creating the password closes previous sessions (security policy):
      // sign in again with it, in the same store.
      const { cookies } = await loginWithPassword({ email: result.user.email, password: newPassword, idStore: result.idStore })
      await handleSession({ cookies })
      finish(result)
    } catch (cause) {
      reportError(cause)
      setSaving(false)
    }
  }

  if (loading && !preview) {
    return (
      <main className={styles.page}>
        <section className={styles.card}>
          <AuthBackButton />
          <p className={styles.muted} role='status'>Validando código…</p>
        </section>
      </main>
    )
  }

  const status = preview?.status ?? 'INVALID'
  const usable = status === 'GENERATED'

  return (
    <main className={styles.page}>
      <section className={`${styles.card} ${local.enter}`}>
        <AuthBackButton />
        <header className={styles.header}>
          <h1>{step === 'setup' ? 'Crea tu contraseña' : 'Acceso temporal'}</h1>
          {usable && preview && step !== 'setup' && (
            <p className={styles.muted}>Confirma que eres tú para ingresar.</p>
          )}
        </header>

        {!usable && step !== 'setup' && (
          <>
            <p className={styles.error} role='alert'>{STATUS_COPY[status] ?? STATUS_COPY.INVALID}</p>
            <AuthNextSteps next={null} />
          </>
        )}

        {usable && preview && step !== 'setup' && (
          <dl className={local.summary}>
            <div className={local.summary_row}>
              <dt><Icon color={getGlobalStyle('--color-icons-gray')} icon='IconStore' size={16} />Comercio</dt>
              <dd>{preview.storeName}</dd>
            </div>
            <div className={local.summary_row}>
              <dt><Icon color={getGlobalStyle('--color-icons-gray')} icon='IconLock' size={16} />Rol</dt>
              <dd>
                <Tag backgroundColor='error-light' className={local.role_tag} color='primary' rounded='full' size='sm' textTransform='capitalize' variant='soft'>
                  {preview.roleName?.toLowerCase()}
                </Tag>
              </dd>
            </div>
            <div className={local.summary_row}>
              <dt><Icon color={getGlobalStyle('--color-icons-gray')} icon='IconUser' size={16} />Empleado</dt>
              <dd>{preview.employeeName}</dd>
            </div>
          </dl>
        )}

        {usable && preview && step === 'choose' && preview.devicePairingRequired && (
          <DevicePairingStep
            initialCode={pairCode}
            onPaired={() => {
              setError(null)
              sendNotification({ title: 'Dispositivo vinculado', description: 'Ahora confirma tu identidad para ingresar.', backgroundColor: 'success' })
              refetch().catch(() => undefined)
            }}
          />
        )}

        {usable && preview && step === 'choose' && !preview.devicePairingRequired && (
          <div className={styles.form}>
            {preview.sessionMismatch && (
              <p className={local.notice} role='note'>
                Tienes abierta otra cuenta en este dispositivo. Para continuar, verifica la identidad del empleado.
              </p>
            )}

            {preview.methods.session && (
              <Button loading={redeeming} primary type='button' width='100%' onClick={() => { void complete('SESSION') }}>
                Continuar como {preview.employeeName}
              </Button>
            )}

            {preview.methods.password && (
              <form className={styles.form} noValidate onSubmit={event => { event.preventDefault(); void complete('PASSWORD') }}>
                <InputHooks
                  autoComplete='current-password'
                  marginBottom='none'
                  name='password'
                  title='Tu contraseña'
                  type='password'
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                />
                <Button disabled={!password} loading={redeeming} primary={!preview.methods.session} type='submit' width='100%'>
                  Ingresar con contraseña
                </Button>
                <Link className={styles.link} href='/forgot-password'>¿Olvidaste tu contraseña?</Link>
              </form>
            )}

            {preview.methods.whatsappCode && (
              <Button loading={sendingCode} primary={!preview.methods.session && !preview.methods.password} type='button' width='100%' onClick={() => { void sendCode('WHATSAPP') }}>
                Enviarme un código por WhatsApp a {preview.maskedPhone}
              </Button>
            )}

            {preview.methods.emailCode && (
              <Button loading={sendingCode} primary={!preview.methods.session && !preview.methods.password && !preview.methods.whatsappCode} type='button' width='100%' onClick={() => { void sendCode('EMAIL') }}>
                Enviarme un código a {preview.maskedEmail}
              </Button>
            )}

            {!preview.methods.session && !preview.methods.password && !preview.methods.emailCode && !preview.methods.whatsappCode && (
              <p className={styles.muted}>
                Tu cuenta aún no tiene un método para verificar tu identidad. Inicia sesión con Google o pide al administrador que te reenvíe la invitación.
              </p>
            )}
          </div>
        )}

        {usable && step === 'code' && (
          <form className={styles.form} noValidate onSubmit={event => { event.preventDefault(); void complete('EMAIL_CODE') }}>
            <p className={styles.muted} role='status'>
              Enviamos un código de 6 dígitos {channel === 'WHATSAPP' ? 'por WhatsApp ' : ''}a <strong>{destination}</strong>. Vence en 5 minutos.
            </p>
            <InputOTPHook
              autoFocus
              className={otp.otp}
              inputClassName={otp.otp_input}
              isNumberInput
              key={otpKey}
              length={6}
              onChangeOTP={(value: string) => setCode(value)}
            />
            <Button disabled={code.length !== 6} loading={redeeming} primary type='submit' width='100%'>
              Verificar e ingresar
            </Button>
            <button className={styles.link} disabled={sendingCode} type='button' onClick={() => { void sendCode() }}>
              Reenviar código
            </button>
          </form>
        )}

        {step === 'setup' && result && (
          <form className={styles.form} noValidate onSubmit={event => { void createPassword(event) }}>
            <p className={styles.muted}>
              {channel === 'WHATSAPP' ? 'Verificamos tu WhatsApp.' : 'Verificamos tu correo.'} Crea una contraseña para ingresar sin QR la próxima vez.
            </p>
            <PasswordFields
              confirm={confirm}
              disabled={saving}
              password={newPassword}
              onConfirmChange={setConfirm}
              onPasswordChange={setNewPassword}
            />
            <Button disabled={!isSubmittable(newPassword, confirm)} loading={saving} primary type='submit' width='100%'>
              Guardar y continuar
            </Button>
            <button className={styles.link} disabled={saving} type='button' onClick={() => finish(result)}>
              Ahora no, continuar con acceso temporal
            </button>
          </form>
        )}

        {error && <p className={styles.error} role='alert'>{error}</p>}
        {usable && step !== 'setup' && (
          <Link className={styles.link} href='/login'>Ingresar de otra forma</Link>
        )}
        <SecurityNote
          description='Tener el QR no basta: confirmamos tu identidad antes de abrir una sesión temporal.'
          items={['Código de un solo uso', 'Identidad verificada', 'Contraseña protegida']}
        />
      </section>
    </main>
  )
}
