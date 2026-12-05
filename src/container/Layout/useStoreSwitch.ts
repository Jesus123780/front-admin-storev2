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
  completeBrokerAccountSwitch, fetchLinkedAccounts, LINKED_ACCOUNTS_CHANGED, type LinkedAccount, type SwitchProof, switchToLinkedAccount
} from '../../utils/session/accountLinks'
import { buildSessionCookies } from '../../utils/session/buildSessionCookies'
import { requestAccountSwitchIdentity } from '../../utils/session/identityBroker'
import { navigateTo } from '../../utils/session/navigate'
import { clearStoreCookies } from '../../utils/session/sessionCookies'
import { useSetSession } from '../../utils/session/useSetSession'

export const LINKS_PAGE = '/account/links'
const INVITATIONS_PAGE = '/account/invitations'
export const INVITATIONS_OPTION = 'action|invitations'

export interface SwitchOption {
  /** `store|id`, `account|userId[|id]` or `action|name`. */
  value: string
  label: string
  hint?: string
  isOwner?: boolean
  kind: 'store' | 'account' | 'action'
}

export interface SwitchGroup {
  label: string
  options: SwitchOption[]
}

export interface StepUp {
  userId: string
  idStore?: string
  email: string
}

export const roleHint = (isOwner: boolean, roleName?: string | null): string =>
  isOwner ? 'SUPERADMIN' : roleName?.trim() || 'Empleado'

export const roleLabel = (role: string, isOwner: boolean): string =>
  isOwner ? 'SUPERADMIN' : `Rol: ${role}`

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
  const googleReady = process.env.NEXT_PUBLIC_AUTH_BROKER_ENABLED === 'true'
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

  const stores = useMemo(() => data?.myStores ?? [], [data])
  const current = stores.find(store => store.idStore === idStore)
  const linkedOwners = useMemo(() => linked.filter(account =>
    account.stores.some(store => store.idStore === idStore && store.isOwner)
  ), [linked, idStore])
  const linkedOwnerEmail = linkedOwners[0]?.email
  const linkedOwnerIds = useMemo(() => linkedOwners.map(account => account.userId), [linkedOwners])

  const groups = useMemo<SwitchGroup[]>(() => [
    {
      label: 'Cuenta actual',
      options: stores.map(store => ({
        value: `store|${store.idStore}`, label: store.storeName, hint: roleHint(store.isOwner, store.roleName), isOwner: store.isOwner, kind: 'store' as const
      }))
    },
    ...linked.map(account => ({
      label: account.email,
      options: account.stores.length > 0
        ? account.stores.map(store => ({
            value: `account|${account.userId}|${store.idStore}`, label: store.storeName, hint: roleHint(store.isOwner, store.roleName), isOwner: store.isOwner, kind: 'account' as const
          }))
        : [{ value: `account|${account.userId}`, label: 'Abrir cuenta', hint: 'Sin comercios activos', kind: 'account' as const }]
    })),
    {
      label: 'Cuentas',
      options: [{ value: INVITATIONS_OPTION, label: 'Invitaciones pendientes', kind: 'action' as const }, {
        value: 'action|links',
        label: linked.length > 0 ? 'Administrar cuentas vinculadas…' : 'Vincular otra cuenta mía…',
        kind: 'action' as const
      }]
    }
  ], [linked, stores])

  const selectedValue = `store|${idStore}`

  const switchAccount = useCallback(async (userId: string, targetStore?: string, proof: SwitchProof = {}) => {
    setSwitching(true)
    setError(null)
    try {
      const session = await switchToLinkedAccount(userId, targetStore, proof)
      const { cookies, storeId } = buildSessionCookies(session)
      await handleSession({ cookies })
      if (!storeId) {clearStoreCookies()}
      navigateTo(storeId ? '/dashboard' : '/merchant')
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
      navigateTo(value === INVITATIONS_OPTION ? INVITATIONS_PAGE : LINKS_PAGE)
      return
    }
    if (kind === 'store' && first && first !== idStore) {
      setSwitching(true)
      await handleSession({ cookies: storeCookies(first) })
      // Full reload: every cached query belongs to the previous store.
      navigateTo('/dashboard')
      return
    }
    if (kind === 'account' && first) {
      await switchAccount(first, second)
    }
  }, [handleSession, idStore, selectedValue, switchAccount, switching])

  const confirmWithGoogle = useCallback(() => {
    if (!stepUp || switching) {return}
    setSwitching(true)
    setError(null)
    requestAccountSwitchIdentity(stepUp.userId, stepUp.idStore)
      .then(async result => {
        const session = await completeBrokerAccountSwitch(result.transactionId, result.assertion)
        const { cookies, storeId } = buildSessionCookies(session)
        await handleSession({ cookies })
        if (!storeId) {clearStoreCookies()}
        navigateTo(storeId ? '/dashboard' : '/merchant')
      })
      .catch(cause => {
        setSwitching(false)
        setError(cause instanceof Error ? cause.message : 'No fue posible confirmar con Google.')
      })
  }, [handleSession, stepUp, switching])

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
    linkedOwnerEmail,
    linkedOwnerIds,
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
