'use client'

import { useMutation, useQuery } from '@apollo/client'
import { getDateFormatter } from 'npm-pkg-hook'
import { Button, Loading } from 'pkg-components'
import React, { useState } from 'react'

import {
  ACCEPT_MY_INVITATION,
  graphQLErrorCode,
  graphQLErrorMessage,
  MY_PENDING_INVITATIONS,
  MY_STORES,
  type MyPendingInvitation,
  type MyPendingInvitationsPage,
  storeCookies
} from '../../utils/access/storeQueries'
import { navigateTo } from '../../utils/session/navigate'
import { useSetSession } from '../../utils/session/useSetSession'
import { Restaurant } from './index'
import styles from './MerchantEntry.module.css'

const formatDate = (value?: string | null): string =>
  getDateFormatter().formatDate(value)

/** Codes after which the list is stale: reload it instead of retrying. */
const STALE_CODES = new Set(['INVITATION_INVALID', 'INVITATION_EXPIRED', 'INVITATION_ALREADY_USED'])
const invitationKey = ({ idStore, eId }: MyPendingInvitation): string => `${idStore}:${eId}`

/**
 * Pending invitations in onboarding and from the active account menu.
 *
 * A person invited as an employee may sign in (e.g. with Google) before
 * opening the invitation link: without this screen they could only create a
 * store and never learn about the invitation. When the backend reports
 * invitations for the account's verified email, the person chooses:
 *  - join one of those stores (accepted with the current session), or
 *  - create their own store (the existing onboarding).
 * Both are compatible: an owner can later accept invitations and vice versa;
 * the store switcher lets them move between stores.
 */
export const MerchantEntry = ({ userToken, manage = false }: {
  userToken?: React.ComponentProps<typeof Restaurant>['userToken']
  manage?: boolean
}) => {
  const [handleSession] = useSetSession()
  const [creating, setCreating] = useState(false)
  const [acceptingKey, setAcceptingKey] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [joinedStore, setJoinedStore] = useState<string | null>(null)
  const [page, setPage] = useState(0)

  const { data, error: loadError, loading, refetch } = useQuery<{ myPendingInvitations: MyPendingInvitationsPage }>(
    MY_PENDING_INVITATIONS,
    // Errors (old backend, no session) simply fall back to store creation.
    { variables: { page, max: 20 }, fetchPolicy: 'network-only', errorPolicy: 'all', skip: creating }
  )
  const [acceptMyInvitation] = useMutation(ACCEPT_MY_INVITATION)

  const invitations = data?.myPendingInvitations.items ?? []
  const nextPage = data?.myPendingInvitations.nextPage ?? null

  const accept = async (invitation: MyPendingInvitation): Promise<void> => {
    if (acceptingKey) {return}
    setError(null)
    setJoinedStore(null)
    setAcceptingKey(invitationKey(invitation))

    try {
      const result = await acceptMyInvitation({
        variables: { idStore: invitation.idStore, eId: invitation.eId },
        ...(manage && { refetchQueries: [{ query: MY_STORES }] })
      })
      if (result.data?.acceptMyInvitation?.success !== true) {throw new Error('No fue posible aceptar la invitación.')}
      if (manage) {
        setJoinedStore(invitation.storeName)
        setAcceptingKey(null)
        setPage(0)
        await refetch({ page: 0, max: 20 })
        return
      }
      const idStore = String(result.data?.acceptMyInvitation?.idStore ?? invitation.idStore)
      await handleSession({ cookies: storeCookies(idStore) })
      navigateTo('/dashboard')
    } catch (cause) {
      setAcceptingKey(null)
      setError(graphQLErrorMessage(cause, 'No fue posible aceptar la invitación.'))
      if (STALE_CODES.has(graphQLErrorCode(cause) ?? '')) {void refetch().catch(() => undefined)}
    }
  }

  if (!manage && (creating || (!loading && page === 0 && invitations.length === 0 && nextPage === null))) {
    return <Restaurant userToken={userToken} />
  }

  if (loading) {
    return (
      <main className={`${styles.page} ${manage ? styles.managedPage : ''}`}>
        <section className={styles.card} aria-busy='true'>
          <Loading />
          <p className={styles.muted}>Preparando tu cuenta…</p>
        </section>
      </main>
    )
  }

  return (
    <main className={`${styles.page} ${manage ? styles.managedPage : ''}`}>
      <section className={styles.card}>
        <header className={styles.header}>
          <h1>{manage ? 'Invitaciones pendientes' : '¿Cómo quieres empezar?'}</h1>
          {invitations.length > 0 && <p className={styles.muted}>
            {invitations.length === 1
              ? 'Tienes una invitación pendiente para trabajar en un comercio.'
              : `Tienes ${invitations.length} invitaciones pendientes para trabajar en otros comercios.`}
          </p>}
        </header>

        {invitations.length > 0 && <ul className={styles.list} aria-label='Invitaciones pendientes'>
          {invitations.map(invitation => (
            <li className={styles.item} key={`${invitation.idStore}:${invitation.eId}`}>
              <div className={styles.itemText}>
                <strong>{invitation.storeName}</strong>
                <span className={styles.muted}>
                  {invitation.roleName ? `Rol: ${invitation.roleName}` : 'Empleado'}
                  {invitation.expiresAt ? ` · Vence ${formatDate(invitation.expiresAt)}` : ''}
                </span>
              </div>
              <Button
                disabled={Boolean(acceptingKey) && acceptingKey !== invitationKey(invitation)}
                loading={acceptingKey === invitationKey(invitation)}
                primary
                type='button'
                onClick={() => { void accept(invitation) }}
              >
                Unirme
              </Button>
            </li>
          ))}
        </ul>}

        {error && <p className={styles.error} role='alert'>{error}</p>}
        {joinedStore && <p className={styles.success} role='status'>Ya tienes acceso a {joinedStore}. Puedes abrirlo desde el selector de comercios.</p>}

        {manage && loadError && (
          <>
            <p className={styles.error} role='alert'>No pudimos cargar tus invitaciones.</p>
            <Button type='button' onClick={() => { void refetch().catch(() => undefined) }}>Reintentar</Button>
          </>
        )}
        {!loadError && invitations.length === 0 && nextPage !== null && (
          <p className={styles.hint}>Hay más invitaciones por revisar. Continúa a la siguiente página.</p>
        )}

        {!loadError && (page > 0 || nextPage !== null) && (
          <div className={styles.actions}>
            {page > 0 && <Button disabled={loading} type='button' onClick={() => setPage(value => Math.max(0, value - 1))}>Anterior</Button>}
            {nextPage !== null && <Button disabled={loading} type='button' onClick={() => setPage(nextPage)}>Cargar más invitaciones</Button>}
          </div>
        )}

        {manage && !loadError && invitations.length === 0 && nextPage === null && (
          <p className={styles.hint}>No tienes invitaciones pendientes. Si te invitaron por WhatsApp, puedes abrir el enlace del mensaje.</p>
        )}

        {!manage && (
          <>
            <div className={styles.divider}><span>o</span></div>
            <Button disabled={Boolean(acceptingKey)} type='button' width='100%' onClick={() => setCreating(true)}>
              Crear mi propio comercio
            </Button>
            <p className={styles.hint}>
              Puedes hacer ambas cosas: si creas tu comercio, la invitación seguirá disponible hasta que venza.
            </p>
          </>
        )}
      </section>
    </main>
  )
}
