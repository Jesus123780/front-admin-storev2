'use client'

import Link from 'next/link'
import {
  Button, getGlobalStyle, Icon, InputHooks, InputOTPHook, PhoneInput
} from 'pkg-components'
import {
  type FormEvent, useEffect, useRef, useState
} from 'react'

import {
  resetPassword,
  type StartRecoveryResponse,
  startWhatsappRecovery,
  verifyWhatsappRecovery
} from '../../utils/session/passwordReset'
import styles from '../invitation/styles.module.css'
import { AuthNextSteps } from './AuthNextSteps'
import { PasswordFields } from './PasswordFields'
import { isSubmittable } from './passwordPolicy'
import local from './WhatsappRecovery.module.css'

type Step = 'identify' | 'code' | 'password' | 'done'
type Tone = 'info' | 'warning' | 'error'

interface Notice {
  tone: Tone
  title: string
  body: string
  action?: { href: string, label: string }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const RESEND_SECONDS = 60

/** Quien tiene un comercio no recupera por WhatsApp. `emailLink`: la pantalla ofrece el enlace por correo. */
const ownerHint = (emailLink: boolean): string =>
  `¿Eres propietario de un comercio? Entra con Google; después puedes crear tu contraseña en Configuración → Mi perfil.${emailLink ? ' También te sirve «Prefiero recibir un enlace por correo».' : ''}`

/** Mensaje claro por cada caso que devuelve el servidor. */
export const noticeFor = (result: Exclude<StartRecoveryResponse, { status: 'CODE_SENT' }>, emailLink: boolean): Notice => {
  const store = 'storeName' in result ? result.storeName : ''
  switch (result.status) {
    case 'NOT_MATCHED':
      return {
        tone: 'error',
        title: 'No encontramos una cuenta con esos datos',
        body: 'Revisa el correo y usa el número de WhatsApp con el que te invitaron. Si aún no activas tu cuenta, usa el enlace de invitación que te llegó o pide al administrador que te lo reenvíe. ' + ownerHint(emailLink)
      }
    case 'SUSPENDED':
      return {
        tone: 'warning',
        title: `Tu acceso a ${store} está suspendido`,
        body: 'Pide al administrador que te reactive. Después podrás recuperar tu contraseña aquí.'
      }
    case 'INVITED':
      return {
        tone: 'info',
        title: `Aún no activas tu cuenta en ${store}`,
        body: 'Abre el enlace de invitación que te llegó por WhatsApp para crear tu contraseña. Si ya no lo tienes, pide al administrador que te la reenvíe.'
      }
    case 'REVOKED':
      return {
        tone: 'error',
        title: `Ya no tienes acceso a ${store}`,
        body: 'Si crees que es un error, habla con el administrador del comercio.'
      }
    case 'NO_SENDER':
      return {
        tone: 'warning',
        title: `${store} no tiene su WhatsApp conectado`,
        body: 'Sin él no podemos enviarte el código. Pide al administrador que conecte el WhatsApp del comercio o que te genere un código QR de acceso temporal.',
        action: { href: '/login/qr', label: 'Ingresar con código QR' }
      }
    case 'RATE_LIMITED':
      return {
        tone: 'warning',
        title: `El WhatsApp de ${store} alcanzó su límite de envíos`,
        body: 'Por seguridad limitamos los mensajes por hora. Inténtalo de nuevo en una hora o pide al administrador un código QR de acceso temporal.',
        action: { href: '/login/qr', label: 'Ingresar con código QR' }
      }
    case 'TOO_MANY_REQUESTS': {
      const minutes = result.retryAfterMinutes ?? 60
      return {
        tone: 'warning',
        title: 'Ya te enviamos varios códigos',
        body: `Te quedan 0 envíos por ahora. Usa el último código que te llegó o pide otro en ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}.`
      }
    }
    case 'SEND_FAILED':
      return {
        tone: 'error',
        title: 'No pudimos enviarte el mensaje',
        body: 'Verifica que ese número tenga WhatsApp activo e inténtalo de nuevo en unos minutos.'
      }
  }
}

/** Minutos hasta el vencimiento según el servidor; null si no se puede calcular. */
export const minutesUntil = (expiresAt: string | undefined, now = Date.now()): number | null => {
  const ms = expiresAt ? Date.parse(expiresAt) - now : Number.NaN
  return Number.isFinite(ms) && ms > 0 ? Math.max(1, Math.round(ms / 60000)) : null
}

const NoticeBox = ({ notice }: { notice: Notice }) => (
  <div className={local.notice} data-tone={notice.tone} role={notice.tone === 'info' ? 'status' : 'alert'}>
    <Icon
      color={getGlobalStyle(notice.tone === 'error' ? '--color-icons-error' : notice.tone === 'warning' ? '--color-icons-warning' : '--color-icons-info')}
      icon='IconInfo'
      size={16}
    />
    <div className={local.notice_body}>
      <strong>{notice.title}</strong>
      <p>{notice.body}</p>
      {notice.action && <Link className={styles.link} href={notice.action.href}>{notice.action.label}</Link>}
    </div>
  </div>
)

/**
 * Recuperación sin correo: correo + WhatsApp registrado → código de 6
 * dígitos enviado desde el WhatsApp del comercio → nueva contraseña.
 */
export const WhatsappRecovery = ({ next, emailLink }: { next: string | null, emailLink: boolean }) => {
  const [step, setStep] = useState<Step>('identify')
  const [email, setEmail] = useState('')
  const [emailInvalid, setEmailInvalid] = useState(false)
  const [phone, setPhone] = useState('')
  const [challenge, setChallenge] = useState('')
  const [destination, setDestination] = useState({ phone: '', store: '', minutes: null as number | null, sendsLeft: null as number | null, attemptsLeft: 5 })
  const [phoneValid, setPhoneValid] = useState(false)
  const [code, setCode] = useState('')
  const [otpKey, setOtpKey] = useState(0)
  const [resetToken, setResetToken] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [loading, setLoading] = useState(false)
  const [cooldown, setCooldown] = useState(0)
  const panelRef = useRef<HTMLDivElement>(null)
  const firstStep = useRef(true)

  // Al cambiar de paso se lleva el foco al nuevo contenido (lectores de pantalla),
  // salvo en el montaje inicial o si un campo del paso ya lo tomó (autoFocus del OTP).
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false
      return
    }
    const panel = panelRef.current
    if (panel && !panel.contains(document.activeElement)) {panel.focus()}
  }, [step])

  useEffect(() => {
    if (cooldown <= 0) {return}
    const timer = window.setTimeout(() => setCooldown(value => value - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  const fail = (cause: unknown, fallback: string) => {
    setNotice({ tone: 'error', title: 'Algo salió mal', body: cause instanceof Error ? cause.message : fallback })
  }

  const sendCode = async () => {
    if (loading) {return}
    if (!email.trim()) {
      setNotice({ tone: 'error', title: 'Revisa el correo', body: 'Ingresa el correo con el que activaste tu acceso.' })
      return
    }
    if (emailInvalid || !EMAIL_PATTERN.test(email.trim())) {
      setNotice(null)
      return
    }
    if (!phoneValid) {
      setNotice({ tone: 'error', title: 'Revisa el número', body: 'Ingresa tu número de WhatsApp completo, por ejemplo 300 123 4567.' })
      return
    }
    setLoading(true)
    setNotice(null)
    try {
      const result = await startWhatsappRecovery(email, phone)
      if (result.status === 'CODE_SENT') {
        setChallenge(result.challenge)
        setDestination({ phone: result.maskedPhone, store: result.storeName, minutes: minutesUntil(result.expiresAt), sendsLeft: result.sendsLeft ?? null, attemptsLeft: result.attemptsLeft ?? 5 })
        setCode('')
        setOtpKey(key => key + 1)
        setCooldown(RESEND_SECONDS)
        setStep('code')
      } else {
        setNotice(noticeFor(result, emailLink))
      }
    } catch (cause) {
      fail(cause, 'No pudimos enviar el código.')
    } finally {
      setLoading(false)
    }
  }

  const verify = async (event: FormEvent) => {
    event.preventDefault()
    if (loading || code.length !== 6) {return}
    setLoading(true)
    setNotice(null)
    try {
      const result = await verifyWhatsappRecovery(challenge, code)
      if (result.status === 'VERIFIED') {
        setResetToken(result.resetToken)
        setStep('password')
        return
      }
      setCode('')
      setOtpKey(key => key + 1)
      if (result.status === 'INVALID_CODE') {setDestination(value => ({ ...value, attemptsLeft: result.attemptsLeft }))}
      setNotice(result.status === 'INVALID_CODE'
        ? { tone: 'error', title: 'Código incorrecto', body: `Te quedan ${result.attemptsLeft} ${result.attemptsLeft === 1 ? 'intento' : 'intentos'}.` }
        : result.status === 'LOCKED'
          ? { tone: 'error', title: 'Superaste los intentos', body: 'Por seguridad anulamos ese código. Pide uno nuevo.' }
          : { tone: 'warning', title: 'El código venció o ya se usó', body: 'Pide un código nuevo para continuar.' })
    } catch (cause) {
      fail(cause, 'No pudimos verificar el código.')
    } finally {
      setLoading(false)
    }
  }

  const savePassword = async (event: FormEvent) => {
    event.preventDefault()
    if (loading) {return}
    if (!isSubmittable(password, confirm)) {
      setNotice({ tone: 'error', title: 'Revisa la contraseña', body: 'Cumple los requisitos y confírmala igual.' })
      return
    }
    setLoading(true)
    setNotice(null)
    try {
      await resetPassword(resetToken, password)
      setStep('done')
    } catch (cause) {
      fail(cause, 'No fue posible actualizar la contraseña.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className={styles.form}>
      <ol aria-label='Pasos' className={local.steps}>
        {(['identify', 'code', 'password'] as const).map((item, index) => {
          const order = ['identify', 'code', 'password', 'done'].indexOf(step)
          return (
            <li aria-current={index === order ? 'step' : undefined} data-state={index < order ? 'done' : index === order ? 'current' : 'pending'} key={item}>
              <span>{index + 1}</span>
              {item === 'identify' ? 'Tus datos' : item === 'code' ? 'Código' : 'Contraseña'}
            </li>
          )
        })}
      </ol>

      <div className={`${styles.form} ${local.panel}`} ref={panelRef} tabIndex={-1}>
      {step === 'identify' && (
        <form className={styles.form} noValidate onSubmit={event => { event.preventDefault(); void sendCode() }}>
          <InputHooks
            autoComplete='email'
            email
            marginBottom='none'
            name='email'
            title='Correo electrónico'
            type='email'
            value={email}
            onChange={(event, hasError) => {
              if (event.target.value !== email) {setNotice(null)}
              setEmail(event.target.value)
              setEmailInvalid(hasError === true)
            }}
          />
          <div className={local.phone_field}>
            <label htmlFor='recovery-phone'>Tu número de WhatsApp</label>
            <PhoneInput
              allowCountrySelection
              autoComplete='tel'
              defaultCountry='CO'
              id='recovery-phone'
              name='phone'
              outputFormat='international'
              preferredCountries={['CO', 'MX', 'PE', 'EC', 'VE', 'US']}
              showSearch
              value={phone}
              onChangeDetails={(details: { internationalNumber: string, isValid: boolean }) => {
                setPhoneValid(details.isValid)
                setPhone(details.internationalNumber)
              }}
            />
            <small>El número con el que te invitaron. Si el comercio es tuyo, entra con Google{emailLink ? ' o pide el enlace por correo' : ''}.</small>
          </div>
          {notice && <NoticeBox notice={notice} />}
          <Button loading={loading} primary type='submit' width='100%'>
            Enviarme un código por WhatsApp
          </Button>
        </form>
      )}

      {step === 'code' && (
        <form className={styles.form} noValidate onSubmit={event => { void verify(event) }}>
          <p className={styles.muted} role='status'>
            Enviamos un código de 6 dígitos a <strong>{destination.phone}</strong> desde el WhatsApp de <strong>{destination.store}</strong>. Vence en {destination.minutes ?? 5} {destination.minutes === 1 ? 'minuto' : 'minutos'}.
            {' '}Tienes {destination.attemptsLeft} {destination.attemptsLeft === 1 ? 'intento' : 'intentos'} para escribirlo
            {destination.sendsLeft !== null && <>{' '}y {destination.sendsLeft === 0 ? 'ya no puedes pedir más códigos por ahora' : `puedes pedir ${destination.sendsLeft} ${destination.sendsLeft === 1 ? 'código más' : 'códigos más'} esta hora`}</>}.
          </p>
          <InputOTPHook
            autoFocus
            className={local.otp}
            inputClassName={local.otp_input}
            isNumberInput
            key={otpKey}
            length={6}
            onChangeOTP={(value: string) => { setNotice(null); setCode(value) }}
          />
          {notice && <NoticeBox notice={notice} />}
          <Button disabled={code.length !== 6} loading={loading} primary type='submit' width='100%'>
            Verificar código
          </Button>
          <div className={local.row_links}>
            <button className={styles.link} disabled={cooldown > 0 || loading || destination.sendsLeft === 0} type='button' onClick={() => { void sendCode() }}>
              {cooldown > 0 ? `Reenviar código en ${cooldown} s` : 'Reenviar código'}
            </button>
            <button className={styles.link} type='button' onClick={() => { setNotice(null); setStep('identify') }}>
              Cambiar mis datos
            </button>
          </div>
        </form>
      )}

      {step === 'password' && (
        <form className={styles.form} noValidate onSubmit={event => { void savePassword(event) }}>
          <p className={styles.muted}>Verificamos tu WhatsApp. Crea tu nueva contraseña; al guardarla cerraremos tus sesiones abiertas.</p>
          <PasswordFields
            confirm={confirm}
            disabled={loading}
            password={password}
            onConfirmChange={setConfirm}
            onPasswordChange={setPassword}
          />
          {notice && <NoticeBox notice={notice} />}
          <Button disabled={!isSubmittable(password, confirm)} loading={loading} primary type='submit' width='100%'>
            Guardar contraseña
          </Button>
        </form>
      )}

      {step === 'done' && (
        <>
          <p className={styles.muted} role='status'>
            Contraseña actualizada. Cerramos tus sesiones abiertas por seguridad; ingresa con tu nueva contraseña.
          </p>
          <AuthNextSteps next={next} primaryLabel='Ingresar con mi nueva contraseña' />
        </>
      )}
      </div>
    </div>
  )
}
