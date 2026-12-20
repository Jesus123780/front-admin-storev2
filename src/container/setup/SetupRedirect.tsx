'use client'

import { useQuery } from '@apollo/client'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect } from 'react'

import { useAccess } from '../../context/AccessContext'
import { STORE_SETUP_STATUS } from './queries'
import {
  decideSetupRedirect, setupRedirectFlag, type StoreSetupStatus
} from './steps'

const readFlag = (key: string): boolean => {
  try { return window.sessionStorage.getItem(key) === '1' } catch { return true }
}

/**
 * First entry of a store without the basics (schedules, a category, a product):
 * sends whoever can configure it to /setup, judged once per session (first route), until the
 * required steps are done or the merchant chooses "Configurar después".
 */
export const SetupRedirect = ({ idStore }: { idStore: string }) => {
  const pathname = usePathname() || '/'
  const router = useRouter()
  const { canAny, ready, loading } = useAccess()
  const accessReady = Boolean(idStore) && ready && !loading
  const canConfigure = accessReady && canAny(['settings'], 'update')
  const flag = setupRedirectFlag(idStore)

  const { data } = useQuery<{ storeSetupStatus: StoreSetupStatus }>(STORE_SETUP_STATUS, {
    skip: !canConfigure || readFlag(flag),
    fetchPolicy: 'cache-first'
  })
  const status = data?.storeSetupStatus

  useEffect(() => {
    const decision = decideSetupRedirect({ pathname, accessReady, canConfigure, status, alreadyEvaluated: readFlag(flag) })
    if (decision === 'wait' || readFlag(flag)) {return}
    try { window.sessionStorage.setItem(flag, '1') } catch { return }
    if (decision === 'redirect') {router.replace('/setup')}
  }, [accessReady, canConfigure, flag, pathname, router, status])

  return null
}
