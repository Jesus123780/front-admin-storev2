'use client'

import {
type RewardsChallengeSummary, type RewardsSimulation,
  useMerchantRewardsProfile, useRewardsActions, useRewardsLevel, useRewardsOperatorActions, useRewardsOverview, useRewardsProgress, useRewardsVersions,
  useRewardsWallet, useRewardsWalletAccess
} from 'npm-pkg-hook'
import {
  Icon, RewardChallengeCard, RewardsActivity, RewardsCatalogCard, RewardsPanel, RewardsSummary, StatusTag
} from 'pkg-components'
import { useRef, useState } from 'react'

import { useAccess } from '@/context/AccessContext'
import { newIdempotencyKey } from '@/utils/session/idempotencyKey'

import { CampaignOperations } from './CampaignOperations'
import { ChallengeDraft, type ChallengeDraftInput } from './ChallengeDraft'
import { ProgramEditor } from './ProgramEditor'
import {
 displayDate, displayInteger, displayMonth, latestClosedMonth, RewardsExplanation 
} from './progress'
import { ProgressionDashboard } from './ProgressionDashboard'
import { RewardsLevelsPanel } from './RewardsLevelsPanel'
import { ResolveRewardsRedemption, RewardsOperations } from './RewardsOperations'
import styles from './styles.module.css'

function errorMessage(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : ''
  if (message.includes('REWARDS_INSUFFICIENT_COINS')) { return 'El saldo disponible no alcanza para este canje.' }
  if (message.includes('REWARDS_VERSION_NOT_FOUND')) { return 'Este reto no tenía una versión publicada al inicio de ese mes.' }
  if (message.includes('REWARDS_REVISION_CONFLICT')) { return 'El reto cambió. Actualiza la lista antes de publicar.' }
  if (message.includes('REWARDS_CATALOG_ITEM_UNAVAILABLE')) { return 'El premio ya no está disponible.' }
  if (message.includes('REWARDS_SELF_APPROVAL')) { return 'Otro operador debe aprobar este crédito.' }
  if (message.includes('REWARDS_IDEMPOTENCY_CONFLICT')) { return 'La referencia ya identifica una operación con otros datos.' }
  if (message.includes('REWARDS_REDEMPTION_RESOLVED')) { return 'El canje ya fue resuelto. Actualiza el historial.' }
  if (message.includes('REWARDS_SESSION_CHANGED')) { return 'La sesión o el comercio cambió. Vuelve a abrir Recompensas.' }
  if (message.includes('REWARDS_LEVEL_VERSION_CONFLICT')) { return 'Ya se publicó otra versión de niveles. Actualiza la pantalla y vuelve a abrir la configuración.' }
  if (message.includes('REWARDS_DUPLICATE_LEVEL')) { return 'Cada nivel necesita un nombre y un umbral de XP distintos.' }
  if (message.includes('REWARDS_PROGRAM_VERSION_CONFLICT')) { return 'Otra persona publicó una versión del programa. Recarga y vuelve a aplicar tus cambios.' }
  if (message.includes('REWARDS_PROGRAM_INVALID')) { return 'El programa no es válido: ' + message.split('REWARDS_PROGRAM_INVALID:')[1]?.split(/\s/)[0] + '.' }
  if (message.includes('REWARDS_CAMPAIGN_TRIGGER_UNKNOWN')) { return 'La medalla, el nivel o el reto elegido no existe o no está activo.' }
  if (message.includes('REWARDS_BUDGET_NOT_FOUND')) { return 'El presupuesto no existe o está cerrado.' }
  if (message.includes('REWARDS_INVALID_WINDOW')) { return 'La fecha de fin debe ser posterior a la de inicio.' }
  if (message.includes('REWARDS_CAMPAIGN_STATE')) { return 'La campaña cambió de estado. Actualiza la lista.' }
  if (message.includes('REWARDS_DELIVERY_IN_PROGRESS')) { return 'La entrega externa sigue en curso. Espera su resultado antes de resolver el canje.' }
  if (message.includes('REWARDS_DELIVERY_STATE')) { return 'La entrega ya no está fallida. Actualiza la lista.' }
  return fallback
}

const redemptionStatus = {
  PENDING: { tone: 'pending', label: 'Pendiente de entrega' },
  FULFILLED: { tone: 'success', label: 'Entregado' },
  CANCELLED: { tone: 'expired', label: 'Cancelado' }
} as const

const coinMovementLabel: Record<string, string> = {
  GRANT: 'Crédito', REDEEM: 'Canje', REFUND: 'Devolución de monedas'
}

export default function RewardsPage() {
  const access = useAccess()
  if (!access.ready || access.loading) { return <main className={styles.page} aria-busy='true'><h1>Recompensas</h1><p role='status'>Verificando acceso…</p></main> }
  if (!access.storeId || !access.can('settings', 'read')) {
    return <main className={styles.page}><h1>Recompensas</h1><p role='status'>Tu rol no puede consultar las recompensas del comercio.</p></main>
  }
  return <RewardsForStore key={access.storeId} storeId={access.storeId} />
}

function RewardsForStore({ storeId }: { storeId: string }) {
  const { can, isOwner } = useAccess()
  const canReadProgress = can('finance', 'read')
  // Recomputing a closed month from facts is harmless: the owner may request it (backend: OWNER).
  const canReconcile = isOwner && can('settings', 'update') && canReadProgress
  const [selectedId, select] = useState('')
  const [month, setMonth] = useState(latestClosedMonth)
  const [showDraft, setShowDraft] = useState(false)
  const [editDraft, setEditDraft] = useState<RewardsChallengeSummary | null>(null)
  const [confirmation, setConfirmation] = useState<string | null>(null)
  const [deactivation, setDeactivation] = useState<string | null>(null)
  const [simulation, setSimulation] = useState<(RewardsSimulation & { month: string }) | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null)
  const lock = useRef(false)
  const overview = useRewardsOverview(true, storeId)
  const authority = useRewardsWalletAccess(true, storeId)
  const walletAccess = authority.error ? undefined : authority.data?.rewardsWalletAccess
  const walletEnabled = walletAccess?.available === true
  // Challenges grant XP (and XP drives the level): only platform operators author them (backend enforced).
  const canConfigure = walletAccess?.isPlatformOperator === true
  const wallet = useRewardsWallet(walletEnabled, storeId)
  const level = useRewardsLevel(walletEnabled, storeId)
  const actions = useRewardsActions(storeId)
  const operator = useRewardsOperatorActions(storeId)
  const challenges = overview.data?.rewardsChallenges ?? []
  const profileQuery = useMerchantRewardsProfile(storeId)
  const medals = new Map((profileQuery.data?.rewardsProfile.achievements ?? []).map(a => [`ach:${a.code}`.slice(0, 36), a]))
  /** XP entries come from monthly challenges or from medals (`ach:<code>`, granted once, kept as history). */
  const xpEntry = (entry: { id: string; challengeId: string; periodStart: string; delta: number; createdAt: string }) => {
    const medal = medals.get(entry.challengeId)
    const isMedal = Boolean(medal) || entry.challengeId.startsWith('ach:')
    const adjustment = entry.delta < 0 ? 'Ajuste' : null
    return {
      id: entry.id,
      label: isMedal ? (medal?.name ?? 'Medalla') : (challenges.find(item => item.id === entry.challengeId)?.name ?? 'Reto mensual'),
      detail: [isMedal ? 'Medalla' : `Reto de ${displayMonth(entry.periodStart)}`, adjustment, displayDate(entry.createdAt)].filter(Boolean).join(' · '),
      value: (entry.delta > 0 ? '+' : '') + displayInteger(entry.delta) + ' XP',
      status: medal?.backed === false ? { label: 'En pausa', tone: 'review' as const } : undefined
    }
  }
  const published = challenges.filter(item => item.publishedVersion > 0)
  const visible = canConfigure ? challenges : published
  const selection = visible.find(item => item.id === selectedId) ?? published[0] ?? visible[0]
  const versionId = selection?.publishedVersion ? selection.id : ''
  const versions = useRewardsVersions(versionId, storeId)
  const closedMonth = /^20\d{2}-(0[1-9]|1[0-2])$/.test(month) && month <= latestClosedMonth()
  const showProgress = Boolean(selection?.publishedVersion && closedMonth && canReadProgress)
  const progressQuery = useRewardsProgress({ id: selection?.id ?? '', month }, showProgress, storeId)
  const received = progressQuery.data?.rewardsChallengeProgress
  const progress = showProgress && received && received.challengeId === selection?.id && received.periodStart.slice(0, 7) === month ? received : null
  const coinBalance = !walletEnabled || wallet.error || wallet.loading ? undefined : wallet.data?.rewardsCoinBalance

  async function run(label: string, operation: () => Promise<string>, fallback: string): Promise<boolean> {
    if (lock.current) { return false }
    lock.current = true
    setBusy(label)
    setFeedback(null)
    try {
      setFeedback({ message: await operation() })
      return true
    } catch (error) {
      setFeedback({ error: true, message: errorMessage(error, fallback) })
      return false
    } finally {
      lock.current = false
      setBusy(null)
    }
  }

  async function withRequestKey<T>(scope: string, operation: (idempotencyKey: string) => Promise<T>): Promise<T> {
    const key = 'venty:rewards:' + storeId + ':' + scope
    let requestKey = window.sessionStorage.getItem(key)
    if (!requestKey) {
      requestKey = newIdempotencyKey()
      window.sessionStorage.setItem(key, requestKey)
    }
    const result = await operation(requestKey)
    try { window.sessionStorage.removeItem(key) } catch { /* The confirmed server result remains valid. */ }
    return result
  }

  async function saveDraft(draft: ChallengeDraftInput): Promise<boolean> {
    return run('draft', async () => {
      const result = await withRequestKey('draft:' + JSON.stringify(draft), idempotencyKey => actions.create({ ...draft, idempotencyKey }))
      select(result.id)
      setShowDraft(false)
      await Promise.allSettled([overview.refetch()])
      return 'Borrador guardado.'
    }, 'No pudimos verificar el borrador. Reintenta con los mismos datos.')
  }

  function simulateDraft(ruleJson: string): Promise<boolean> {
    return run('simulate', async () => {
      setSimulation(null)
      const month = latestClosedMonth()
      const [year, number] = month.split('-').map(Number)
      const startAt = new Date(Date.UTC(year, number - 1, 1, 5)).toISOString()
      const endAt = new Date(Date.UTC(year, number, 1, 5)).toISOString()
      setSimulation({ ...(await actions.simulate({ ruleJson, startAt, endAt })), month })
      return 'Simulación completada.'
    }, 'No pudimos simular la regla con el último mes cerrado.')
  }

  return (
    <main className={styles.page}>
      <ProgressionDashboard storeId={storeId} profileQuery={profileQuery} />
      <header className={styles.hero}>
        <span className={styles.heroIcon} aria-hidden='true'><Icon icon='IconGoal' size={25} /></span>
        <div><h2>Retos mensuales y premios</h2><p>Retos que publica la plataforma, tu historial de XP y los premios disponibles.</p></div>
        <button className={styles.secondary} type='button' disabled={busy !== null || overview.loading || wallet.loading || authority.loading} onClick={() => {
          void Promise.allSettled([
            overview.refetch(), authority.refetch(),
            ...(walletEnabled ? [wallet.refetch(), level.refetch()] : []),
            ...(showProgress ? [progressQuery.refetch()] : []),
            ...(versionId ? [versions.refetch()] : [])
          ])
        }}>Actualizar</button>
      </header>

      <RewardsSummary experience={displayInteger(profileQuery.data?.rewardsProfile.xp ?? overview.data?.rewardsXpBalance)} coins={walletAccess?.available === false ? 'Portal central' : displayInteger(coinBalance)} challenges={overview.data ? displayInteger(published.length) : '—'} />
      {feedback && <p className={styles.notice} role={feedback.error ? 'alert' : 'status'} data-error={feedback.error}>{feedback.message}</p>}
      {overview.error && <p className={styles.notice} role='alert'>No pudimos cargar los retos y el historial de XP. Usa Actualizar para reintentar.</p>}
      {walletEnabled && <RewardsLevelsPanel state={level.error ? undefined : level.data?.rewardsMerchantLevel}
        canOperate={walletAccess?.canOperate === true} loading={level.loading} error={Boolean(level.error)} disabled={busy !== null}
        onPublish={(levels, expectedVersion) => run('publish-levels', async () => {
          const version = await withRequestKey('levels:' + JSON.stringify({ levels, expectedVersion }),
            idempotencyKey => operator.publishLevels({ levels, expectedVersion, idempotencyKey }))
          await Promise.allSettled([level.refetch()])
          return 'Niveles publicados. Versión ' + version + '.'
        }, 'No pudimos verificar la publicación. Reintenta con la misma configuración.')} />}

      <div className={styles.grid}>
        <div className={styles.column}>
          <RewardsPanel title='Retos del comercio' action={canConfigure && <button type='button' className={styles.secondary} aria-expanded={showDraft} onClick={() => setShowDraft(value => !value)}>{showDraft ? 'Cerrar formulario' : 'Nuevo reto'}</button>}>
            {showDraft && canConfigure && <ChallengeDraft onSave={saveDraft} onSimulate={canReadProgress ? simulateDraft : undefined} disabled={busy !== null} />}
            {overview.loading && !overview.data && <p className={styles.muted} role='status'>Cargando retos…</p>}
            {!overview.loading && overview.data && visible.length === 0 && <p className={styles.muted}>{canConfigure ? 'Crea un reto mensual para este comercio.' : 'Aún no hay retos mensuales activos. Cuando la plataforma publique uno, aquí verás tu progreso del mes.'}</p>}
            {visible.length > 0 && <div className={styles.list}>{visible.map(item => (
              <RewardChallengeCard key={item.id} name={item.name} version={item.publishedVersion} selected={item.id === selection?.id} onSelect={() => { select(item.id); setEditDraft(null) }} />
            ))}</div>}
            {canConfigure && selection && <>
              <div className={styles.result}>
                <button className={styles.secondary} type='button' disabled={busy !== null} aria-expanded={editDraft?.id === selection.id} onClick={() => setEditDraft(editDraft?.id === selection.id ? null : selection)}>
                  {editDraft?.id === selection.id ? 'Cerrar edición' : 'Editar borrador'}
                </button>
                <button type='button' className={styles.primary} disabled={busy !== null || editDraft?.id === selection.id} onClick={() => {
                  void run('publish', async () => {
                    const version = await withRequestKey('publish:' + selection.id + ':' + selection.revision, idempotencyKey =>
                      actions.publish({ id: selection.id, expectedRevision: selection.revision, idempotencyKey }))
                    await Promise.allSettled([overview.refetch(), ...(versionId ? [versions.refetch()] : [])])
                    return 'Versión ' + version + ' publicada. Se evalúa con la versión vigente al inicio de cada mes.'
                  }, 'No pudimos verificar la publicación. Reintenta sobre la misma revisión.')
                }}>{busy === 'publish' ? 'Publicando…' : selection.publishedVersion ? 'Publicar nueva versión' : 'Publicar borrador'}</button>
              </div>
              {editDraft && editDraft.id === selection.id && <ChallengeDraft key={editDraft.id} initial={editDraft} disabled={busy !== null} onSimulate={canReadProgress ? simulateDraft : undefined} onSave={draft => run('update-draft', async () => {
                await actions.update({ ...draft, id: editDraft.id, expectedRevision: editDraft.revision })
                setEditDraft(null)
                await Promise.allSettled([overview.refetch()])
                return 'Cambios guardados en el borrador.'
              }, 'No pudimos verificar los cambios del borrador. Actualiza antes de volver a guardarlo.')} />}
            </>}
            {simulation && canReadProgress && <aside className={styles.confirmation} aria-label='Resultado de la simulación'>
              <p><strong>Última simulación · {simulation.month}</strong></p>
              <p>{simulation.matched === true ? 'Meta alcanzada' : simulation.matched === false ? 'Meta pendiente' : 'Datos insuficientes'}</p>
              <RewardsExplanation value={simulation.explanation} />
            </aside>}
            {versionId && (
              <details>
                <summary>Versiones publicadas</summary>
                {versions.loading && <p className={styles.muted} role='status'>Consultando versiones…</p>}
                {versions.error && <p className={styles.notice} role='alert'>No pudimos consultar las versiones.</p>}
                {Boolean(versions.data?.rewardsChallengeVersions.length) && <RewardsActivity items={(versions.data?.rewardsChallengeVersions ?? []).map(version => ({
                  id: version.id, label: `Versión ${version.version} · ${version.name}`, detail: displayDate(version.publishedAt), value: displayInteger(version.xp) + ' XP'
                }))} />}
              </details>
            )}
          </RewardsPanel>

          {selection && selection.publishedVersion > 0 && (
            <RewardsPanel title='Progreso del reto'>
              {!canReadProgress ? <p className={styles.muted}>La lectura del progreso requiere permiso de finanzas.</p> : (
                <>
                  <div className={styles.period}>
                    <label>Mes cerrado <input type='month' max={latestClosedMonth()} value={month} onChange={event => setMonth(event.target.value)} /></label>
                    {canReconcile && <button type='button' className={styles.secondary} disabled={!closedMonth || busy !== null} onClick={() => {
                      void run('reconcile', async () => {
                        await actions.reconcile({ id: selection.id, month })
                        await Promise.allSettled([overview.refetch(), progressQuery.refetch(), ...(walletEnabled ? [level.refetch()] : [])])
                        return 'Progreso recalculado.'
                      }, 'No pudimos recalcular el reto. Comprueba el mes e inténtalo nuevamente.')
                    }}>{busy === 'reconcile' ? 'Recalculando…' : 'Recalcular'}</button>}
                  </div>
                  {!closedMonth && <p className={styles.muted}>Selecciona un mes que ya haya terminado.</p>}
                  {closedMonth && progressQuery.loading && <p className={styles.muted} role='status'>Consultando progreso…</p>}
                  {closedMonth && progressQuery.error && <p className={styles.notice} role='alert'>No pudimos consultar el progreso.</p>}
                  {closedMonth && !progressQuery.loading && !progressQuery.error && !progress && <p className={styles.muted}>Este reto aún no se ha evaluado para el mes.</p>}
                  {progress && !progressQuery.error && (
                    <>
                      <div className={styles.result}>
                        <StatusTag tone={progress.matched ? 'success' : 'review'} label={progress.matched ? 'Reto cumplido' : 'Meta pendiente'} />
                        <strong>{displayInteger(progress.xp)} XP</strong>
                      </div>
                      <RewardsExplanation value={progress.explanation} />
                      <p className={styles.muted}>Evaluado el {displayDate(progress.evaluatedAt)} · Versión {progress.challengeVersion}</p>
                    </>
                  )}
                </>
              )}
            </RewardsPanel>
          )}

          <RewardsPanel title='Movimientos de XP'>
            {overview.data?.rewardsXpHistory.length ? <RewardsActivity items={overview.data.rewardsXpHistory.map(xpEntry)} /> : <p className={styles.muted}>{overview.loading ? 'Consultando movimientos…' : overview.error ? 'Historial no disponible.' : 'Todavía no hay movimientos de XP.'}</p>}
          </RewardsPanel>
        </div>

        <div className={styles.column}>
          <RewardsPanel title='Catálogo de premios'>
            {walletAccess?.available === false && <p className={styles.muted}>Las monedas y los premios se gestionan en el portal central de tu comercio. Aquí ves tus retos y tu XP.</p>}
            {(authority.error || (walletEnabled && wallet.error)) && <p className={styles.notice} role='alert'>No pudimos consultar la billetera. Usa Actualizar para reintentar.</p>}
            {(authority.loading || (walletEnabled && wallet.loading)) && <p className={styles.muted} role='status'>Consultando catálogo…</p>}
            {coinBalance !== undefined && wallet.data?.rewardsRedemptionCatalog.length === 0 && <p className={styles.muted}>Todavía no hay premios disponibles.</p>}
            {coinBalance !== undefined && wallet.data?.rewardsRedemptionCatalog.map(reward => (
              <div key={reward.id}>
                <RewardsCatalogCard name={reward.name} price={displayInteger(reward.cost) + ' monedas'} action={<div className={styles.result}>
                  {walletAccess?.canRedeem && <button type='button' className={styles.secondary} disabled={busy !== null || coinBalance < reward.cost} onClick={() => setConfirmation(reward.id)}>
                    {coinBalance < reward.cost ? 'Saldo insuficiente' : 'Canjear'}
                  </button>}
                  {walletAccess?.canOperate && <button type='button' className={styles.secondary} disabled={busy !== null} onClick={() => setDeactivation(reward.id)}>Desactivar</button>}
                </div>} />
                {deactivation === reward.id && walletAccess?.canOperate && (
                  <div className={styles.confirmation}>
                    <p>¿Retirar <strong>{reward.name}</strong> del catálogo?</p>
                    <div className={styles.result}>
                      <button type='button' className={styles.primary} disabled={busy !== null} onClick={() => { void run('deactivate-catalog', async () => {
                        await operator.deactivateCatalog(reward.id)
                        setDeactivation(null)
                        await Promise.allSettled([wallet.refetch()])
                        return 'Premio retirado del catálogo.'
                      }, 'No pudimos verificar que el premio se retiró. Actualiza el catálogo.') }}>Confirmar desactivación</button>
                      <button type='button' className={styles.secondary} disabled={busy !== null} onClick={() => setDeactivation(null)}>Volver</button>
                    </div>
                  </div>
                )}
                {confirmation === reward.id && walletAccess?.canRedeem && (
                  <div className={styles.confirmation}>
                    <p>¿Confirmas el canje de <strong>{reward.name}</strong> por {displayInteger(reward.cost)} monedas?</p>
                    <div className={styles.result}>
                      <button className={styles.primary} type='button' disabled={busy !== null || coinBalance < reward.cost} onClick={() => {
                        void run('redeem', async () => {
                          const result = await withRequestKey('redeem:' + reward.id, idempotencyKey => actions.redeem({ rewardId: reward.id, idempotencyKey }))
                          setConfirmation(null)
                          await Promise.allSettled([wallet.refetch()])
                          return 'Canje de ' + result.rewardName + ' registrado. Estado: ' + redemptionStatus[result.status].label + '.'
                        }, 'No pudimos verificar el canje. Reintenta aquí para consultar el mismo intento.')
                      }}>{busy === 'redeem' ? 'Registrando…' : 'Confirmar canje'}</button>
                      <button className={styles.secondary} type='button' disabled={busy !== null} onClick={() => setConfirmation(null)}>Volver</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </RewardsPanel>

          {walletEnabled && !wallet.error && wallet.data && (
            <RewardsPanel title='Historial de canjes'>
              {wallet.data.rewardsRedemptions.length ? <RewardsActivity items={wallet.data.rewardsRedemptions.map(entry => ({
                id: entry.id,
                label: entry.rewardName,
                detail: displayDate(entry.resolvedAt ?? entry.createdAt),
                value: displayInteger(entry.cost) + ' monedas',
                status: redemptionStatus[entry.status]
              }))} /> : <p className={styles.muted}>Tu comercio todavía no tiene canjes.</p>}
              {walletAccess?.canOperate && wallet.data.rewardsRedemptions.filter(entry => entry.status === 'PENDING').map(entry => (
                <ResolveRewardsRedemption key={entry.id} redemption={entry} disabled={busy !== null} onResolve={(outcome, reference) => run('resolve-redemption', async () => {
                  await operator.resolve({ id: entry.id, outcome, reference })
                  await Promise.allSettled([wallet.refetch()])
                  return outcome === 'FULFILLED' ? 'Entrega registrada.' : 'Canje cancelado y monedas devueltas.'
                }, 'No pudimos verificar la resolución. Reintenta con el mismo resultado y referencia.')} />
              ))}
            </RewardsPanel>
          )}
          {walletEnabled && !wallet.error && wallet.data && (
            <RewardsPanel title='Movimientos de monedas'>
              {wallet.data.rewardsCoinHistory.length ? <RewardsActivity items={wallet.data.rewardsCoinHistory.map(entry => ({
                id: entry.id, label: coinMovementLabel[entry.type] ?? 'Movimiento', detail: displayDate(entry.createdAt),
                value: (entry.delta > 0 ? '+' : '') + displayInteger(entry.delta) + ' monedas'
              }))} /> : <p className={styles.muted}>Tu comercio todavía no tiene movimientos de monedas.</p>}
            </RewardsPanel>
          )}
          {walletAccess?.canOperate && <RewardsOperations
            storeId={storeId} actorId={walletAccess.actorId} busy={busy} run={run}
            refreshWallet={wallet.refetch} withRequestKey={withRequestKey}
          />}
          {walletAccess?.canOperate && <CampaignOperations
            storeId={storeId} actorId={walletAccess.actorId} busy={busy} run={run} challenges={challenges}
            refreshWallet={wallet.refetch} withRequestKey={withRequestKey}
          />}
          {walletAccess?.canOperate && <ProgramEditor storeId={storeId} busy={busy} run={run} withRequestKey={withRequestKey} />}
        </div>
      </div>
    </main>
  )
}
