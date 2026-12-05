'use client'

import Link from 'next/link'
import { type RewardsFeature, useRewardFeatureAccess } from 'npm-pkg-hook'
import {
 FeatureEligibilityNotice, FeatureLockedState, isFeatureUsable 
} from 'pkg-components'
import type { ReactNode } from 'react'

import { useAccess } from '@/context/AccessContext'

import styles from './styles.module.css'

/**
 * Commercial availability (rewards entitlement) of a feature. PROVISIONAL and GRACE_PERIOD are usable
 * (the latter with a notice); RESTRICTED pauses the screen without deleting anything. This is UX only:
 * the backend rejects gated operations with FEATURE_LOCKED regardless of this component.
 * While the state is unknown (loading, offline, older backend) the children render and the backend decides.
 */
export function FeatureGate({ feature, children }: { feature: string; children: ReactNode }) {
  const { storeId } = useAccess()
  const query = useRewardFeatureAccess(storeId ?? '', Boolean(storeId))
  const received = query.data?.rewardsFeatureAccess
  const state = storeId && received?.storeId === storeId ? received : null
  const item = state?.features.find(f => f.key === feature)
  if (!item) {return <>{children}</>}
  if (isFeatureUsable(item.state)) {return <><FeatureEligibilityNotice feature={item} />{children}</>}
  return (
    <FeatureLockedState
      feature={item}
      action={<Link href={item.actionHref.startsWith('/') ? item.actionHref : '/'} className={styles.primary}>{item.actionLabel || 'Ver mi progreso'}</Link>}
    />
  )
}

/** Same rule for a single action (e.g. "Invitar empleado"): returns whether it is available and why not. */
export function useFeatureAvailability(feature: string): { available: boolean; reason: string | null; grace: RewardsFeature | null } {
  const { storeId } = useAccess()
  const query = useRewardFeatureAccess(storeId ?? '', Boolean(storeId))
  const received = query.data?.rewardsFeatureAccess
  const item = storeId && received?.storeId === storeId ? received.features.find(f => f.key === feature) : undefined
  // Usable while in grace period: the caller shows FeatureEligibilityNotice so the merchant knows why and until when.
  if (!item || isFeatureUsable(item.state)) {return { available: true, reason: null, grace: item?.state === 'GRACE_PERIOD' ? item : null }}
  if (item.state === 'REVOKED') {return { available: false, reason: 'Funcionalidad suspendida. Contacta a soporte.', grace: null }}
  if (item.state === 'RESTRICTED') {return { available: false, reason: 'En pausa: se reactiva con tu próxima venta. Tu equipo y tus datos se conservan.', grace: null }}
  return { available: false, reason: `Se desbloquea con la medalla ${item.unlockedByName}.`, grace: null }
}
