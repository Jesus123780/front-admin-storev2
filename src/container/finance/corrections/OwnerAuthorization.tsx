import { Icon, InputHooks } from 'pkg-components'
import React, {
  useEffect, useId, useRef, useState
} from 'react'

import refunds from '../refunds/Refunds.module.css'
import { ActionButton } from './ActionButton'
import type { OwnerMethod } from './correctionApi'
import styles from './CorrectionCard.module.css'

/**
 * Autorización del propietario: contraseña o, si su cuenta aún no tiene, Google. El servidor nunca acepta las dos para una
 * misma cuenta: mostrar la que no sirve solo gastaría intentos. Quién puede autorizar también lo decide el servidor.
 */
export const OwnerAuthorization = ({ id, isOwner, ownerMethod, expired, emphasis, busy, waiting, step, passwordError, onEdit, onCancel, onGoogle, onPassword }: {
  id: string
  isOwner: boolean
  /** Google sirve solo mientras la cuenta no tenga contraseña; el servidor lo exige igual. */
  ownerMethod: OwnerMethod
  expired: boolean
  /** En el equipo de quien la pidió, lo recomendado es que el propietario autorice desde el suyo. */
  emphasis: boolean
  busy: boolean
  /** Google está abierto y todavía se puede dejar de esperar. */
  waiting: boolean
  step: 'google' | 'password' | null
  passwordError: string
  onEdit: () => void
  onCancel: () => void
  onGoogle: () => void
  onPassword: (login: string | null, password: string) => void
}) => {
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const google = useRef<HTMLButtonElement>(null)
  const cancelling = useRef(false)
  const submitted = useRef(false)
  const headingId = useId()
  // Solo desde la sesión del propietario: en el equipo del cajero dejaría abierta su cuenta de Google.
  const withGoogle = isOwner && ownerMethod === 'google'
  const help = [
    expired ? 'La autorización venció: hace falta otra.' : '',
    !isOwner ? 'Lo mejor es que autorice desde su equipo, en Corregir ventas → Pendientes. También puede escribir su clave aquí; no la guardes en este navegador.'
      : withGoogle ? 'Tu cuenta entra con Google. ¿Prefieres una contraseña? Créala en Configuración → Mi perfil.'
        : ownerMethod === 'password' ? 'Confirma con la contraseña con la que entras.' : 'Confirma con tu contraseña. Si aún no tienes una, créala en Configuración → Mi perfil.'
  ].filter(Boolean).join(' ')
  const incomplete = password === '' || (!isOwner && login.trim() === '')

  // El campo se deshabilita al enviar y pierde el foco: si la contraseña no sirvió, se devuelve para escribirla otra vez.
  // `busy` lo comparten todas las tarjetas: solo actúa la que envió.
  useEffect(() => {
    if (busy || !submitted.current) {return}
    submitted.current = false
    if (passwordError !== '') {form.current?.querySelector<HTMLInputElement>('input[type="password"]')?.focus()}
  }, [passwordError, busy])

  // «Cancelar la espera» desaparece al usarlo: el foco vuelve al botón de Google.
  useEffect(() => {
    if (busy || !cancelling.current) {return}
    cancelling.current = false
    google.current?.focus()
  }, [busy])

  // El campo repite `onChange` al perder el foco: el aviso solo se quita si el texto cambió de verdad.
  const edit = (value: string) => {
    if (value === password) {return}
    onEdit(); setPassword(value)
  }
  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (busy || incomplete) {return}
    const secret = password
    // La clave no se queda en pantalla ni en memoria después de enviarla.
    setPassword('')
    submitted.current = true
    onPassword(isOwner ? null : login.trim(), secret)
  }

  return <section className={styles.authorization} aria-labelledby={headingId}>
    <div>
      <h4 id={headingId} className={styles.heading}><Icon icon='IconLock' size={16} color='currentColor' />Autorización del propietario</h4>
      {help !== '' && <p className={refunds.help}>{help}</p>}
    </div>
    {withGoogle && <>
      <button ref={google} type='button' className={styles.google} aria-busy={step === 'google'} disabled={busy} onClick={onGoogle}>
        <Icon icon={step === 'google' ? 'IconLoading' : 'IconGoogleFullColor'} size={20} />{step === 'google' ? 'Esperando a Google…' : 'Autorizar con Google'}
      </button>
      {waiting && <div className={styles.waiting}>
        <p className={refunds.help} role='status'>Termina la confirmación en la ventana de Google.</p>
        <button type='button' className={refunds.textButton} onClick={() => { cancelling.current = true; onCancel() }}>Cancelar la espera</button>
      </div>}
    </>}
    {!withGoogle && <form ref={form} className={styles.form} data-login={!isOwner} onSubmit={submit} aria-label='Autorizar con contraseña'>
      {!isOwner && <InputHooks autoComplete='off' density='compact' disabled={busy} errorMessage='' inputMode='email' marginBottom='none' name={`correction-owner-login-${id}`} title='Correo del propietario' value={login} onChange={event => { setLogin(event.target.value) }} />}
      <InputHooks autoComplete='new-password' density='compact' disabled={busy} errorMessage={passwordError} marginBottom='none' name={`correction-owner-password-${id}`} revealable={false} title='Clave del propietario' type='password' value={password} onChange={event => { edit(event.target.value) }} />
      <ActionButton type='submit' intent={emphasis ? 'primary' : 'secondary'} busy={busy} disabled={incomplete} loading={step === 'password'} loadingText='Verificando…'>Autorizar corrección</ActionButton>
    </form>}
  </section>
}
