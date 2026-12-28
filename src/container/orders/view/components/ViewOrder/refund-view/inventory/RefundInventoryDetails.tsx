'use client'

import { Icon, StatusTag } from 'pkg-components'
import React from 'react'

import type { RefundOrderSummaryView } from '../OrderRefundView'
import { lineStatus } from './inventoryStatus'
import { InventoryTable } from './InventoryTable'
import styles from './RefundInventory.module.css'

type Props = {
  summary?: RefundOrderSummaryView | null
  /** Muestra filas esqueleto con la estructura de la tabla mientras llega la consulta. */
  loading?: boolean
  /** Reemplazada por una corrección: las unidades se revirtieron, el cliente no las devolvió. */
  corrected?: boolean
}

/**
 * Devoluciones e inventario: auditoría de reintegros contra el kardex. No genera movimientos,
 * solo los compara. Plegada por defecto; abierta desde el inicio si hay diferencias.
 */
export const RefundInventoryDetails = React.memo(function RefundInventoryDetails({ summary, loading = false, corrected = false }: Props) {
  const headingId = React.useId()
  const bodyId = React.useId()
  const [open, setOpen] = React.useState(summary?.kardexVerified === false)
  React.useEffect(() => { if (summary?.kardexVerified === false) {setOpen(true)} }, [summary?.kardexVerified])
  // La tabla se monta al abrir por primera vez y se conserva para que el cierre se anime.
  const [mounted, setMounted] = React.useState(open)
  React.useEffect(() => { if (open) {setMounted(true)} }, [open])

  const counts = React.useMemo(() => {
    const result = { returned: 0, sold: 0, pending: 0, notRequired: 0, exceptions: 0 }
    for (const line of summary?.lines ?? []) {
      result.returned += line.returnedQuantity
      result.sold += line.soldQuantity
      result.pending += line.reservedQuantity
      const status = lineStatus(line, summary?.kardexVerified ?? true)
      if (status === 'not-required') {result.notRequired += 1}
      if (status === 'review' || status === 'discrepancy') {result.exceptions += 1}
    }
    return result
  }, [summary])

  if (!loading && (!summary || summary.commercialStatus === 'NOT_REFUNDED')) {return null}

  const verified = summary?.kardexVerified ?? true
  const lines = summary?.lines ?? []
  const unitsShare = counts.sold > 0 ? Math.min(100, (counts.returned / counts.sold) * 100) : 0

  return (
    <section className={styles.card} aria-labelledby={headingId} data-open={open} data-verified={verified}>
      <button
        type="button"
        className={styles.header}
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => { setOpen(current => !current) }}
      >
        <span className={styles.headerIcon} aria-hidden="true"><Icon icon="IconBoxes" size={16} color="currentColor" /></span>
        <span className={styles.headerCopy}>
          <span id={headingId} className={styles.title}>{corrected ? 'Corrección e inventario' : 'Devoluciones e inventario'}</span>
          <span className={styles.subtitle}>Reintegros al inventario comparados con el kardex.</span>
        </span>
        <span className={styles.headerMeta}>
          {!loading && (
            <span className={styles.units} title={corrected ? 'Unidades revertidas sobre las vendidas' : 'Unidades devueltas sobre las vendidas'}>
              <strong>{counts.returned}</strong> de {counts.sold} {corrected ? 'revertidas' : 'devueltas'}
              {/* Progreso solo cuando la devolución es parcial: en 0 o 100 % no aporta. */}
              {unitsShare > 0 && unitsShare < 100 && (
                <span className={styles.unitsTrack} aria-hidden="true">
                  <span className={styles.unitsFill} style={{ '--share': `${unitsShare}%` } as React.CSSProperties} />
                </span>
              )}
            </span>
          )}
          {!loading && (
            <StatusTag size="sm" tone={verified ? 'success' : 'failed'} label={verified ? 'Kardex verificado' : 'Revisar kardex'} />
          )}
          <span className={styles.headerChevron} data-open={open} aria-hidden="true"><Icon icon="IconArrowBottom" size={12} color="currentColor" /></span>
        </span>
      </button>

      <div id={bodyId} className={styles.body} data-open={open} inert={!open} aria-hidden={!open}>
        <div className={styles.bodyInner}>
          {/* Resultado general en una línea; las excepciones se cuentan, no se repiten por fila. */}
          {!loading && (
            <p className={styles.overview} data-tone={counts.exceptions > 0 || !verified ? 'alert' : 'ok'} role={verified ? undefined : 'alert'}>
              <Icon icon={counts.exceptions > 0 || !verified ? 'IconWarning' : 'IconMiniCheck'} size={14} />
              <span>
                {!verified
                  ? 'Se detectaron diferencias en la auditoría. No hagas ajustes manuales sin revisar el movimiento original.'
                  : counts.exceptions > 0
                    ? `${counts.exceptions} ${counts.exceptions === 1 ? 'producto requiere' : 'productos requieren'} revisión.`
                    : 'Todos los movimientos coinciden con el kardex.'}
                {counts.notRequired > 0 && ` ${counts.notRequired} sin reintegro requerido.`}
                {counts.pending > 0 && ` ${counts.pending} ${counts.pending === 1 ? 'unidad pendiente' : 'unidades pendientes'} de confirmar.`}
              </span>
            </p>
          )}

          {loading || lines.length > 0
            ? mounted && <InventoryTable corrected={corrected} lines={lines} kardexVerified={verified} loading={loading} />
            : <p className={styles.empty}>No hay líneas de inventario disponibles en esta consulta.</p>}

          {(summary?.stockIssues.length ?? 0) > 0 && (
            <details className={styles.diagnostics}>
              <summary>Ver incidencias de inventario ({summary?.stockIssues.length})</summary>
              <ul>{summary?.stockIssues.map((issue, index) => <li key={`${issue}-${index}`}>{issue}</li>)}</ul>
            </details>
          )}

          <p className={styles.finePrint}>
            «Registrado» son los movimientos RESTOCK de la {corrected ? 'corrección' : 'devolución'}. «Stock actual» puede variar por ventas y ajustes
            posteriores; no es la cantidad {corrected ? 'revertida' : 'devuelta'}.
          </p>
        </div>
      </div>
    </section>
  )
})
