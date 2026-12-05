import {
 type RewardsRedemptionSummary,useRewardsGrants, useRewardsOperatorActions 
} from 'npm-pkg-hook'
import { RewardsActivity, RewardsPanel } from 'pkg-components'
import { useState } from 'react'

import { displayDate, displayInteger } from './progress'
import styles from './styles.module.css'

export type RunRewardsAction = (label: string, operation: () => Promise<string>, fallback: string) => Promise<boolean>

export function RewardsOperations({ storeId, actorId, busy, run, refreshWallet, withRequestKey }: {
  storeId: string
  actorId: string
  busy: string | null
  run: RunRewardsAction
  refreshWallet: () => Promise<unknown>
  withRequestKey: (scope: string, operation: (key: string) => Promise<void>) => Promise<void>
}) {
  const grants = useRewardsGrants(true, storeId)
  const actions = useRewardsOperatorActions(storeId)
  const [reference, setReference] = useState('')
  const [reason, setReason] = useState('')
  const [amount, setAmount] = useState('')
  const [name, setName] = useState('')
  const [cost, setCost] = useState('')
  const requests = grants.data?.rewardsCoinGrants ?? []

  return (
    <>
      <RewardsPanel title='Créditos de monedas'>
        <form className={styles.form} onSubmit={event => {
          event.preventDefault()
          if (!reference.trim() || !reason.trim() || !validCoins(amount)) {return}
          void run('request-credit', async () => {
            await actions.request({ sourceId: reference.trim(), reason: reason.trim(), amount: Number(amount) })
            setReference('')
            setReason('')
            setAmount('')
            await Promise.allSettled([grants.refetch()])
            return 'Solicitud registrada para aprobación por otro operador.'
          }, 'No pudimos verificar la solicitud. Reintenta con la misma referencia y los mismos datos.')
        }}>
          <fieldset disabled={busy !== null}>
            <legend>Solicitar crédito</legend>
            <label>Referencia de negocio<input required maxLength={100} value={reference} onChange={event => setReference(event.target.value)} /></label>
            <label>Motivo<input required maxLength={200} value={reason} onChange={event => setReason(event.target.value)} /></label>
            <label>Monedas a acreditar<input required type='number' min={1} max={1_000_000} step={1} value={amount} onChange={event => setAmount(event.target.value)} /></label>
            <button className={styles.primary} type='submit'>Solicitar crédito</button>
          </fieldset>
        </form>
        {grants.error && <p className={styles.notice} role='alert'>No pudimos consultar las solicitudes. <button type='button' className={styles.secondary} disabled={grants.loading} onClick={() => { void grants.refetch().catch(() => undefined) }}>Reintentar</button></p>}
        {grants.loading && <p className={styles.muted} role='status'>Consultando solicitudes…</p>}
        {!grants.error && grants.data?.rewardsCoinGrants.length === 0 && <p className={styles.muted}>Todavía no hay solicitudes de crédito.</p>}
        {!grants.error && requests.length > 0 && (
          <RewardsActivity items={requests.map(grant => ({
            id: grant.sourceId,
            label: grant.sourceId,
            detail: grant.reason + ' · ' + displayDate(grant.requestedAt),
            value: displayInteger(grant.amount) + ' monedas',
            status: grant.approvedAt ? { label: 'Acreditado', tone: 'success' } : { label: 'Pendiente de aprobación', tone: 'pending' },
            action: !grant.approvedAt && grant.requestedBy !== actorId && (
              <button className={styles.secondary} type='button' disabled={busy !== null} aria-label={`Aprobar crédito ${grant.sourceId}`} onClick={() => {
                void run('approve-credit', async () => {
                  await actions.approve(grant.sourceId)
                  await Promise.allSettled([grants.refetch(), refreshWallet()])
                  return 'Crédito aprobado. Se registró en la billetera.'
                }, 'No pudimos verificar la aprobación. Reintenta sobre la misma solicitud.')
              }}>Aprobar crédito</button>
            )
          }))} />
        )}
      </RewardsPanel>
      <RewardsPanel title='Crear premio en el catálogo'>
        <form className={styles.form} onSubmit={event => {
          event.preventDefault()
          if (!name.trim() || !validCoins(cost)) {return}
          const input = { name: name.trim(), cost: Number(cost) }
          void run('create-catalog', async () => {
            await withRequestKey('catalog:' + JSON.stringify(input), idempotencyKey => actions.createCatalog({ ...input, idempotencyKey }))
            setName('')
            setCost('')
            await Promise.allSettled([refreshWallet()])
            return 'Premio publicado en el catálogo.'
          }, 'No pudimos verificar la creación. Reintenta con el mismo nombre y costo.')
        }}>
          <fieldset disabled={busy !== null}>
            <legend>Datos del premio</legend>
            <label>Nombre del premio<input required maxLength={140} value={name} onChange={event => setName(event.target.value)} /></label>
            <label>Costo en monedas<input required type='number' min={1} max={1_000_000} step={1} value={cost} onChange={event => setCost(event.target.value)} /></label>
            <button className={styles.primary} type='submit'>Publicar premio</button>
          </fieldset>
        </form>
      </RewardsPanel>
    </>
  )
}

export function ResolveRewardsRedemption({ redemption, disabled, onResolve }: {
  redemption: RewardsRedemptionSummary
  disabled: boolean
  onResolve: (outcome: 'FULFILLED' | 'CANCELLED', reference: string) => Promise<boolean>
}) {
  const [outcome, setOutcome] = useState<'FULFILLED' | 'CANCELLED' | null>(null)
  const [reference, setReference] = useState('')
  if (!outcome) {return (
    <button className={styles.secondary} type='button' disabled={disabled} onClick={() => setOutcome('FULFILLED')}>Resolver canje de {redemption.rewardName}</button>
  )}
  return (
    <form className={styles.form} onSubmit={event => {
      event.preventDefault()
      if (reference.trim()) {void onResolve(outcome, reference.trim())}
    }}>
      <fieldset disabled={disabled}>
        <legend>Resolver canje de {redemption.rewardName}</legend>
        <label>Resultado
          <select value={outcome} onChange={event => setOutcome(event.target.value === 'CANCELLED' ? 'CANCELLED' : 'FULFILLED')}>
            <option value='FULFILLED'>Registrar entrega</option>
            <option value='CANCELLED'>Cancelar y devolver monedas</option>
          </select>
        </label>
        <label>Referencia de resolución<input required maxLength={100} value={reference} onChange={event => setReference(event.target.value)} /></label>
        <button className={styles.primary} type='submit'>Confirmar resolución</button>
        <button className={styles.secondary} type='button' onClick={() => setOutcome(null)}>Volver</button>
      </fieldset>
    </form>
  )
}

function validCoins(value: string): boolean {
  return /^[1-9]\d{0,6}$/.test(value) && Number(value) <= 1_000_000
}
