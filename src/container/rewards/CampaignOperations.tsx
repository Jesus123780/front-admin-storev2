'use client'

import {
  type RewardsBudgetPeriod, type RewardsCampaign, type RewardsCampaignTrigger, type RewardsChallengeSummary,
  useRewardsCampaignActions, useRewardsCampaignOperations, useRewardsProgramDraft
} from 'npm-pkg-hook'
import { RewardsActivity, RewardsPanel } from 'pkg-components'
import { useMemo, useState } from 'react'

import { parseProgram } from './programEditorModel'
import { displayDate, displayInteger } from './progress'
import type { RunRewardsAction } from './RewardsOperations'
import styles from './styles.module.css'

const TRIGGERS: Array<{ value: RewardsCampaignTrigger; label: string }> = [
  { value: 'ACHIEVEMENT_EARNED', label: 'Al obtener una medalla' },
  { value: 'LEVEL_REACHED', label: 'Al alcanzar un nivel' },
  { value: 'CHALLENGE_MATCHED', label: 'Al cumplir un reto mensual' }
]
const CAMPAIGN_STATUS = {
  DRAFT: { label: 'Pendiente de activación', tone: 'pending' },
  ACTIVE: { label: 'Activa', tone: 'success' },
  PAUSED: { label: 'Pausada', tone: 'pending' },
  ENDED: { label: 'Finalizada', tone: 'expired' }
} as const
const DELIVERY_STATUS: Record<string, { label: string; tone: 'pending' | 'success' | 'expired' }> = {
  QUEUED: { label: 'En cola', tone: 'pending' }, SUBMITTING: { label: 'Enviando', tone: 'pending' }, SUBMITTED: { label: 'En proceso', tone: 'pending' },
  DELIVERED: { label: 'Entregado', tone: 'success' }, FAILED: { label: 'Requiere revisión', tone: 'expired' }, CANCELLED: { label: 'Cancelado', tone: 'expired' }
}
const GRANT_STATUS: Record<string, string> = { CREDITED: 'Acreditado', BUDGET_EXHAUSTED: 'Sin presupuesto', REVERSED: 'Compensado' }

const coins = (value: string) => /^[1-9]\d{0,6}$/.test(value) && Number(value) <= 1_000_000
/** Bogotá calendar day (UTC−5) to the UTC instant the backend expects. */
const bogotaStart = (day: string): string => new Date(`${day}T05:00:00.000Z`).toISOString()

export function CampaignOperations({ storeId, actorId, busy, run, withRequestKey, challenges, refreshWallet }: {
  storeId: string
  actorId: string
  busy: string | null
  run: RunRewardsAction
  withRequestKey: (scope: string, operation: (key: string) => Promise<void>) => Promise<void>
  challenges: RewardsChallengeSummary[]
  refreshWallet: () => Promise<unknown>
}) {
  const ops = useRewardsCampaignOperations(storeId, true)
  const draft = useRewardsProgramDraft(storeId, true)
  const actions = useRewardsCampaignActions(storeId)
  const data = ops.data?.rewardsCampaignOperations
  const program = useMemo(() => {
    try { return draft.data ? parseProgram(draft.data.rewardsProgramDraft.definitionJson) : null } catch { return null }
  }, [draft.data])
  const refresh = () => Promise.allSettled([ops.refetch(), refreshWallet()])

  const [budget, setBudget] = useState({ name: '', cap: '', period: 'MONTHLY' as RewardsBudgetPeriod })
  const [campaign, setCampaign] = useState({ name: '', trigger: 'ACHIEVEMENT_EARNED' as RewardsCampaignTrigger, ref: '', coins: '', budgetId: '', starts: '', ends: '' })
  const [item, setItem] = useState({ name: '', cost: '', sku: '' })

  const refs = campaign.trigger === 'ACHIEVEMENT_EARNED'
    ? (program?.achievements ?? []).filter(a => a.status === 'ACTIVE').map(a => ({ value: a.code, label: a.name }))
    : campaign.trigger === 'LEVEL_REACHED'
      ? (program?.levels ?? []).map(l => ({ value: l.code, label: l.name }))
      : challenges.filter(c => c.publishedVersion > 0).map(c => ({ value: c.id, label: c.name }))
  const refLabel = (c: RewardsCampaign) => (c.triggerKind === 'ACHIEVEMENT_EARNED'
    ? program?.achievements.find(a => a.code === c.triggerRef)?.name
    : c.triggerKind === 'LEVEL_REACHED' ? program?.levels.find(l => l.code === c.triggerRef)?.name : challenges.find(x => x.id === c.triggerRef)?.name) ?? c.triggerRef
  const activeBudgets = (data?.budgets ?? []).filter(b => b.status === 'ACTIVE')

  if (ops.error) {
    return <RewardsPanel title='Campañas y presupuestos'><p className={styles.notice} role='alert'>No pudimos consultar las campañas. <button type='button' className={styles.secondary} onClick={() => { void ops.refetch().catch(() => undefined) }}>Reintentar</button></p></RewardsPanel>
  }

  return (
    <>
      <RewardsPanel title='Presupuestos de monedas'>
        <p className={styles.muted}>Cada campaña consume de un presupuesto. Una acreditación que no cabe en el tope queda registrada sin monedas.</p>
        {data?.budgets.length
          ? <RewardsActivity items={data.budgets.map(b => ({
            id: b.id, label: b.name,
            detail: `${b.period === 'MONTHLY' ? `Mensual (${b.periodKey})` : 'Total'} · creado ${displayDate(b.createdAt)}`,
            value: `${displayInteger(b.usedCoins + b.reservedCoins)} de ${displayInteger(b.capCoins)} monedas`,
            status: b.status === 'ACTIVE' ? { label: 'Activo', tone: 'success' } : { label: 'Cerrado', tone: 'expired' },
            action: b.status === 'ACTIVE' && (
              <button type='button' className={styles.secondary} disabled={busy !== null} onClick={() => {
                void run('budget-close', async () => { await actions.closeBudget(b.id); await refresh(); return 'Presupuesto cerrado. Las campañas que dependen de él dejan de acreditar.' },
                  'No pudimos cerrar el presupuesto. Reintenta.')
              }}>Cerrar</button>
            )
          }))} />
          : <p className={styles.muted}>{ops.loading ? 'Consultando…' : 'Todavía no hay presupuestos.'}</p>}
        <form className={styles.form} onSubmit={event => {
          event.preventDefault()
          if (!budget.name.trim() || !coins(budget.cap)) {return}
          const input = { name: budget.name.trim(), capCoins: Number(budget.cap), period: budget.period }
          void run('budget-create', async () => {
            await withRequestKey('budget:' + JSON.stringify(input), async idempotencyKey => { await actions.createBudget({ ...input, idempotencyKey }) })
            setBudget({ name: '', cap: '', period: 'MONTHLY' })
            await refresh()
            return 'Presupuesto creado.'
          }, 'No pudimos verificar el presupuesto. Reintenta con los mismos datos.')
        }}>
          <fieldset disabled={busy !== null}>
            <legend>Nuevo presupuesto</legend>
            <div className={styles.formRow}>
              <label>Nombre<input required maxLength={120} value={budget.name} onChange={e => setBudget({ ...budget, name: e.target.value })} /></label>
              <label>Tope en monedas<input required type='number' min={1} max={1_000_000} step={1} value={budget.cap} onChange={e => setBudget({ ...budget, cap: e.target.value })} /></label>
              <label>Periodo
                <select value={budget.period} onChange={e => setBudget({ ...budget, period: e.target.value === 'TOTAL' ? 'TOTAL' : 'MONTHLY' })}>
                  <option value='MONTHLY'>Mensual</option><option value='TOTAL'>Total</option>
                </select>
              </label>
            </div>
            <button className={styles.primary} type='submit'>Crear presupuesto</button>
          </fieldset>
        </form>
      </RewardsPanel>

      <RewardsPanel title='Campañas de créditos automáticos'>
        <p className={styles.muted}>Una campaña acredita monedas cuando la central confirma el hecho. Otro operador debe activarla. Si el hecho se revierte, las monedas se compensan sin dejar saldo negativo.</p>
        {data?.campaigns.length
          ? <RewardsActivity items={data.campaigns.map(c => ({
            id: c.id, label: c.name,
            detail: `${TRIGGERS.find(t => t.value === c.triggerKind)?.label}: ${refLabel(c)} · desde ${displayDate(c.startsAt)}${c.endsAt ? ` hasta ${displayDate(c.endsAt)}` : ''}`,
            value: `${displayInteger(c.coins)} monedas`,
            status: CAMPAIGN_STATUS[c.status],
            action: (
              <span className={styles.actionsRow}>
                {(c.status === 'DRAFT' && c.createdBy !== actorId) || c.status === 'PAUSED'
                  ? <button type='button' className={styles.secondary} disabled={busy !== null} onClick={() => {
                    void run('campaign-activate', async () => { await actions.activate(c.id); await refresh(); return 'Campaña activa.' }, 'No pudimos activar la campaña.')
                  }}>{c.status === 'DRAFT' ? 'Aprobar y activar' : 'Reanudar'}</button>
                  : null}
                {c.status === 'DRAFT' && c.createdBy === actorId && <span className={styles.muted}>Otro operador debe aprobarla</span>}
                {c.status === 'ACTIVE' && <button type='button' className={styles.secondary} disabled={busy !== null} onClick={() => {
                  void run('campaign-pause', async () => { await actions.pause(c.id); await refresh(); return 'Campaña pausada.' }, 'No pudimos pausar la campaña.')
                }}>Pausar</button>}
                {c.status !== 'ENDED' && <button type='button' className={styles.secondary} disabled={busy !== null} onClick={() => {
                  void run('campaign-end', async () => { await actions.end(c.id); await refresh(); return 'Campaña finalizada. Las compensaciones pendientes se siguen aplicando.' }, 'No pudimos finalizar la campaña.')
                }}>Finalizar</button>}
              </span>
            )
          }))} />
          : <p className={styles.muted}>Todavía no hay campañas.</p>}
        <form className={styles.form} onSubmit={event => {
          event.preventDefault()
          if (!campaign.name.trim() || !campaign.ref || !campaign.budgetId || !coins(campaign.coins) || !campaign.starts) {return}
          if (campaign.ends && campaign.ends <= campaign.starts) {return}
          const input = {
            name: campaign.name.trim(), triggerKind: campaign.trigger, triggerRef: campaign.ref, coins: Number(campaign.coins), budgetId: campaign.budgetId,
            startsAt: bogotaStart(campaign.starts), endsAt: campaign.ends ? bogotaStart(campaign.ends) : null
          }
          void run('campaign-create', async () => {
            await withRequestKey('campaign:' + JSON.stringify(input), async idempotencyKey => { await actions.createCampaign(idempotencyKey, input) })
            setCampaign({ name: '', trigger: 'ACHIEVEMENT_EARNED', ref: '', coins: '', budgetId: '', starts: '', ends: '' })
            await refresh()
            return 'Campaña creada. Otro operador debe aprobarla para que empiece a acreditar.'
          }, 'No pudimos verificar la campaña. Reintenta con los mismos datos.')
        }}>
          <fieldset disabled={busy !== null || !activeBudgets.length}>
            <legend>Nueva campaña</legend>
            {!activeBudgets.length && <p className={styles.muted}>Crea primero un presupuesto activo.</p>}
            <div className={styles.formRow}>
              <label>Nombre<input required maxLength={120} value={campaign.name} onChange={e => setCampaign({ ...campaign, name: e.target.value })} /></label>
              <label>Disparador
                <select value={campaign.trigger} onChange={e => setCampaign({ ...campaign, trigger: e.target.value as RewardsCampaignTrigger, ref: '' })}>
                  {TRIGGERS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </label>
              <label>{campaign.trigger === 'ACHIEVEMENT_EARNED' ? 'Medalla' : campaign.trigger === 'LEVEL_REACHED' ? 'Nivel' : 'Reto'}
                <select required value={campaign.ref} onChange={e => setCampaign({ ...campaign, ref: e.target.value })}>
                  <option value=''>Selecciona</option>
                  {refs.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </label>
            </div>
            <div className={styles.formRow}>
              <label>Monedas por hecho<input required type='number' min={1} max={1_000_000} step={1} value={campaign.coins} onChange={e => setCampaign({ ...campaign, coins: e.target.value })} /></label>
              <label>Presupuesto
                <select required value={campaign.budgetId} onChange={e => setCampaign({ ...campaign, budgetId: e.target.value })}>
                  <option value=''>Selecciona</option>
                  {activeBudgets.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </label>
              <label>Inicio<input required type='date' value={campaign.starts} onChange={e => setCampaign({ ...campaign, starts: e.target.value })} /></label>
              <label>Fin (opcional)<input type='date' min={campaign.starts || undefined} value={campaign.ends} onChange={e => setCampaign({ ...campaign, ends: e.target.value })} /></label>
            </div>
            <button className={styles.primary} type='submit'>Crear campaña</button>
          </fieldset>
        </form>
        {data?.grants.length
          ? <details className={styles.editorSection}>
            <summary>Acreditaciones ({data.grants.length})</summary>
            <RewardsActivity items={data.grants.map(g => ({
              id: g.campaignId + g.factKey,
              label: data.campaigns.find(c => c.id === g.campaignId)?.name ?? 'Campaña',
              detail: `${g.factKey} · ${displayDate(g.createdAt)}${g.outstandingCoins > 0 ? ` · pendiente por compensar ${displayInteger(g.outstandingCoins)}` : ''}`,
              value: `${displayInteger(g.coins)} monedas`,
              status: { label: GRANT_STATUS[g.status] ?? g.status, tone: g.status === 'CREDITED' ? 'success' : 'pending' }
            }))} />
          </details>
          : null}
      </RewardsPanel>

      <RewardsPanel title='Entregas externas'>
        {data?.deliveryProvider
          ? <p className={styles.muted}>Proveedor configurado: {data.deliveryProvider}. Los canjes de premios externos se envían, reintentan y concilian automáticamente.</p>
          : <p className={styles.muted}>No hay un proveedor de entregas configurado en la central. Los premios se resuelven manualmente.</p>}
        {data?.deliveryProvider && (
          <form className={styles.form} onSubmit={event => {
            event.preventDefault()
            if (!item.name.trim() || !coins(item.cost) || !item.sku.trim()) {return}
            const input = { name: item.name.trim(), cost: Number(item.cost), providerSku: item.sku.trim() }
            void run('external-item', async () => {
              await withRequestKey('external:' + JSON.stringify(input), async idempotencyKey => { await actions.createExternalItem({ ...input, idempotencyKey }) })
              setItem({ name: '', cost: '', sku: '' })
              await refresh()
              return 'Premio externo publicado en el catálogo.'
            }, 'No pudimos verificar el premio. Reintenta con los mismos datos.')
          }}>
            <fieldset disabled={busy !== null}>
              <legend>Premio con entrega externa</legend>
              <div className={styles.formRow}>
                <label>Nombre<input required maxLength={140} value={item.name} onChange={e => setItem({ ...item, name: e.target.value })} /></label>
                <label>Costo en monedas<input required type='number' min={1} max={1_000_000} step={1} value={item.cost} onChange={e => setItem({ ...item, cost: e.target.value })} /></label>
                <label>SKU del proveedor<input required maxLength={80} value={item.sku} onChange={e => setItem({ ...item, sku: e.target.value })} /></label>
              </div>
              <button className={styles.primary} type='submit'>Publicar premio externo</button>
            </fieldset>
          </form>
        )}
        {data?.deliveries.length
          ? <RewardsActivity items={data.deliveries.map(d => ({
            id: d.redemptionId, label: `${d.sku} · ${d.provider}`,
            detail: `${displayDate(d.createdAt)} · intentos ${d.attempts}${d.providerReference ? ` · ref. ${d.providerReference}` : ''}${d.lastError ? ` · ${d.lastError}` : ''}`,
            value: d.reconciledAt ? 'Conciliado' : '',
            status: DELIVERY_STATUS[d.status] ?? { label: d.status, tone: 'pending' },
            action: d.status === 'FAILED' && (
              <button type='button' className={styles.secondary} disabled={busy !== null} onClick={() => {
                void run('delivery-retry', async () => { await actions.retryDelivery(d.redemptionId); await refresh(); return 'Entrega programada de nuevo con la misma referencia.' }, 'No pudimos reprogramar la entrega.')
              }}>Reintentar</button>
            )
          }))} />
          : <p className={styles.muted}>Sin entregas externas.</p>}
        {data?.deliveries.some(d => d.status === 'FAILED') && <p className={styles.muted}>Para cancelar una entrega fallida y devolver las monedas, resuelve el canje como cancelado en la lista de canjes.</p>}
      </RewardsPanel>
    </>
  )
}
