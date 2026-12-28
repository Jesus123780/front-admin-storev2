'use client'

import {
 gql, useMutation, useQuery 
} from '@apollo/client'
import {
 Button, InputHooks, NewSelect 
} from 'pkg-components'
import React, {
  type FormEvent, useEffect, useMemo, useState
} from 'react'

import { graphQLErrorMessage } from '../../../utils/access/storeQueries'
import {
  GoogleIdTokenError, loadGoogleIdentity, requestGoogleIdToken
} from '../../../utils/session/googleIdToken'
import { navigateTo } from '../../../utils/session/navigate'
import styles from './styles.module.css'

export const TRANSFER_CANDIDATES = gql`
  query transferOwnershipCandidates($search: String) {
    employees(search: $search, status: ACTIVE, max: 50) {
      data { eId name email isOwner isSelf role { idRole name } }
    }
    # The backend caps pages at 100 (more fails the whole field).
    getRoles(max: 100) {
      data { idRole name state }
    }
  }
`

export const TRANSFER_STORE_OWNERSHIP = gql`
  mutation transferStoreOwnership($input: TransferStoreOwnershipInput!) {
    transferStoreOwnership(input: $input) {
      success
      idStore
      previousOwnerKeepsAccess
      newOwner { userId name email }
    }
  }
`

type Candidate = {
  eId: string
  name: string | null
  email: string | null
  isOwner: boolean
  isSelf: boolean
  role: { idRole: string, name: string } | null
}

type RoleOption = { idRole: string, name: string, state: number }

const NO_ACCESS = ''

export const googleGISDoesNotSupportHost = (hostname: string): boolean => {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') {return false}
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(':') || host.endsWith('.local') || !host.includes('.')
}

/**
 * Transfers the ownership of the active store to an active employee.
 *
 * What happens (also explained on screen):
 *  - the chosen employee becomes the owner (full access, can delete the store);
 *  - the current owner stays as an employee with the chosen role, or loses
 *    access to the store;
 *  - it cannot be undone by the previous owner: only the new owner can give
 *    the store back.
 * Safety: the backend requires the exact store name and the owner's password
 * (or Google) right now; only the owner sees this option.
 */
export const TransferOwnership = ({
  storeName,
  onCancel,
  onTransferred
}: {
  storeName: string
  onCancel: () => void
  onTransferred?: () => void
}) => {
  const { data, loading, refetch } = useQuery<{
    employees: { data: Candidate[] }
    getRoles: { data: RoleOption[] }
  }>(TRANSFER_CANDIDATES, { variables: { search: '' }, fetchPolicy: 'network-only', errorPolicy: 'all' })
  // El cliente usa `errorPolicy: 'all'` en mutaciones: un rechazo llegaría resuelto y se anunciaría como hecho.
  const [transfer] = useMutation(TRANSFER_STORE_OWNERSHIP, { errorPolicy: 'none' })

  const [eId, setEId] = useState('')
  const [keepRole, setKeepRole] = useState(NO_ACCESS)
  const [confirmName, setConfirmName] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [googleReady, setGoogleReady] = useState(false)
  const [googleUnsupportedOrigin, setGoogleUnsupportedOrigin] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  useEffect(() => {
    if (googleGISDoesNotSupportHost(window.location.hostname)) {
      setGoogleUnsupportedOrigin(true)
      return
    }
    loadGoogleIdentity().then(() => setGoogleReady(true)).catch(() => setGoogleReady(false))
  }, [])

  const candidates = useMemo(
    () => (data?.employees?.data ?? []).filter(item => !item.isOwner && !item.isSelf),
    [data]
  )
  const roles = useMemo(
    () => (data?.getRoles?.data ?? []).filter(role => role.state === 1 && role.name.trim().toUpperCase() !== 'SUPERADMIN'),
    [data]
  )
  const target = candidates.find(item => item.eId === eId)
  const nameMatches = confirmName.trim().toLowerCase() === storeName.trim().toLowerCase() && storeName.trim() !== ''
  const ready = Boolean(target) && nameMatches && !busy

  const submit = async (proof: { password?: string, idToken?: string }) => {
    if (!ready || !target) {return}
    setBusy(true)
    setError(null)
    try {
      const result = await transfer({
        variables: {
          input: { eId: target.eId, previousOwnerRole: keepRole || null, confirmStoreName: confirmName, ...proof }
        }
      })
      const payload = result.data?.transferStoreOwnership
      if (!payload) {throw new Error('El servidor no confirmó la transferencia. Revisa quién es el propietario antes de reintentar.')}
      setDone(payload?.previousOwnerKeepsAccess
        ? `Listo. ${target.name ?? target.email} es el nuevo propietario. Sigues en el comercio como empleado.`
        : `Listo. ${target.name ?? target.email} es el nuevo propietario. Ya no tienes acceso a este comercio.`)
      onTransferred?.()
      // Reload: permissions changed (or this store is no longer available).
      setTimeout(() => navigateTo('/dashboard'), 2500)
    } catch (cause) {
      setError(graphQLErrorMessage(cause, 'No fue posible transferir el comercio.'))
      setBusy(false)
    }
  }

  const withPassword = async (event: FormEvent) => {
    event.preventDefault()
    if (!password) {
      setError('Escribe tu contraseña para confirmar que eres tú.')
      return
    }
    await submit({ password })
  }

  const withGoogle = () => {
    if (!ready) {return}
    // Opens the popup synchronously inside this click.
    requestGoogleIdToken()
      .then(async idToken => { await submit({ idToken }) })
      .catch(cause => {
        if (!(cause instanceof GoogleIdTokenError && cause.cancelled)) {
          setError(cause instanceof Error ? cause.message : 'No fue posible confirmar con Google.')
        }
      })
  }

  if (done) {
    return <p className={styles.success} role='status'>{done}</p>
  }

  return (
    <form className={styles.form} noValidate onSubmit={event => { void withPassword(event) }}>
      <div className={styles.explain}>
        <strong>¿Qué pasa al transferir?</strong>
        <ul>
          <li>La persona que elijas pasa a ser la <strong>propietaria</strong>: tendrá acceso total, incluso para eliminar el comercio.</li>
          <li>Tú decides si te quedas como <strong>empleado</strong> (con el rol que elijas) o si <strong>sales</strong> del comercio.</li>
          <li><strong>No puedes deshacerlo tú solo</strong>: solo el nuevo propietario podrá devolverte el comercio.</li>
          <li>Solo puedes elegir a un empleado <strong>activo</strong> que no sea dueño de otro comercio.</li>
        </ul>
      </div>

      <label className={styles.field}>
        <span>Nuevo propietario</span>
        <NewSelect
          options={candidates}
          value={eId}
          selectedOption={candidates.find(item => item.eId === eId) ?? null}
          getOptionValue={item => item.eId}
          getOptionLabel={item => `${item.name || item.email}${item.email && item.name ? ` (${item.email})` : ''}${item.role ? ` · ${item.role.name}` : ''}`}
          placeholder='Buscar empleado por nombre o correo'
          ariaLabel='Nuevo propietario'
          loading={loading}
          loadingMessage='Buscando empleados…'
          emptyMessage='No se encontraron empleados activos.'
          disabled={busy}
          onSearch={search => { void refetch({ search }) }}
          onValueChange={value => setEId(String(value ?? ''))}
          debounceMs={300}
          maxResults={50}
        />
        {!loading && candidates.length === 0 && (
          <small>No hay empleados activos. Invita a la persona y espera a que acepte antes de transferir.</small>
        )}
      </label>

      <label className={styles.field}>
        <span>Después de transferir, yo…</span>
        <NewSelect
          options={[{ idRole: NO_ACCESS, name: 'Salgo del comercio (sin acceso)', state: 1 }, ...roles]}
          value={keepRole}
          selectedOption={[{ idRole: NO_ACCESS, name: 'Salgo del comercio (sin acceso)', state: 1 }, ...roles].find(role => role.idRole === keepRole) ?? null}
          getOptionValue={role => role.idRole}
          getOptionLabel={role => role.idRole === NO_ACCESS
            ? role.name
            : `Me quedo como empleado con el rol ${role.name}`}
          placeholder='Buscar rol'
          ariaLabel='Después de transferir, yo…'
          disabled={busy}
          emptyMessage='No hay roles disponibles.'
          onValueChange={value => setKeepRole(String(value ?? NO_ACCESS))}
        />
      </label>

      <InputHooks
        autoComplete='off'
        marginBottom='none'
        name='confirm-store-name'
        title={`Escribe "${storeName}" para confirmar`}
        value={confirmName}
        onChange={event => setConfirmName(event.target.value)}
      />

      <InputHooks
        autoComplete='current-password'
        marginBottom='none'
        name='owner-password'
        title='Tu contraseña (para confirmar que eres tú)'
        type='password'
        value={password}
        onChange={event => setPassword(event.target.value)}
      />

      {error && <p className={styles.error} role='alert'>{error}</p>}

      <div className={styles.actions}>
        <Button disabled={!ready || !password} loading={busy} primary type='submit' width='100%'>
          Transferir con mi contraseña
        </Button>
        <Button disabled={!ready || !googleReady || googleUnsupportedOrigin} type='button' width='100%' onClick={withGoogle}>
          Transferir confirmando con Google
        </Button>
        {googleUnsupportedOrigin && <small role='note'>Google no admite IPs LAN ni dominios .local para esta confirmación. Usa tu contraseña.</small>}
        <button className={styles.cancel} disabled={busy} type='button' onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  )
}
