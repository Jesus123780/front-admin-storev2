'use client'

import { useMutation, useQuery } from '@apollo/client'
import { useSetSession } from 'npm-pkg-hook'
import { Button, Loading } from 'pkg-components'
import React, { useState } from 'react'

import {
  ACCEPT_MY_INVITATION,
  graphQLErrorCode,
  graphQLErrorMessage,
  MY_PENDING_INVITATIONS,
  type MyPendingInvitation,
  storeCookies
} from '../../utils/access/storeQueries'
import { navigateTo } from '../../utils/session/navigate'
import { Restaurant } from './index'
import styles from './MerchantEntry.module.css'

const formatDate = (value?: string | null): string => {
  if (!value) {return ''}
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeZone: 'America/Bogota' }).format(date)
}

/** Codes after which the list is stale: reload it instead of retrying. */
const STALE_CODES = new Set(['INVITATION_INVALID', 'INVITATION_EXPIRED', 'INVITATION_ALREADY_USED'])

/**
 * Entry point of /merchant.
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
export const MerchantEntry = ({ userToken }: { userToken?: React.ComponentProps<typeof Restaurant>['userToken'] }) => {
  const [handleSession] = useSetSession()
  const [creating, setCreating] = useState(false)
  const [acceptingId, setAcceptingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const { data, loading, refetch } = useQuery<{ myPendingInvitations: MyPendingInvitation[] }>(
    MY_PENDING_INVITATIONS,
    // Errors (old backend, no session) simply fall back to store creation.
    { fetchPolicy: 'network-only', errorPolicy: 'all', skip: creating }
  )
  const [acceptMyInvitation] = useMutation(ACCEPT_MY_INVITATION)

  const invitations = data?.myPendingInvitations ?? []

  const accept = async (invitation: MyPendingInvitation): Promise<void> => {
    if (acceptingId) {return}
    setError(null)
    setAcceptingId(invitation.eId)

    try {
      const result = await acceptMyInvitation({ variables: { idStore: invitation.idStore, eId: invitation.eId } })
      const idStore = String(result.data?.acceptMyInvitation?.idStore ?? invitation.idStore)
      await handleSession({ cookies: storeCookies(idStore) })
      navigateTo('/dashboard')
    } catch (cause) {
      setAcceptingId(null)
      setError(graphQLErrorMessage(cause, 'No fue posible aceptar la invitación.'))
      if (STALE_CODES.has(graphQLErrorCode(cause) ?? '')) {void refetch()}
    }
  }

  if (creating || (!loading && invitations.length === 0)) {
    return <Restaurant userToken={userToken} />
  }

  if (loading) {
    return (
      <main className={styles.page}>
        <section className={styles.card} aria-busy='true'>
          <Loading />
          <p className={styles.muted}>Preparando tu cuenta…</p>
        </section>
      </main>
    )
  }

  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <header className={styles.header}>
          <h1>¿Cómo quieres empezar?</h1>
          <p className={styles.muted}>
            {invitations.length === 1
              ? 'Tienes una invitación pendiente para trabajar en un comercio.'
              : `Tienes ${invitations.length} invitaciones pendientes para trabajar en otros comercios.`}
          </p>
        </header>

        <ul className={styles.list} aria-label='Invitaciones pendientes'>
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
                disabled={Boolean(acceptingId) && acceptingId !== invitation.eId}
                loading={acceptingId === invitation.eId}
                primary
                type='button'
                onClick={() => { void accept(invitation) }}
              >
                Unirme
              </Button>
            </li>
          ))}
        </ul>

        {error && <p className={styles.error} role='alert'>{error}</p>}

        <div className={styles.divider}><span>o</span></div>

        <Button
          disabled={Boolean(acceptingId)}
          type='button'
          width='100%'
          onClick={() => setCreating(true)}
        >
          Crear mi propio comercio
        </Button>
        <p className={styles.hint}>
          Puedes hacer ambas cosas: si creas tu comercio, la invitación seguirá disponible hasta que venza.
        </p>
      </section>
    </main>
  )
}
