'use client'

import Link from 'next/link'
import {
 type RedeemEmployeeAccessResult, useEmployeeAccessPreview, useEmployeeAccessRedemption 
} from 'npm-pkg-hook'
import { Button, InputHooks } from 'pkg-components'
import { type FormEvent, useState } from 'react'

import { buildSessionCookies } from '../../utils/session/buildSessionCookies'
import { loginWithPassword } from '../../utils/session/loginWithPassword'
import { resetPassword } from '../../utils/session/passwordReset'
import { useSetSession } from '../../utils/session/useSetSession'
import styles from '../invitation/styles.module.css'
import { PasswordFields } from '../PasswordRecovery/PasswordFields'
import { isSubmittable } from '../PasswordRecovery/passwordPolicy'
import local from './styles.module.css'

type Step = 'choose' | 'code' | 'setup'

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
  const { preview, loading } = useEmployeeAccessPreview(token)
  const { startChallenge, redeem, sendingCode, redeeming } = useEmployeeAccessRedemption()
  const [handleSession] = useSetSession()

  const [step, setStep] = useState<Step>('choose')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [claim, setClaim] = useState<string | null>(null)
  const [destination, setDestination] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<RedeemEmployeeAccessResult | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [saving, setSaving] = useState(false)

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
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem('app.session.expired')
      window.sessionStorage.removeItem('app.session.logout-handled')
    }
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
      setError(message(cause))
    }
  }

  const sendCode = async () => {
    setError(null)
    try {
      const challenge = await startChallenge(token, claim)
      setClaim(challenge.claim)
      setDestination(challenge.destination)
      setStep('code')
    } catch (cause) {
      setError(message(cause))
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
      setError(message(cause))
      setSaving(false)
    }
  }

  if (loading && !preview) {
    return (
      <main className={styles.page}>
        <section className={styles.card}><p className={styles.muted} role='status'>Validando código…</p></section>
      </main>
    )
  }

  const status = preview?.status ?? 'INVALID'
  const usable = status === 'GENERATED'

  return (
    <main className={styles.page}>
      <section className={`${styles.card} ${local.enter}`}>
        <header className={styles.header}>
          <h1>{step === 'setup' ? 'Crea tu contraseña' : 'Acceso temporal'}</h1>
          {usable && preview && step !== 'setup' && (
            <p className={styles.muted}>Confirma que eres tú para ingresar.</p>
          )}
        </header>

        {!usable && step !== 'setup' && (
          <>
            <p className={styles.error} role='alert'>{STATUS_COPY[status] ?? STATUS_COPY.INVALID}</p>
            <Link className={styles.primary_link} href='/login'>Ir a iniciar sesión</Link>
          </>
        )}

        {usable && preview && step !== 'setup' && (
          <dl className={styles.summary}>
            <dt>Comercio</dt><dd>{preview.storeName}</dd>
            <dt>Rol</dt><dd>{preview.roleName}</dd>
            <dt>Empleado</dt><dd>{preview.employeeName}</dd>
          </dl>
        )}

        {usable && preview && step === 'choose' && (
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
              </form>
            )}

            {preview.methods.emailCode && (
              <Button loading={sendingCode} primary={!preview.methods.session && !preview.methods.password} type='button' width='100%' onClick={() => { void sendCode() }}>
                Enviarme un código a {preview.maskedEmail}
              </Button>
            )}

            {!preview.methods.session && !preview.methods.password && !preview.methods.emailCode && (
              <p className={styles.muted}>
                Tu cuenta aún no tiene un método para verificar tu identidad. Inicia sesión con Google o pide al administrador que te reenvíe la invitación.
              </p>
            )}
          </div>
        )}

        {usable && step === 'code' && (
          <form className={styles.form} noValidate onSubmit={event => { event.preventDefault(); void complete('EMAIL_CODE') }}>
            <p className={styles.muted} role='status'>Enviamos un código de 6 dígitos a <strong>{destination}</strong>. Vence en 5 minutos.</p>
            <InputHooks
              autoComplete='one-time-code'
              marginBottom='none'
              name='code'
              title='Código'
              value={code}
              onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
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
              Verificamos tu correo. Crea una contraseña para ingresar sin QR la próxima vez.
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
      </section>
    </main>
  )
}
