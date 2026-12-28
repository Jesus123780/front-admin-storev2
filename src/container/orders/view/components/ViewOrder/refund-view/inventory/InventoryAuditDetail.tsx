'use client'

import { Icon, StatusTag } from 'pkg-components'
import React from 'react'

import type { RefundLineView } from '../OrderRefundView'
import {
  evidenceStatus, noRestockReason, STATUS_VIEW, stockText
} from './inventoryStatus'
import styles from './RefundInventory.module.css'

type EvidenceRow = {
  key: string
  name: string
  main: boolean
  sold: number
  expected: number
  actual: number
  stock: string
  stockUnknown: boolean
  status: ReturnType<typeof evidenceStatus>
  reason: string | null
}

/**
 * Detalle de auditoría de una línea: producto principal y complementos con vendida, reintegro
 * esperado, registrado, stock actual y validación. Solo se monta al expandir la fila.
 */
export const InventoryAuditDetail = ({ line, kardexVerified, corrected = false }: { line: RefundLineView, kardexVerified: boolean, corrected?: boolean }) => {
  const rows: EvidenceRow[] = [
    {
      key: 'main',
      name: line.productName,
      main: true,
      sold: line.soldQuantity,
      expected: line.expectedRestockedQuantity,
      actual: line.restockedQuantity,
      stock: stockText(line),
      stockUnknown: stockText(line) === '—',
      status: evidenceStatus(line, kardexVerified),
      reason: noRestockReason(line)
    },
    ...line.extras.map(extra => ({
      key: extra.catalogId,
      name: extra.name,
      main: false,
      sold: extra.soldQuantity,
      expected: extra.expectedRestockedQuantity,
      actual: extra.restockedQuantity,
      stock: stockText(extra),
      stockUnknown: stockText(extra) === '—',
      status: evidenceStatus(extra, kardexVerified),
      reason: noRestockReason(extra)
    }))
  ]

  return (
    <div className={styles.detail}>
      {/* Cantidades de la línea: en anchos estrechos sus columnas se ocultan y quedan aquí. */}
      <p className={styles.detailSummary}>
        <span>Vendidas <strong>{line.soldQuantity}</strong></span>
        <span>{corrected ? 'Revertidas' : 'Devueltas'} <strong>{line.returnedQuantity}</strong></span>
        {line.reservedQuantity > 0 && <span className={styles.pendingText}>Pendientes <strong>{line.reservedQuantity}</strong></span>}
        <span>Restantes <strong>{line.remainingQuantity}</strong></span>
      </p>

      <div className={styles.audit} role="table" aria-label={`Auditoría de inventario de ${line.productName}`}>
        <div className={`${styles.auditRow} ${styles.auditHead}`} role="row">
          <span role="columnheader">Elemento</span>
          <span role="columnheader" className={styles.num}>Vendida</span>
          <span role="columnheader" className={styles.num}>Esperado</span>
          <span role="columnheader" className={styles.num}>Registrado</span>
          <span role="columnheader" className={styles.num}>Stock actual</span>
          <span role="columnheader">Validación</span>
        </div>
        {rows.map(row => {
          const view = STATUS_VIEW[row.status]
          return (
            <div className={styles.auditRow} role="row" key={row.key} data-main={row.main} data-status={row.status}>
              <span role="cell" className={styles.auditName}>
                <span className={styles.auditIcon} aria-hidden="true">
                  <Icon icon={row.main ? 'IconBox' : 'IconArrowRight'} size={row.main ? 14 : 12} color='currentColor' />
                </span>
                <span className={styles.auditNameText}>
                  {row.main ? 'Producto principal' : row.name}
                  {row.reason && <span className={styles.auditReason}>{row.reason}</span>}
                </span>
              </span>
              <span role="cell" className={styles.num} data-label="Vendida">{row.sold}</span>
              <span role="cell" className={styles.num} data-label="Esperado">{row.expected}</span>
              <span role="cell" className={styles.num} data-label="Registrado" data-mismatch={row.expected !== row.actual}>{row.actual}</span>
              <span role="cell" className={styles.num} data-label="Stock actual" title={row.stockUnknown ? 'Stock actual desconocido' : undefined}>{row.stock}</span>
              <span role="cell" className={styles.auditStatus}>
                <StatusTag size="sm" tone={view.tone} label={view.label} />
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
