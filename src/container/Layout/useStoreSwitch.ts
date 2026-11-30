'use client'

import { useQuery } from '@apollo/client'
import {
  type FormEvent, useCallback, useEffect, useMemo, useState
} from 'react'

import {
  MY_STORES, type MyStoreItem, storeCookies
} from '../../utils/access/storeQueries'
import {
  AccountLinkRequestError,
  fetchLinkedAccounts, LINKED_ACCOUNTS_CHANGED, type LinkedAccount, type SwitchProof, switchToLinkedAccount
} from '../../utils/session/accountLinks'
import { buildSessionCookies } from '../../utils/session/buildSessionCookies'
import {
  GoogleIdTokenError, loadGoogleIdentity, requestGoogleIdToken
} from '../../utils/session/googleIdToken'
import { navigateTo } from '../../utils/session/navigate'
import { useSetSession } from '../../utils/session/useSetSession'

export const LINKS_PAGE = '/account/links'

export interface SwitchOption {
  /** `store|id`, `account|userId|id` or `action|links`. */
  value: string
  label: string
  hint?: string
  kind: 'store' | 'account' | 'action'
}

export interface SwitchGroup {
  label: string
  options: SwitchOption[]
}

export interface StepUp {
  userId: string
  idStore: string
  email: string
}

export const roleHint = (isOwner: boolean): string => (isOwner ? 'Propietario' : 'Empleado')

/**
 * Estado y acciones para moverse entre los comercios de la persona:
 *  - comercios de la cuenta actual (dueño o empleado): solo cambia la cookie de tienda;
 *  - comercios de cuentas vinculadas: el backend emite una sesión de esa cuenta.
 *    Si no se verificó hace poco, pide confirmar (Google o contraseña) antes de cambiar.
 * Una sola instancia (en el Layout) alimenta el selector del header y el menú de cuenta.
 * Con `idStore` vacío no consulta nada (instancia inactiva).
 */
export const useStoreSwitch = (idStore: string) => {
  const [handleSession] = useSetSession()
  const [switching, setSwitching] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [linked, setLinked] = useState<LinkedAccount[]>([])
  const [stepUp, setStepUp] = useState<StepUp | null>(null)
  const [googleReady, setGoogleReady] = useState(false)
  const [password, setPassword] = useState('')

  const { data } = useQuery<{ myStores: MyStoreItem[] }>(MY_STORES, {
    skip: !idStore,
    fetchPolicy: 'cache-and-network',
    errorPolicy: 'all'
  })

  useEffect(() => {
    if (!idStore) {return}
    let active = true
    // Temporary (QR) sessions get 403 here: simply no linked accounts.
    const load = () => {
      fetchLinkedAccounts()
        .then(accounts => { if (active) {setLinked(accounts)} })
        .catch(() => { if (active) {setLinked([])} })
    }
    load()
    // Vincular/desvincular (p. ej. en /account/links) refresca el selector al instante.
    window.addEventListener(LINKED_ACCOUNTS_CHANGED, load)
    return () => {
      active = false
      window.removeEventListener(LINKED_ACCOUNTS_CHANGED, load)
    }
  }, [idStore])

  useEffect(() => {
    if (!stepUp) {return}
    loadGoogleIdentity().then(() => setGoogleReady(true)).catch(() => setGoogleReady(false))
  }, [stepUp])

  const stores = useMemo(() => data?.myStores ?? [], [data])
  const current = stores.find(store => store.idStore === idStore)

  const groups = useMemo<SwitchGroup[]>(() => [
    {
      label: 'Esta cuenta',
      options: stores.map(store => ({
        value: `store|${store.idStore}`, label: store.storeName, hint: roleHint(store.isOwner), kind: 'store' as const
      }))
    },
    ...linked.filter(account => account.stores.length > 0).map(account => ({
      label: account.email,
      options: account.stores.map(store => ({
        value: `account|${account.userId}|${store.idStore}`, label: store.storeName, hint: roleHint(store.isOwner), kind: 'account' as const
      }))
    })),
    {
      label: 'Cuentas',
      options: [{
        value: 'action|links',
        label: linked.length > 0 ? 'Administrar cuentas vinculadas…' : 'Vincular otra cuenta mía…',
        kind: 'action' as const
      }]
    }
  ], [linked, stores])

  const selectedValue = `store|${idStore}`

  const switchAccount = useCallback(async (userId: string, targetStore: string, proof: SwitchProof = {}) => {
    setSwitching(true)
    setError(null)
    try {
      const session = await switchToLinkedAccount(userId, targetStore, proof)
      const { cookies } = buildSessionCookies(session)
      await handleSession({ cookies })
      navigateTo('/dashboard')
    } catch (cause) {
      setSwitching(false)
      if (cause instanceof AccountLinkRequestError && cause.code === 'STEP_UP_REQUIRED') {
        const email = linked.find(account => account.userId === userId)?.email ?? ''
        setStepUp({ userId, idStore: targetStore, email })
        return
      }
      setError(cause instanceof Error ? cause.message : 'No fue posible cambiar de cuenta.')
    }
  }, [handleSession, linked])

  const onSelect = useCallback(async (value: string) => {
    const [kind, first, second] = value.split('|')
    if (switching || value === selectedValue) {return}
    setError(null)
    setStepUp(null)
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
      await switchAccount(first, second)
    }
  }, [handleSession, idStore, selectedValue, switchAccount, switching])

  const confirmWithGoogle = useCallback(() => {
    if (!stepUp || switching) {return}
    // Opens the popup synchronously inside this click.
    requestGoogleIdToken()
      .then(async idToken => { await switchAccount(stepUp.userId, stepUp.idStore, { idToken }) })
      .catch(cause => {
        if (!(cause instanceof GoogleIdTokenError && cause.cancelled)) {
          setError(cause instanceof Error ? cause.message : 'No fue posible confirmar con Google.')
        }
      })
  }, [stepUp, switchAccount, switching])

  const confirmWithPassword = useCallback(async (event: FormEvent) => {
    event.preventDefault()
    if (!stepUp || switching || !password) {return}
    await switchAccount(stepUp.userId, stepUp.idStore, { password })
    setPassword('')
  }, [password, stepUp, switchAccount, switching])

  const cancelStepUp = useCallback(() => {
    setStepUp(null)
    setPassword('')
  }, [])

  // Un usuario solo puede tener un comercio propio (newRegisterStore lo rechaza):
  // "agregar comercio" = vincular otra cuenta que tenga el suyo.
  const addStore = useCallback(() => { navigateTo(LINKS_PAGE) }, [])

  return {
    idStore,
    stores,
    current,
    groups,
    selectedValue,
    switching,
    error,
    stepUp,
    googleReady,
    password,
    setPassword,
    onSelect,
    confirmWithGoogle,
    confirmWithPassword,
    cancelStepUp,
    addStore,
    hasLinkedAccounts: linked.length > 0
  }
}

export type StoreSwitchController = ReturnType<typeof useStoreSwitch>
