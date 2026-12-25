'use client'

import Link from 'next/link'
import {
 type FiscalIntent, type FiscalIntentStatus, useFiscalActions, useFiscalIntents 
} from 'npm-pkg-hook'
import {
 Button, ContextualEmptyState, CursorPagination, Skeleton, StatusTag, useDateFormatter 
} from 'pkg-components'
import { useContext, useState } from 'react'

import { useAccess } from '@/context/AccessContext'
import { Context } from '@/context/Context'

import shared from '../../fiscal/fiscal.module.css'
import { FiscalReasons } from '../../fiscal/FiscalReasons'
import { intentStatus, resultTone } from '../../fiscal/presentation'
import styles from './styles.module.css'

const EMPTY: Readonly<Partial<Record<FiscalIntentStatus, { title: string, description: string }>>> = {
  BLOCKED: { title: 'Nada por corregir', description: 'Todas las ventas pudieron expedir su documento.' },
  PENDING: { title: 'Nada en espera', description: 'No hay ventas pendientes de expedir.' }
}

/** Ventas y devoluciones que aún no tienen documento, con el motivo y dónde corregirlo. */
export const IntentsList = ({ status, onChanged }: { status: 'BLOCKED' | 'PENDING', onChanged: () => void }) => {
  const { canOperation, isOwner } = useAccess()
  const { sendNotification } = useContext(Context)
  const { formatDateTime } = useDateFormatter()
  const list = useFiscalIntents({ status })
  const actions = useFiscalActions()
  const [working, setWorking] = useState<string | null>(null)
  const canRetry = status === 'BLOCKED' && canOperation('retryFiscalIntent')

  const retry = async (intent: FiscalIntent) => {
    setWorking(intent.id)
    const result = await actions.retryIntent(intent.id)
    setWorking(null)
    sendNotification({ title: intent.reference, description: result.message, backgroundColor: resultTone(result) })
    if (result.success) {onChanged()}
  }

  if (list.loading) {return <div aria-label='Cargando' role='status'><Skeleton height={72} numberObject={4} /></div>}
  if (list.error && list.items.length === 0) {
    return <ContextualEmptyState actions={[{ id: 'retry', label: 'Reintentar', onClick: () => { list.refetch().catch(() => undefined) }, variant: 'primary' }]} description='Revisa la conexión con el servidor.' icon='IconWarning' title='No se pudo cargar la lista' tone='error' />
  }
  if (list.items.length === 0 && !list.hasPrevious) {return <ContextualEmptyState description={EMPTY[status]?.description ?? ''} icon='IconInvoice' title={EMPTY[status]?.title ?? ''} />}

  return (
    <div aria-busy={list.refreshing} className={styles.stack}>
      <ul className={styles.cards}>
        {list.items.map(intent => {
          const view = intentStatus(intent)
          return (
            <li className={styles.card} key={intent.id}>
              <div className={styles.cardHead}>
                <span className={styles.cellStack}>
                  <Link className={shared.link} href={`/orders/${encodeURIComponent(intent.reference)}`}>{intent.reference}</Link>
                  <span className={styles.meta}>{intent.sourceKind === 'SALE' ? 'Venta' : 'Devolución'} · {formatDateTime(intent.createdAt)}</span>
                </span>
                <StatusTag label={view.label} size='sm' tone={view.tone} />
              </div>
              <FiscalReasons canConfigure={isOwner} reasons={intent.reasons} />
              {canRetry && (
                <div className={shared.toolbar}>
                  <Button aria-label={`Reintentar la expedición de ${intent.reference}`} disabled={actions.busy} onClick={() => { void retry(intent) }} type='button'>{working === intent.id ? 'Reintentando…' : 'Reintentar'}</Button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {(list.hasPrevious || list.hasNext) && (
        <CursorPagination hasNext={list.hasNext} hasPrevious={list.hasPrevious} label={`Página ${list.page}`} loading={list.refreshing} onNext={list.next} onPrevious={list.previous} />
      )}
    </div>
  )
}
