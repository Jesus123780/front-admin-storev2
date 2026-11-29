'use client'

import { useQuery } from '@apollo/client'
import { useSetSession } from 'npm-pkg-hook'
import {
  type ChangeEvent, useEffect, useState
} from 'react'

import {
  MY_STORES, type MyStoreItem, storeCookies
} from '../../utils/access/storeQueries'
import {
  fetchLinkedAccounts, type LinkedAccount, switchToLinkedAccount
} from '../../utils/session/accountLinks'
import { buildSessionCookies } from '../../utils/session/buildSessionCookies'
import { navigateTo } from '../../utils/session/navigate'
import styles from './StoreSwitcher.module.css'

const LINKS_PAGE = '/account/links'

/**
 * Moves between every store the person can open:
 *  - stores of the signed-in account (owner or employee): only the active
 *    store cookie changes;
 *  - stores of linked accounts (same person, proven at link time): the
 *    backend issues a session of that account (its own permissions).
 * The backend re-validates membership and the link on every request.
 */
export const StoreSwitcher = ({ idStore }: { idStore: string }) => {
  const [handleSession] = useSetSession()
  const [switching, setSwitching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [linked, setLinked] = useState<LinkedAccount[]>([])
  const { data } = useQuery<{ myStores: MyStoreItem[] }>(MY_STORES, {
    skip: !idStore,
    fetchPolicy: 'cache-and-network',
    errorPolicy: 'all'
  })

  useEffect(() => {
    if (!idStore) {return}
    let active = true
    // Temporary (QR) sessions get 403 here: simply no linked accounts.
    fetchLinkedAccounts()
      .then(accounts => { if (active) {setLinked(accounts)} })
      .catch(() => { if (active) {setLinked([])} })
    return () => { active = false }
  }, [idStore])

  const stores = data?.myStores ?? []
  if (!idStore || !stores.some(store => store.idStore === idStore)) {return null}

  const linkedWithStores = linked.filter(account => account.stores.length > 0)

  const onChange = async (event: ChangeEvent<HTMLSelectElement>) => {
    const [kind, first, second] = event.target.value.split('|')
    if (switching) {return}
    setError(null)

    if (kind === 'action') {
      navigateTo(LINKS_PAGE)
      return
    }
    if (kind === 'store' && first && first !== idStore) {
      setSwitching(true)
      await handleSession({ cookies: storeCookies(first) })
      // Full reload: every cached query belongs to the previous store.
      navigateTo('/dashboard')
      return
    }
    if (kind === 'account' && first && second) {
      setSwitching(true)
      try {
        const session = await switchToLinkedAccount(first, second)
        const { cookies } = buildSessionCookies(session)
        await handleSession({ cookies })
        navigateTo('/dashboard')
      } catch (cause) {
        setSwitching(false)
        setError(cause instanceof Error ? cause.message : 'No fue posible cambiar de cuenta.')
      }
    }
  }

  return (
    <div className={styles.switcher}>
      <label className={styles.label} htmlFor='store-switcher'>Comercio</label>
      <select
        aria-busy={switching}
        className={styles.select}
        disabled={switching}
        id='store-switcher'
        value={`store|${idStore}`}
        onChange={event => { void onChange(event) }}
      >
        <optgroup label='Esta cuenta'>
          {stores.map(store => (
            <option key={store.idStore} value={`store|${store.idStore}`}>
              {store.storeName}{store.isOwner ? ' (propietario)' : ''}
            </option>
          ))}
        </optgroup>
        {linkedWithStores.map(account => (
          <optgroup key={account.userId} label={account.email}>
            {account.stores.map(store => (
              <option key={`${account.userId}|${store.idStore}`} value={`account|${account.userId}|${store.idStore}`}>
                {store.storeName}{store.isOwner ? ' (propietario)' : ''}
              </option>
            ))}
          </optgroup>
        ))}
        <optgroup label='Cuentas'>
          <option value='action|links'>
            {linked.length > 0 ? 'Administrar cuentas vinculadas…' : 'Vincular otra cuenta mía…'}
          </option>
        </optgroup>
      </select>
      {error && <span className={styles.error} role='alert'>{error}</span>}
    </div>
  )
}
