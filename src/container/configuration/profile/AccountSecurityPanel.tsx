'use client'

import {
  Button, Icon, InputHooks
} from 'pkg-components'
import {
  type FormEvent, useEffect, useRef, useState
} from 'react'

import { AccountLinkRequestError } from '../../../utils/session/accountLinks'
import {
  type AccountSecurity, type Confirmation, confirmWithGoogle, fetchAccountSecurity, requestPasswordToken
} from '../../../utils/session/accountSecurity'
import { googleConfirmationEnabled } from '../../../utils/session/identityBroker'
import { navigateTo } from '../../../utils/session/navigate'
import styles from './AccountSecurityPanel.module.css'

/** Sin respuesta, `fetch` lanza un TypeError con un texto técnico en inglés: ese no se muestra. */
const message = (cause: unknown): string =>
  cause instanceof TypeError ? 'No pudimos conectar con el servidor. Revisa la conexión e inténtalo de nuevo.'
    : cause instanceof Error && cause.message ? cause.message : 'No pudimos completar la operación. Inténtalo de nuevo.'

/**
 * Contraseña de la propia cuenta. Quien se registró con Google no tiene contraseña: aquí la crea.
 * Pide confirmar la identidad, porque la sesión del POS sola no basta para cambiarla.
 */
export const AccountSecurityPanel = () => {
  const [account, setAccount] = useState<AccountSecurity | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<'google' | 'password' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [available, setAvailable] = useState(true)
  const waiting = useRef<AbortController | null>(null)

  // Al salir se deja de esperar a Google: no debe navegar cuando la persona ya está en otra cosa.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; waiting.current?.abort() }
  }, [])

  useEffect(() => {
    let active = true
    fetchAccountSecurity()
      .then(data => { if (active) {setAccount(data); setError(null)} })
      .catch((cause: unknown) => {
        if (!active) {return}
        // Sesión temporal por código QR: no es un fallo que se arregle reintentando.
        if (cause instanceof AccountLinkRequestError && cause.status === 403) {setAvailable(false)} else {setError(message(cause))}
      })
    return () => { active = false }
  }, [attempt])

  const google = googleConfirmationEnabled()

  const show = (next: boolean) => { setConfirming(next); setPassword(''); setError(null) }

  const complete = async (confirmation: Confirmation) => {
    // La pantalla de nueva contraseña ya aplica la política y cierra las demás sesiones.
    const token = await requestPasswordToken(confirmation)
    if (mounted.current && waiting.current?.signal.aborted !== true) {navigateTo(`/reset-password/${token}`)}
  }

  const run = async (via: 'google' | 'password', work: () => Promise<void>) => {
    setBusy(via); setError(null)
    try { await work() } catch (cause) { if (via !== 'google' || waiting.current?.signal.aborted !== true) {setError(message(cause))} } finally { setBusy(null) }
  }

  const withGoogle = () => {
    if (busy !== null) {return}
    const controller = new AbortController()
    waiting.current = controller
    void run('google', async () => {
      const proof = await confirmWithGoogle({ action: 'PASSWORD' }, undefined, controller.signal)
      await complete({ proof })
    })
  }

  const withPassword = (event: FormEvent) => {
    event.preventDefault()
    if (busy !== null || password === '') {return}
    const secret = password
    // No se queda en pantalla ni en memoria después de enviarla.
    setPassword('')
    waiting.current = null
    void run('password', async () => { await complete({ password: secret }) })
  }

  return (
    <section aria-labelledby='account-security-title' className={styles.card} id='settings-security'>
      <h2 className={styles.title} id='account-security-title'>Seguridad de tu cuenta</h2>
      {!available && <p className={styles.help}>Entraste con un acceso temporal. Para cambiar tu contraseña, entra con tu cuenta.</p>}
      {available && account === null && error === null && <p className={styles.help} role='status'>Cargando…</p>}
      {account === null && error !== null && <button className={styles.link} type='button' onClick={() => { setAttempt(value => value + 1) }}>Reintentar</button>}

      {account !== null && <>
        <div className={styles.row}>
          <div>
            <strong>Contraseña</strong>
            <p className={styles.help}>{account.hasPassword ? `Entras con ${account.email} y tu contraseña.` : 'Aún no tienes. Sirve para entrar sin Google y para autorizar operaciones del comercio.'}</p>
          </div>
          {!confirming && <button className={styles.link} disabled={busy !== null} type='button' onClick={() => { show(true) }}>{account.hasPassword ? 'Cambiar contraseña' : 'Crear contraseña'}</button>}
        </div>
        {confirming && <form aria-label='Confirmar para la contraseña' className={styles.form} noValidate onSubmit={withPassword}>
          <p className={styles.help}>
            Confirma que eres tú. Al guardar la contraseña cerraremos todas tus sesiones y tendrás que entrar de nuevo.
          </p>
          {google && <button aria-busy={busy === 'google'} className={styles.google} disabled={busy !== null} type='button' onClick={withGoogle}>
            <Icon icon='IconGoogleFullColor' size={20} />
            {busy === 'google' ? 'Esperando a Google…' : 'Confirmar con Google'}
          </button>}
          {account.hasPassword && <>
            <InputHooks autoComplete='current-password' disabled={busy !== null} marginBottom='none' name='account-current-password' title='Contraseña actual' type='password' value={password} onChange={event => { setPassword(event.target.value) }} />
            <Button disabled={busy !== null || password === ''} loading={busy === 'password'} primary type='submit' width='100%'>Confirmar con contraseña</Button>
          </>}
          {!google && !account.hasPassword && <p className={styles.error} role='alert'>La confirmación con Google no está disponible en este equipo.</p>}
          <button className={styles.link} disabled={busy === 'password'} type='button' onClick={() => { waiting.current?.abort(); show(false) }}>Cancelar</button>
        </form>}
      </>}
      {error !== null && <p className={styles.error} role='alert'>{error}</p>}
    </section>
  )
}
