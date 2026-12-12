'use client'

import { useApolloClient } from '@apollo/client'
import { REWARDS_LEVEL_SUMMARY, type RewardsLevelSummary } from 'npm-pkg-hook'
import { MerchantLevelChip } from 'pkg-components'
import { useEffect, useState } from 'react'

import { useAccess } from '@/context/AccessContext'

import { displayInteger } from './progress'

const BACKGROUND_LOAD_MS = 2_000

/** XP and counts are whole numbers, never money. */
const integer = (value: string | number | null | undefined): string => displayInteger(value ?? 0)

/**
 * Merchant level in the app header. Read-only projection from the backend (never recomputed here).
 * Hidden without `settings.read`, while loading the first time or when the profile is unavailable,
 * so it never blocks or delays the POS.
 */
export function MerchantLevelHeader({ compact = false, paused = false }: { compact?: boolean, paused?: boolean }) {
  const { storeId, can } = useAccess()
  if (!storeId || !can('settings', 'read')) {return null}
  return <MerchantLevelSnapshot key={storeId} storeId={storeId} compact={compact} paused={paused} />
}

function MerchantLevelSnapshot({ storeId, compact, paused }: { storeId: string, compact: boolean, paused: boolean }) {
  const client = useApolloClient()
  const [profile, setProfile] = useState<RewardsLevelSummary | null>()

  useEffect(() => {
    if (paused || profile !== undefined) {return undefined}

    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      // A one-off read stays out of the POS's active-query refreshes.
      void client.query<{ rewardsProfile: RewardsLevelSummary }>({
        query: REWARDS_LEVEL_SUMMARY,
        fetchPolicy: 'no-cache',
        errorPolicy: 'none',
        context: {
          rewardsScope: storeId,
          queryDeduplication: false,
          fetchOptions: { signal: controller.signal }
        }
      }).then(({ data }) => {
        if (!controller.signal.aborted) {
          setProfile(data?.rewardsProfile?.storeId === storeId ? data.rewardsProfile : null)
        }
      }).catch(() => {
        if (!controller.signal.aborted) {setProfile(null)}
      })
    }, BACKGROUND_LOAD_MS)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [client, paused, profile, storeId])

  if (!profile) {return null}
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
