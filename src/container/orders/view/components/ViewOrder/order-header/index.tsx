'use client'

import type { SaleSettlement } from 'npm-pkg-hook'
import {
 CopyToClipboard, Icon, Text 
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
  /** Table snapshot of the sale (name/section when it was registered). */
  table?: { tableName?: string | null, section?: string | null } | null
}

const OrderHeader: React.FC<Props> = ({
  pCodeRef,
  status,
  createdAt,
  statusOrder,
  table,
  settlement
}) => {
  const safeCode = pCodeRef.trim()
  const operational = status?.trim() || statusOrder?.name?.trim() || 'Estado desconocido'
  // The financial state wins once money moved back; the operational one stays as context.
  const financial = settlementDisplay(settlement)
  const label = financial?.label ?? operational
  // El backend define los colores del estado. Variables del theme como fallback.
  const badgeStyle: React.CSSProperties = {
    backgroundColor: financial?.backgroundColor || statusOrder?.backgroundColor || 'var(--color-background-gray-light, #f5f5f5)',
    color: financial?.color || statusOrder?.color || 'var(--color-text-black, #282828)'
  }
  const validCreatedAt = parseOrderDate(createdAt)

  return (
    <header className={styles.header}>
      <div className={styles.identity}>
        <p className={styles.eyebrow}>Detalle de la compra</p>
        <div className={styles.heading}>
          <h1 className={styles.title}>Orden</h1>
          {safeCode ? (
            <div className={styles.code}>
              <Text as='h2' className={styles.codeText} style={{
                width: 'stretch'
              }}>
                #{safeCode}
              </Text>
              <CopyToClipboard
                text={safeCode}
                label="Copiar código"
                showText={false}
                copiedMessage="Copiado"
                errorMessage="Error al copiar"
              />
            </div>
          ) : <span className={styles.codeUnavailable}>Sin código</span>}
        </div>
      </div>
      <div className={styles.meta}>
        <span className={styles.badge} style={badgeStyle} title={financial?.description}>{label}</span>
        {financial && <span className={styles.operational}>Estado operativo: {operational}</span>}
        {(table?.tableName ?? '') !== '' && (
          <span className={styles.operational}>
            {table?.tableName}{(table?.section ?? '') !== '' ? ` · ${table?.section ?? ''}` : ''}
          </span>
        )}
        {createdAt && (
          <div className={styles.date}>
            <span aria-hidden="true"><Icon icon="IconSimpleCalendar" size={17} /></span>
            <time dateTime={validCreatedAt?.toISOString()}>
              {formatOrderDate(createdAt)}
            </time>
          </div>
        )}
      </div>
    </header>
  )
}

export default React.memo(OrderHeader)
