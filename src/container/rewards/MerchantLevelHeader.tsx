'use client'

import { useCashRealtime, useRewardsLevelSummary } from 'npm-pkg-hook'
import { MerchantLevelChip } from 'pkg-components'
import { useEffect, useRef } from 'react'

import { useAccess } from '@/context/AccessContext'

import { displayInteger } from './progress'

/** After a committed sale the backend evaluates Rewards in ~1.5 s (debounce) — refresh right after. */
const AFTER_SALE_MS = 2_500

/** XP and counts are whole numbers, never money. */
const integer = (value: string | number | null | undefined): string => displayInteger(value ?? 0)

/**
 * Merchant level in the app header. Read-only projection from the backend (never recomputed here).
 * Hidden without `settings.read`, while loading the first time or when the profile is unavailable,
 * so it never blocks or delays the POS.
 */
export function MerchantLevelHeader({ compact = false }: { compact?: boolean }) {
  const { storeId, can } = useAccess()
  const enabled = Boolean(storeId) && can('settings', 'read')
  const query = useRewardsLevelSummary(storeId ?? '', enabled)
  const { refetch } = query
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useCashRealtime(storeId ?? '', enabled, event => {
    if (!event.topics.includes('SALES')) {return}
    if (timer.current) {clearTimeout(timer.current)}
    timer.current = setTimeout(() => { void refetch().catch(() => undefined) }, AFTER_SALE_MS)
  }, () => undefined)
  useEffect(() => () => { if (timer.current) {clearTimeout(timer.current)} }, [])

  const profile = query.data?.rewardsProfile
  if (!enabled || !profile || profile.storeId !== storeId) {return null}
  const states = new Set(profile.features.map(f => f.state))
  const attention = states.has('RESTRICTED') ? 'RESTRICTED' : states.has('GRACE_PERIOD') ? 'GRACE_PERIOD' : profile.pausedXp !== '0' ? 'XP_PAUSED' : null
  return (
    <MerchantLevelChip
      level={profile.level}
      next={profile.next}
      xp={integer(profile.xp)}
      remainingXp={profile.next ? integer(profile.remainingXp) : null}
      progress={profile.progressBasisPoints / 10_000}
      attention={attention}
      compact={compact}
    />
  )
}
