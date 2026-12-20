'use client'

import {
 type RewardsAchievement,useMerchantRewardsProfile, useRewardsProgramActions 
} from 'npm-pkg-hook'
import {
  AchievementBadge,
  AchievementGallery,
  ChallengeProgressList,
  FeatureList,
  isFeatureUsable,
  LevelRoadmap,
  MerchantLevelCard,
  numberFormat,
  ProgressionPanel,
  RewardSyncStatus,
  useDateFormatter
} from 'pkg-components'
import { useState } from 'react'

import { displayInteger } from './progress'
import styles from './styles.module.css'

/** XP and counts are whole numbers, never money. */
const integer = (value: string | number | null | undefined): string => displayInteger(value ?? 0)

/** Progress text in the metric unit. Monetary metrics arrive in COP minor units. */
export function formatAchievementProgress(a: Pick<RewardsAchievement, 'progress' | 'target' | 'unit'>): string {
  if (a.unit === 'COP_minor') {
    const money = (v: string | null): string => String(numberFormat(Number(v ?? 0) / 100, { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }))
    return `${money(a.progress)} de ${money(a.target)}`
  }
  const suffix = a.unit === 'days' ? ' días' : ''
  return `${integer(a.progress)} de ${integer(a.target)}${suffix}`
}

const STATE_DETAIL: Record<string, string> = {
  EARNED: 'Medalla obtenida.',
  PENDING_VALIDATION: 'Obtenida en este equipo; la central la confirmará al sincronizar.',
  IN_PROGRESS: 'Sigue avanzando para obtenerla.',
  AVAILABLE: 'Disponible para comenzar.',
  LOCKED: 'Requiere desbloquear antes una funcionalidad.',
  REVOKED: 'Revocada tras una revisión.',
  EXPIRED: 'Expirada.',
  DRAFT: 'Próximamente.'
}

/** `profileQuery` lets the page share one profile request with other sections (e.g. XP history labels). */
export function ProgressionDashboard({ storeId, profileQuery }: { storeId: string; profileQuery?: ReturnType<typeof useMerchantRewardsProfile> }) {
  const { formatDateTime } = useDateFormatter()
  const own = useMerchantRewardsProfile(storeId, !profileQuery)
  const profile = profileQuery ?? own
  const actions = useRewardsProgramActions(storeId)
  const [selected, setSelected] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const received = profile.data?.rewardsProfile
  const data = storeId && received?.storeId === storeId ? received : null

  if (profile.loading && !data) {return <ProgressionPanel title='Tu evolución comercial'><p role='status' aria-busy='true'>Cargando tu evolución comercial…</p></ProgressionPanel>}
  if (profile.error || !data) {
    return (
      <ProgressionPanel title='Tu evolución comercial' action={<button type='button' className={styles.secondary} onClick={() => profile.refetch()}>Reintentar</button>}>
        <p role='alert'>No se pudo cargar tu evolución comercial.</p>
      </ProgressionPanel>
    )
  }

  const earned = data.achievements.filter(a => a.state === 'EARNED' || a.state === 'PENDING_VALIDATION').length
  const official = data.achievements.filter(a => a.state !== 'DRAFT').length
  const unlocked = data.features.filter(f => isFeatureUsable(f.state)).length
  const active = data.achievements.filter(a => a.state === 'IN_PROGRESS' || a.state === 'AVAILABLE')
    .sort((a, b) => Number(b.progress ?? 0) / Number(b.target || 1) - Number(a.progress ?? 0) / Number(a.target || 1)).slice(0, 4)
  const detail = data.achievements.find(a => a.code === selected) ?? null
  /** Explains exactly what to do first when a medal needs a feature that is not available yet. */
  const detailText = (a: RewardsAchievement): string => {
    if (a.state === 'DRAFT') {return a.draftReason ?? STATE_DETAIL.DRAFT}
    if (a.state === 'LOCKED') {
      const needed = data.features.find(f => f.key === a.requiresFeature) ?? data.features.find(f => f.state === 'LOCKED' || f.state === 'RESTRICTED')
      if (needed?.state === 'RESTRICTED') {return `Primero reactiva ${needed.name}: registra una venta. Luego podrás completar esta medalla.`}
      if (needed) {return `Primero desbloquea ${needed.name} con la medalla «${needed.unlockedByName}» (registra tu primera venta). Luego podrás completar esta medalla.`}
    }
    return STATE_DETAIL[a.state] ?? ''
  }
  const levels = data.levels.map(l => ({ ...l, minXp: integer(l.minXp) }))
  const byCode = (code: string) => levels.find(l => l.code === code) ?? levels[0]

  async function refresh() {
    setRefreshing(true)
    try { await actions.refresh(); await profile.refetch() } catch { /* the current snapshot stays visible */ } finally { setRefreshing(false) }
  }

  return (
    <div className={styles.progression}>
      <div className={styles.progressionHead}>
        <div>
          <h1>Tu evolución comercial</h1>
          <p className={styles.muted}>{data.programName} · versión {data.programVersion}</p>
          {data.confirmedLevel && (
            <p className={styles.muted}>
              Nivel confirmado por la central: <strong>{data.confirmedLevel.name}</strong> ({integer(data.confirmedXp)} XP)
              {data.confirmedLevel.code !== data.level.code ? ' · la diferencia se ajusta al sincronizar' : ''}
            </p>
          )}
        </div>
        <div className={styles.headActions}>
          <RewardSyncStatus status={data.sync.status} pending={data.sync.pending} />
          <button type='button' className={styles.secondary} onClick={refresh} disabled={refreshing} aria-busy={refreshing}>{refreshing ? 'Actualizando…' : 'Actualizar progreso'}</button>
        </div>
      </div>
      <MerchantLevelCard
        level={byCode(data.level.code)} next={data.next ? byCode(data.next.code) : null} xp={integer(data.xp)}
        remainingXp={data.remainingXp === null ? null : integer(data.remainingXp)} progress={data.progressBasisPoints / 10_000}
        highest={data.highest} pausedXp={data.pausedXp && data.pausedXp !== '0' ? integer(data.pausedXp) : null}
        missingRequirements={data.missingRequirements}
        stats={[
          { label: 'Medallas', value: `${earned} / ${official}`, icon: 'medal' },
          { label: 'Racha', value: `${data.streak} ${data.streak === 1 ? 'día' : 'días'}`, icon: 'flame' },
          { label: 'Beneficios', value: String(unlocked), icon: 'star' }
        ]}
      />
      <div className={styles.progressionGrid}>
        <ProgressionPanel title='Continúa avanzando' description='Retos más cercanos a completarse'>
          <ChallengeProgressList items={active} formatProgress={formatAchievementProgress} />
        </ProgressionPanel>
        <ProgressionPanel title='Funcionalidades' description='Lo que desbloqueas con tu progreso'>
          <FeatureList features={data.features} />
        </ProgressionPanel>
      </div>
      <ProgressionPanel title='Ruta de niveles'>
        <LevelRoadmap levels={levels} />
      </ProgressionPanel>
      <ProgressionPanel title='Colección de logros' description={`${earned} de ${official} medallas obtenidas`}>
        <AchievementGallery achievements={data.achievements} onSelect={setSelected} formatProgress={formatAchievementProgress} />
        {detail && (
          <div className={styles.medalDetail} role='region' aria-live='polite' aria-label={`Detalle de ${detail.name}`}>
            <AchievementBadge name={detail.name} icon={detail.icon} color={detail.color} shape={detail.shape} state={detail.state} rarity={detail.rarity} size={96} />
            <div>
              <h3>{detail.name}</h3>
              <p>{detail.description}</p>
              <p className={styles.muted}>{detailText(detail)} Recompensa: {detail.xp} XP.</p>
              {detail.target && detail.state !== 'DRAFT' && <p className={styles.muted}>Progreso: {formatAchievementProgress(detail)}</p>}
              <button type='button' className={styles.secondary} onClick={() => setSelected(null)}>Cerrar detalle</button>
            </div>
          </div>
        )}
      </ProgressionPanel>
      {data.history.length > 0 && (
        <ProgressionPanel title='Historial de niveles'>
          <ol className={styles.history}>
            {data.history.map(h => (
              <li key={h.seq}>
                <strong>{h.fromLevel ? `${byCode(h.fromLevel).name} → ` : ''}{byCode(h.toLevel).name}</strong>
                <span className={styles.muted}>{integer(h.fromXp)} → {integer(h.toXp)} XP · {formatDateTime(h.occurredAt)}</span>
              </li>
            ))}
          </ol>
        </ProgressionPanel>
      )}
    </div>
  )
}
