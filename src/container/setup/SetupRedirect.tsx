'use client'

import { useQuery } from '@apollo/client'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect } from 'react'

import { useAccess } from '../../context/AccessContext'
import { LICENSE_STATUS, STORE_SETUP_STATUS } from './queries'
import {
  decideSetupRedirect, PLANS_PATH, setupRedirectFlag, type StoreSetupStatus
} from './steps'
import { type LicenseStatus, needsPlanChoice } from './subscription/subscription'

const readFlag = (key: string): boolean => {
  try { return window.sessionStorage.getItem(key) === '1' } catch { return true }
}

/**
 * First entry of a store without the basics (schedules, a category, a product):
 * sends whoever can configure it to /setup, judged once per session (first route), until the
 * required steps are done or the merchant chooses "Configurar después". An owner without a
 * license goes to /planes first.
 */
export const SetupRedirect = ({ idStore }: { idStore: string }) => {
  const pathname = usePathname() || '/'
  const router = useRouter()
  const { canAny, ready, loading, isOwner } = useAccess()
  const accessReady = Boolean(idStore) && ready && !loading
  const canConfigure = accessReady && canAny(['settings'], 'update')
  const flag = setupRedirectFlag(idStore)

  const { data } = useQuery<{ storeSetupStatus: StoreSetupStatus }>(STORE_SETUP_STATUS, {
    skip: !canConfigure || readFlag(flag),
    fetchPolicy: 'cache-first'
  })
  const status = data?.storeSetupStatus

  const { data: licenseData, error: licenseError } = useQuery<{ licenseStatus: LicenseStatus }>(LICENSE_STATUS, {
    skip: !canConfigure || !isOwner || readFlag(flag),
    fetchPolicy: 'cache-first'
  })
  const license = licenseData?.licenseStatus
  // A license that cannot be read never holds back the setup redirect.
  const planChoice = !isOwner || licenseError ? 'no' : !license ? 'unknown' : needsPlanChoice(license) ? 'yes' : 'no'

  useEffect(() => {
    const decision = decideSetupRedirect({ pathname, accessReady, canConfigure, status, alreadyEvaluated: readFlag(flag), planChoice })
    if (decision === 'wait' || readFlag(flag)) {return}
    try { window.sessionStorage.setItem(flag, '1') } catch { return }
    if (decision === 'redirect') {router.replace('/setup')}
    if (decision === 'plans') {router.replace(PLANS_PATH)}
  }, [accessReady, canConfigure, flag, pathname, planChoice, router, status])

  return null
}
