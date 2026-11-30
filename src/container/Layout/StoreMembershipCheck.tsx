'use client'

import { useRouter } from 'next/navigation'
import {
 useMyAccess, useMyAccessStatus, useMyStores 
} from 'npm-pkg-hook'
import { Button, Text } from 'pkg-components'
import {
 type ReactNode, useEffect, useState 
} from 'react'

import { useSetSession } from '../../utils/session/useSetSession'

/** useSetSession skips empty values, so stale store cookies are removed explicitly. */
const clearStoreCookies = (): void => {
  const host = window.location.hostname
  for (const name of ['restaurant', 'merchant']) {
    for (const domain of ['', `; domain=${host}`, `; domain=.${host}`]) {
      document.cookie = `${name}=; Max-Age=0; path=/${domain}`
    }
  }
}

import { revokeSession } from '../../utils/access/revokeSession'
import styles from './AccessGuard.module.css'

/**
 * The active store comes from a cookie. When the session user does not
 * belong to it (stale cookie from another account, revoked access):
 *  - no stores at all  → clear it and go to store onboarding (/merchant);
 *  - other stores      → let the user pick one.
 * The backend already rejects every request to a foreign store.
 */
export const StoreMembershipCheck = ({
  idStore,
  children
}: {
  idStore: string
  children: ReactNode
}) => {
  const router = useRouter()
  const [handleSession] = useSetSession()
  const { access, loading } = useMyAccess({ skip: !idStore })
  const denied = Boolean(idStore) && !loading && !access
  const { stores, loading: storesLoading } = useMyStores({ skip: !denied })
  const { status, loading: statusLoading } = useMyAccessStatus({ skip: !denied })
  const [switching, setSwitching] = useState(false)

  // Lost access to this store (suspended/removed). With other stores (e.g. their
  // own store) the person picks one; only without alternatives the session ends.
  const revoked = denied && (status === 'SUSPENDED' || status === 'REVOKED')
  const otherStores = stores.filter(store => store.idStore !== idStore)
  const mustLogout = revoked && !storesLoading && otherStores.length === 0

  useEffect(() => {
    if (!mustLogout) {return}
    revokeSession(status === 'SUSPENDED'
      ? 'Tu acceso a este comercio fue suspendido.'
      : 'Ya no tienes acceso a este comercio.')
  }, [mustLogout, status])

  const openStore = async (nextStore: string) => {
    setSwitching(true)
    await handleSession({
      cookies: [
        { name: 'restaurant', value: nextStore },
        { name: 'merchant', value: nextStore }
      ]
    })
    window.location.assign('/dashboard')
  }

  useEffect(() => {
    if (!denied || revoked || statusLoading || storesLoading || stores.length > 0 || switching) {return}

    setSwitching(true)
    clearStoreCookies()
    router.replace('/merchant')
  }, [denied, revoked, router, statusLoading, stores.length, storesLoading, switching])

  if (!denied) {return <>{children}</>}

  if (storesLoading || statusLoading || mustLogout || otherStores.length === 0) {
    return (
      <section className={styles.denied} aria-busy='true'>
        <p className={styles.muted}>Preparando tu cuenta…</p>
      </section>
    )
  }

  return (
    <section className={styles.denied} role='alert'>
      <Text as='h2' font='bold' size='xl'>
        Elige un comercio
      </Text>
      <p className={styles.muted}>
        {status === 'SUSPENDED'
          ? 'Tu acceso a este comercio fue suspendido. Puedes continuar en otro de tus comercios:'
          : revoked
            ? 'Ya no tienes acceso a este comercio. Puedes continuar en otro de tus comercios:'
            : 'No tienes acceso al comercio guardado en este navegador. Estos son los comercios de tu cuenta:'}
      </p>
      {otherStores.map(store => (
        <Button
          disabled={switching}
          key={store.idStore}
          primary
          type='button'
          width='100%'
          onClick={() => { void openStore(store.idStore) }}
        >
          {store.storeName}{store.isOwner ? ' (propietario)' : ''}
        </Button>
      ))}
    </section>
  )
}
