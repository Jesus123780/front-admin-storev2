'use client'

import { useApolloClient } from '@apollo/client'
import {
 useAccessRealtime, useMyAccess, useRbacPermissionCatalog 
} from 'npm-pkg-hook'
import { useContext, useEffect } from 'react'

import { Context } from '../../context/Context'
import { resetAccessSnapshot, setAccessSnapshot } from '../../utils/access/accessStore'
import { revokeSession } from '../../utils/access/revokeSession'
import { MY_STORES, type MyStoreItem } from '../../utils/access/storeQueries'
import { evictScopedData, SCOPED_QUERIES } from './scopedCache'

/**
 * Keeps the module-level access snapshot (used by the Apollo access link) in
 * sync with `myAccess` and the backend operation policies. Renders nothing.
 */
export const AccessSync = ({ idStore }: { idStore: string }) => {
  const client = useApolloClient()
  const { sendNotification } = useContext(Context) as unknown as {
    sendNotification: (payload: { title: string, description: string, backgroundColor: string }) => void
  }
  const { access, loading } = useMyAccess({ skip: !idStore })

  /**
   * Access to this store was revoked in real time. With other stores (e.g. the
   * person's own store) leave this one right away and let StoreMembershipCheck
   * offer them; without alternatives (or if unsure) end the session.
   */
  const leaveRevokedStore = async (message: string): Promise<void> => {
    try {
      const { data } = await client.query<{ myStores: MyStoreItem[] }>({ query: MY_STORES, fetchPolicy: 'network-only' })
      const others = (data?.myStores ?? []).filter(store => store.idStore !== idStore)
      if (others.length === 0) {
        revokeSession(message)
        return
      }
      await client.refetchQueries({ include: ['myAccess'] })
      sendNotification({ title: 'Acceso retirado', description: message, backgroundColor: 'warning' })
    } catch {
      revokeSession(message)
    }
  }

  // Real time: suspended/removed → leave now; role changed → reload permissions.
  // Owners too: a revoked device ends any account's session on that browser.
  useAccessRealtime({
    idStore: access ? idStore : null,
    onEvent: event => {
      if (event.reason === 'DEVICE_REVOKED') {
        resetAccessSnapshot()
        revokeSession(event.message)
        return
      }
      // Membership events never concern the owner (same as before).
      if (access?.isOwner) {return}
      if (event.kind === 'REVOKED') {
        resetAccessSnapshot()
        void leaveRevokedStore(event.message)
        return
      }

      // A role change may flip the visibility scope (read_all): drop scope-filtered data so another
      // employee's tab/order is never served from cache, then refetch what is on screen.
      evictScopedData(client.cache)
      void client.refetchQueries({ include: ['myAccess', 'permissionCatalog', 'GetModules', ...SCOPED_QUERIES] })
      sendNotification({ title: 'Permisos actualizados', description: event.message, backgroundColor: 'warning' })
    }
  })
  const { operations, loading: catalogLoading } = useRbacPermissionCatalog({ skip: !idStore || !access })

  useEffect(() => {
    if (!idStore) {
      resetAccessSnapshot()
      return
    }

    // Wait for both: blocking with partial information would hide data.
    if (loading || catalogLoading || !access || operations.size === 0) {return}

    setAccessSnapshot({
      ready: true,
      idStore,
      access: { isOwner: access.isOwner, permissions: access.permissions },
      policies: operations
    })
  }, [idStore, access, operations, loading, catalogLoading])

  useEffect(() => () => { resetAccessSnapshot() }, [])

  return null
}
