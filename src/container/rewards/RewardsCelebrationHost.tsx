'use client'

import Link from 'next/link'
import {
 type RewardsNotification,useRewardFeatureAccess, useRewardsProgramActions 
} from 'npm-pkg-hook'
import { RewardCelebration } from 'pkg-components'
import {
 useMemo, useRef, useState 
} from 'react'

import styles from './styles.module.css'

type Payload = { code?: string; name?: string; xp?: number; unlocked?: string[]; icon?: string; color?: string; shape?: string; rarity?: string }
const parse = (n: RewardsNotification): Payload => { try { return JSON.parse(n.payload) as Payload } catch { return {} } }

/**
 * Shows pending achievement/level celebrations once per store. Dedup is persistent: the server
 * stops listing a notification after it is acknowledged, from this or any other device.
 * Paused while a sale is being created or products are being imported, so it never covers that work.
 */
export function RewardsCelebrationHost({ storeId, paused }: { storeId: string; paused: boolean }) {
  const access = useRewardFeatureAccess(storeId, true, 30_000)
  const actions = useRewardsProgramActions(storeId)
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set())
  const acking = useRef(false)
  const received = access.data?.rewardsFeatureAccess
  const state = storeId && received?.storeId === storeId ? received : null

  const current = useMemo(() => {
    const pending = (state?.notifications ?? []).filter(n => !dismissed.has(n.id))
    // An achievement and the level it causes arrive together: celebrate them in a single dialog.
    const achievement = pending.find(n => n.kind === 'ACHIEVEMENT_EARNED')
    const level = pending.find(n => n.kind === 'LEVEL_REACHED')
    if (!achievement && !level) {return null}
    return { ids: [achievement?.id, level?.id].filter((id): id is string => Boolean(id)), achievement: achievement ? parse(achievement) : null, level: level ? parse(level) : null }
  }, [state, dismissed])

  if (!state || !current || paused) {return null}
  const names = new Map(state.features.map(f => [f.key, f.name]))
  const { achievement, level } = current
  const title = achievement ? `¡Medalla obtenida: ${achievement.name ?? 'nuevo logro'}!` : `¡Subiste a ${level?.name ?? 'un nuevo nivel'}!`
  const message = [
    achievement?.xp ? `Ganaste ${achievement.xp} XP.` : '',
    level?.name ? `Ahora eres nivel ${level.name}.` : ''
  ].filter(Boolean).join(' ')

  function close() {
    if (!current) {return}
    setDismissed(prev => new Set([...prev, ...current.ids]))
    if (acking.current) {return}
    acking.current = true
    // Acknowledge in the background; a failure only means it may be shown again later.
    void Promise.allSettled(current.ids.map(id => actions.acknowledge(id))).finally(() => { acking.current = false })
  }

  return (
    <RewardCelebration
      open
      title={title}
      message={message || 'Sigue avanzando para desbloquear más beneficios.'}
      badge={achievement?.icon ? { name: achievement.name ?? '', icon: achievement.icon, color: achievement.color ?? '#c2771c', shape: achievement.shape ?? 'circle', rarity: achievement.rarity ?? 'common' } : undefined}
      unlocked={(achievement?.unlocked ?? []).map(key => names.get(key) ?? key)}
      onClose={close}
      action={<Link href='/rewards' className={styles.celebrationLink} onClick={close}>Ver mi progreso</Link>}
    />
  )
}
