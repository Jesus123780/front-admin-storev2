'use client'

import { getDateFormatter, useSaleCancellationFollowUps } from 'npm-pkg-hook'
import { AlertInfo, StatusTag } from 'pkg-components'

import refundStyles from '../refunds/Refunds.module.css'
import { NEXT_ACTION_LABELS, PHASE_LABELS } from './cancellationFlow'
import styles from './CancellationsPage.module.css'

/** Bandeja: cancelaciones que todavía necesitan a una persona, con su siguiente acción. */
export function CancellationFollowUps ({ enabled, onOpen }: { enabled: boolean, onOpen: (saleReference: string) => void }) {
  const { followUps, loading, error, refetch } = useSaleCancellationFollowUps({ enabled })
  return <section className={refundStyles.panel} aria-labelledby='cancellation-queue-heading' aria-busy={loading}>
    <div className={refundStyles.sectionHeader}>
      <h2 id='cancellation-queue-heading' className={refundStyles.cardTitle}>Pendientes de seguimiento</h2>
      <button type='button' className={refundStyles.refreshButton} disabled={loading || !enabled}
        onClick={() => { void refetch().catch(() => undefined) }}>{loading ? 'Actualizando…' : 'Actualizar'}</button>
    </div>
    {error && <AlertInfo type='error' title='No se pudo consultar la bandeja' message={error.message} />}
    {!loading && !error && followUps.length === 0 && <p className={refundStyles.help}>No hay cancelaciones pendientes: todas están cerradas.</p>}
    {followUps.length > 0 && <ul className={styles.queue}>
      {followUps.map(item => <li key={item.operationId}>
        <div className={styles.queueMain}>
          <span className={styles.queueRef}>{item.saleReference}</span>
          <span className={styles.muted}>
            {PHASE_LABELS[item.phase] ?? item.phase} · desde {getDateFormatter().formatDateTime(item.requestedAt, { fallback: '—' })}
          </span>
        </div>
        <StatusTag label={NEXT_ACTION_LABELS[item.nextAction] ?? item.nextAction}
          tone={item.nextAction === 'RECOVER' || item.nextAction === 'MANUAL_REVIEW' ? 'failed' : 'pending'} size='sm' />
        <button type='button' className={refundStyles.secondary} onClick={() => { onOpen(item.saleReference) }}
          aria-label={`Abrir la cancelación de ${item.saleReference}`}>Abrir</button>
      </li>)}
    </ul>}
  </section>
}
