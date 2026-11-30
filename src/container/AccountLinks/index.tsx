'use client'

import {
  Button, getGlobalStyle, Icon, InputHooks, Loading, Text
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
import { useHideBreadcrumbs } from '../../context/BreadcrumbContext'
import styles from './styles.module.css'

const BRAND = getGlobalStyle('--color-primary-red')
const MUTED = getGlobalStyle('--color-text-gray-light')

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
  // Hero layout with its own centered title: the page header would repeat it.
  useHideBreadcrumbs()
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

  const initialsOf = (value: string): string => value.split('@')[0].slice(0, 2).toUpperCase()

  return (
    <main className={styles.page}>
      <div className={styles.layout}>
        {/* ---------- Panel informativo sobre el semicírculo ---------- */}
        <aside className={styles.hero} aria-label='Qué son las cuentas vinculadas'>
          <span className={styles.eyebrow}>
            <Icon color={BRAND} icon='IconLink' size={14} />
            Multicomercio
          </span>
          <Text as='h2' className={styles.heroTitle} customSize='clamp(1.75rem, 3vw, 2.5rem)' weight={700} lineHeight={1.15}>
            Todos tus comercios, una sola sesión
          </Text>
          <Text as='p' customSize='1rem' color='gray-dark' lineHeight={1.6}>
            Vincula la cuenta de tu otro comercio y cambia entre ellos desde el selector, sin cerrar sesión.
          </Text>

          {/* Ilustración: comercio actual ↔ comercio vinculado */}
          <div className={styles.illustration} aria-hidden='true'>
            <div className={styles.storeChip}>
              <span className={styles.chipAvatar}>TU</span>
              <span className={styles.chipText}>
                <span className={styles.chipName}>Tu comercio</span>
                <span className={styles.chipHint}>Esta cuenta</span>
              </span>
            </div>
            <span className={styles.linkBadge}><Icon color={BRAND} icon='IconLink' size={16} /></span>
            <div className={`${styles.storeChip} ${styles.storeChipGhost}`}>
              <span className={`${styles.chipAvatar} ${styles.chipAvatarAlt}`}>+</span>
              <span className={styles.chipText}>
                <span className={styles.chipName}>Otro comercio</span>
                <span className={styles.chipHint}>Cuenta vinculada</span>
              </span>
            </div>
          </div>

          <ul className={styles.benefits}>
            <li>
              <span className={styles.benefitIcon}><Icon color={BRAND} icon='IconTransfer' size={18} /></span>
              <span>
                <Text weight={600} customSize='0.9375rem'>Cambia en un clic</Text>
                <Text customSize='0.8125rem' color='gray-dark' lineHeight={1.5}>Desde el selector del encabezado o tu menú de cuenta.</Text>
              </span>
            </li>
            <li>
              <span className={styles.benefitIcon}><Icon color={BRAND} icon='IconUser' size={18} /></span>
              <span>
                <Text weight={600} customSize='0.9375rem'>Permisos separados</Text>
                <Text customSize='0.8125rem' color='gray-dark' lineHeight={1.5}>Cada cuenta conserva los suyos: vincular no suma permisos.</Text>
              </span>
            </li>
            <li>
              <span className={styles.benefitIcon}><Icon color={BRAND} icon='IconLock' size={18} /></span>
              <span>
                <Text weight={600} customSize='0.9375rem'>Verificación incluida</Text>
                <Text customSize='0.8125rem' color='gray-dark' lineHeight={1.5}>Para vincular inicias sesión en la otra cuenta; el vínculo vence a los 90 días.</Text>
              </span>
            </li>
          </ul>
        </aside>

        {/* ---------- Tarjeta con el formulario ---------- */}
        <section className={styles.card}>
          <header className={styles.header}>
            <span className={styles.headerIcon}><Icon color={BRAND} icon='IconLink' size={22} /></span>
            <Text as='h1' customSize='1.375rem' weight={700} align='center'>Cuentas vinculadas</Text>
            <Text as='p' customSize='0.875rem' color='gray-dark' align='center' lineHeight={1.55}>
              Si usas otra cuenta para tu propio comercio, vincúlala para cambiar entre tus comercios sin cerrar sesión.
            </Text>
          </header>

          {loading ? (
            <Loading />
          ) : accounts.length > 0 ? (
            <ul className={styles.list} aria-label='Cuentas vinculadas'>
              {accounts.map(account => (
                <li className={styles.item} key={account.userId}>
                  <span className={styles.itemAvatar} aria-hidden='true'>{initialsOf(account.email)}</span>
                  <div className={styles.itemText}>
                    <Text weight={600} customSize='0.875rem' truncate>{account.email}</Text>
                    <Text customSize='0.75rem' color='gray-dark' truncate>
                      {account.stores.length > 0
                        ? account.stores.map(store => `${store.storeName}${store.isOwner ? ' (propietario)' : ''}`).join(' · ')
                        : 'Sin comercios'}
                    </Text>
                    {account.expiresAt && (
                      <Text customSize='0.6875rem' color='gray-dark'>
                        Vinculada {formatDay(account.linkedAt)} · vence {formatDay(account.expiresAt)}
                      </Text>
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
            <div className={styles.empty}>
              <span className={styles.emptyIcon} aria-hidden='true'><Icon color={MUTED} icon='IconLink' size={18} /></span>
              <Text customSize='0.8125rem' color='gray-dark'>Aún no tienes cuentas vinculadas.</Text>
            </div>
          )}

          {notice && <p className={styles.notice} role='status'>{notice}</p>}
          {error && <p className={styles.error} role='alert'>{error}</p>}

          <button
            className={styles.googleButton}
            disabled={!googleReady || Boolean(busy)}
            aria-busy={busy === 'google'}
            type='button'
            onClick={withGoogle}
          >
            <Icon icon='IconGoogleFullColor' size={20} />
            {busy === 'google' ? 'Vinculando…' : 'Vincular con Google'}
          </button>

          <div className={styles.divider}><span>o con correo y contraseña</span></div>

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
            <Button disabled={Boolean(busy)} loading={busy === 'password'} primary type='submit' width='100%'>
              Vincular cuenta
            </Button>
          </form>

          <details className={styles.help}>
            <summary>
              <Icon color={MUTED} icon='IconLock' size={16} />
              ¿Cómo te protegemos?
            </summary>
            <ul>
              <li><strong>Para vincular</strong> debes iniciar sesión con la otra cuenta (Google o su contraseña). Saber el correo no basta.</li>
              <li><strong>Para cambiar</strong> a otra cuenta, si no la usaste en los últimos 15 minutos te pediremos confirmarla otra vez.</li>
              <li><strong>El vínculo vence</strong> a los 90 días; para seguir usándolo, vuelve a vincular la cuenta.</li>
              <li><strong>Se anula solo</strong> si cualquiera de las dos cuentas cambia su contraseña o cierra sesión en todos sus dispositivos.</li>
              <li>Cada cuenta conserva <strong>sus propios permisos</strong>: cambiar de cuenta no suma permisos.</li>
            </ul>
          </details>
        </section>
      </div>
    </main>
  )
}
