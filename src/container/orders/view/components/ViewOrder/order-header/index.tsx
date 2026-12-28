'use client'

import type { SaleSettlement } from 'npm-pkg-hook'
import {
  CopyToClipboard, Icon, StatusTag, type StatusTone, Tooltip
} from 'pkg-components'
import React from 'react'

import { settlementDisplay } from '../../../../helpers/settlement'
import { formatOrderDate, parseOrderDate } from '../helpers/order-format'
import styles from './order-header.module.css'

export type OrderStatus = {
  name?: string | null
  color?: string | null
  backgroundColor?: string | null
}

type Props = {
  pCodeRef: string
  modalView?: boolean
  status?: string | null
  createdAt?: string | null
  statusOrder?: OrderStatus | null
  settlement?: Pick<SaleSettlement, 'state' | 'refundPending'> | null
  /** Reemplazada por una corrección; puede saberse antes que `replacedBy`. */
  corrected?: boolean
  /** Venta vigente si esta se corrigió: su devolución total es interna y no se anuncia como tal. */
  replacedBy?: string | null
  /** Table snapshot of the sale (name/section when it was registered). */
  table?: { tableName?: string | null, section?: string | null } | null
}

/** Tono semántico del estado financiero: devoluciones en su tono propio, cancelada como fallida, pendiente en ámbar. */
function settlementTone(settlement: Props['settlement']): StatusTone {
  switch (settlement?.state) {
    case 'FULLY_REFUNDED':
    case 'PARTIALLY_REFUNDED':
      return 'refunded'
    case 'CANCELLED':
      return 'failed'
    default:
      return 'pending'
  }
}

/** «DEVUELTA TOTALMENTE» → «Devuelta totalmente». Solo presentación. */
function sentenceCase(value: string): string {
  const lower = value.toLocaleLowerCase('es')
  return lower.charAt(0).toLocaleUpperCase('es') + lower.slice(1)
}

/**
 * Encabezado compacto: identificador con copiar, un único estado visible y una línea de contexto
 * (fecha, mesa y estado operativo). El estado financiero manda cuando el dinero se movió;
 * el operativo queda como contexto neutro, sin competir con él.
 */
const OrderHeader: React.FC<Props> = ({
  pCodeRef,
  status,
  createdAt,
  statusOrder,
  table,
  settlement,
  replacedBy = null,
  corrected: replaced = replacedBy !== null
}) => {
  const safeCode = pCodeRef.trim()
  const operational = status?.trim() || statusOrder?.name?.trim() || 'Estado desconocido'
  const corrected = settlement?.state === 'FULLY_REFUNDED' && replaced
  const financial = corrected
    ? { label: 'Corregida', description: `Se registró de nuevo con lo correcto${replacedBy !== null ? `: la venta real es ${replacedBy}` : ' en otra venta'}.` }
    : settlementDisplay(settlement)
  const validCreatedAt = parseOrderDate(createdAt)
  const tableName = table?.tableName?.trim() ?? ''
  const section = table?.section?.trim() ?? ''
  const descriptionId = React.useId()

  const statusTag = financial
    ? <StatusTag size="md" tone={corrected ? 'expired' : settlementTone(settlement)} label={sentenceCase(financial.label)} />
    : (
      // Sin movimiento financiero: estado operativo con los colores configurados en el backend;
      // sin colores válidos, tono neutro (no se presume éxito).
      <StatusTag
        size="md"
        tone="pending"
        label={sentenceCase(operational)}
        color={statusOrder?.color}
        backgroundColor={statusOrder?.backgroundColor}
      />
    )

  return (
    <header className={styles.header}>
      <div className={styles.identity}>
        <div className={styles.heading}>
          <h1 className={styles.title}>
            <span className={styles.titleLabel}>Orden</span>
            {safeCode
              ? <span className={styles.code}>#{safeCode}</span>
              : <span className={styles.codeUnavailable}>Sin código</span>}
          </h1>
          {safeCode && (
            <span className={styles.copy}>
              <CopyToClipboard
                text={safeCode}
                label="Copiar código"
                showText={false}
                compact
                copiedMessage="Código copiado"
                errorMessage="Error al copiar"
              />
            </span>
          )}
        </div>

        <p className={styles.meta}>
          {createdAt && (
            <span className={styles.metaItem}>
              <Icon icon="IconSimpleCalendar" size={14} color="currentColor" />
              <time dateTime={validCreatedAt?.toISOString()}>{formatOrderDate(createdAt)}</time>
            </span>
          )}
          {tableName !== '' && (
            <span className={styles.metaItem}>{tableName}{section !== '' ? ` · ${section}` : ''}</span>
          )}
          {financial && (
            <span className={styles.metaItem} title="Estado del pedido en el flujo de atención">
              Pedido {sentenceCase(operational)}
            </span>
          )}
        </p>
      </div>

      <div className={styles.status}>
        {financial
          ? (
            // StatusTag no reenvía aria-describedby: el span enfocable lo recibe del Tooltip. La descripción
            // oculta mantiene el significado accesible aunque el tooltip en portal no esté montado.
            <Tooltip portal position="bottom" text={financial.description}>
              <span tabIndex={0} aria-describedby={descriptionId}>
                {statusTag}
                <span id={descriptionId} hidden>{financial.description}</span>
              </span>
            </Tooltip>
          )
          : statusTag}
      </div>
    </header>
  )
}

export default React.memo(OrderHeader)
