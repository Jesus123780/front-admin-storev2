'use client'

import {
 Button, InputHooks, Loading 
} from 'pkg-components'
import {
 type FormEvent, useCallback, useEffect, useState 
} from 'react'

import {
  fetchLinkedAccounts,
  linkAccountWithGoogle,
  linkAccountWithPassword,
  type LinkedAccount,
  unlinkAccount
} from '../../utils/session/accountLinks'
import { GoogleIdTokenError, requestGoogleIdToken } from '../../utils/session/googleIdToken'
import styles from './styles.module.css'

const formatDay = (value?: string | null): string => {
  if (!value) {return ''}
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : `el ${new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeZone: 'America/Bogota' }).format(date)}`
}

const message = (cause: unknown, fallback: string): string =>
  cause instanceof Error && cause.message ? cause.message : fallback

/**
 * Links other accounts of the same person (e.g. the account that owns a
 * store and the one used as an employee) so the store switcher can move
 * between their stores. Linking always requires signing in to the other
 * account (Google or its password); a password change on either account
 * cancels the link.
 */
export const AccountLinks = ({ googleReady }: { googleReady: boolean }) => {
  const [accounts, setAccounts] = useState<LinkedAccount[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const reload = useCallback(async () => {
    try {
      setAccounts(await fetchLinkedAccounts())
    } catch (cause) {
      setError(message(cause, 'No fue posible cargar tus cuentas vinculadas.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void reload() }, [reload])

  const done = async (linked: LinkedAccount) => {
    setNotice(`Cuenta ${linked.email} vinculada. Ya puedes cambiar a sus comercios desde el selector "Comercio".`)
    setEmail('')
    setPassword('')
    await reload()
  }

  const withGoogle = () => {
    if (busy) {return}
    setError(null); setNotice(null); setBusy('google')
    // requestGoogleIdToken opens the popup synchronously inside this click.
    requestGoogleIdToken()
      .then(async idToken => { await done(await linkAccountWithGoogle(idToken)) })
      .catch(cause => {
        if (!(cause instanceof GoogleIdTokenError && cause.cancelled)) {
          setError(message(cause, 'No fue posible vincular la cuenta.'))
        }
      })
      .finally(() => setBusy(null))
  }

  const withPassword = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) {return}
    if (!email.trim() || !password) {
      setError('Ingresa el correo y la contraseña de la otra cuenta.')
      return
    }
    setError(null); setNotice(null); setBusy('password')
    try {
      await done(await linkAccountWithPassword(email.trim(), password))
    } catch (cause) {
      setError(message(cause, 'No fue posible vincular la cuenta.'))
    } finally {
      setBusy(null)
    }
  }

  const remove = async (account: LinkedAccount) => {
    if (busy) {return}
    setError(null); setNotice(null); setBusy(account.userId)
    try {
      await unlinkAccount(account.userId)
      setNotice(`Se desvinculó ${account.email}.`)
      await reload()
    } catch (cause) {
      setError(message(cause, 'No fue posible desvincular la cuenta.'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <header className={styles.header}>
          <h1>Cuentas vinculadas</h1>
          <p className={styles.muted}>
            Si usas otra cuenta para tu propio comercio, vincúlala para cambiar entre tus comercios sin cerrar sesión.
            Cada cuenta conserva sus propios permisos.
          </p>
        </header>

        {loading ? (
          <Loading />
        ) : accounts.length > 0 ? (
          <ul className={styles.list} aria-label='Cuentas vinculadas'>
            {accounts.map(account => (
              <li className={styles.item} key={account.userId}>
                <div className={styles.itemText}>
                  <strong>{account.email}</strong>
                  <span className={styles.muted}>
                    {account.stores.length > 0
                      ? account.stores.map(store => `${store.storeName}${store.isOwner ? ' (propietario)' : ''}`).join(' · ')
                      : 'Sin comercios'}
                  </span>
                  {account.expiresAt && (
                    <span className={styles.muted}>
                      Vinculada {formatDay(account.linkedAt)} · vence {formatDay(account.expiresAt)}
                    </span>
                  )}
                </div>
                <Button
                  disabled={Boolean(busy)}
                  loading={busy === account.userId}
                  type='button'
                  onClick={() => { void remove(account) }}
                >
                  Desvincular
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>Aún no tienes cuentas vinculadas.</p>
        )}

        {notice && <p className={styles.notice} role='status'>{notice}</p>}
        {error && <p className={styles.error} role='alert'>{error}</p>}

        <div className={styles.divider}><span>Vincular otra cuenta</span></div>

        <Button
          disabled={!googleReady || Boolean(busy)}
          loading={busy === 'google'}
          primary
          type='button'
          width='100%'
          onClick={withGoogle}
        >
          Vincular con Google
        </Button>

        <form className={styles.form} noValidate onSubmit={event => { void withPassword(event) }}>
          <InputHooks
            autoComplete='off'
            marginBottom='none'
            name='link-email'
            title='Correo de la otra cuenta'
            value={email}
            onChange={event => setEmail(event.target.value)}
          />
          <InputHooks
            autoComplete='off'
            marginBottom='none'
            name='link-password'
            title='Contraseña de la otra cuenta'
            type='password'
            value={password}
            onChange={event => setPassword(event.target.value)}
          />
          <Button disabled={Boolean(busy)} loading={busy === 'password'} type='submit' width='100%'>
            Vincular con correo y contraseña
          </Button>
        </form>

        <details className={styles.help}>
          <summary>¿Cómo te protegemos?</summary>
          <ul>
            <li><strong>Para vincular</strong> debes iniciar sesión con la otra cuenta (Google o su contraseña). Saber el correo no basta.</li>
            <li><strong>Para cambiar</strong> a otra cuenta, si no la usaste en los últimos 15 minutos te pediremos confirmarla otra vez.</li>
            <li><strong>El vínculo vence</strong> a los 90 días; para seguir usándolo, vuelve a vincular la cuenta.</li>
            <li><strong>Se anula solo</strong> si cualquiera de las dos cuentas cambia su contraseña o cierra sesión en todos sus dispositivos.</li>
            <li>Cada cuenta conserva <strong>sus propios permisos</strong>: cambiar de cuenta no suma permisos.</li>
          </ul>
        </details>
      </section>
    </main>
  )
}
