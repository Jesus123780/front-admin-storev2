'use client'

import type { SupplierInvoiceTaxPreview } from 'npm-pkg-hook'
import { Icon } from 'pkg-components'

import { moneyGroup } from '../invoice-format'
import {
 type DraftRow, includedRows, lineBaseMinor, type TaxCalculation
} from './invoice-draft'
import styles from './wizard.module.css'

interface MerchandiseSummaryProps {
  rows: readonly DraftRow[]
  /** Vista previa del servidor (misma que usa la revisión); null si no hay permiso o faltan datos. */
  preview: SupplierInvoiceTaxPreview | null
  loading: boolean
  calculation: TaxCalculation
  /** Lo que falta para que el total sea definitivo, en lenguaje del comercio. */
  pendingReasons: readonly string[]
}

const isZero = (value: string | null | undefined) => !value || Number(value) === 0

/**
 * Resumen económico de las líneas incluidas. El subtotal se calcula al instante (precio × cantidad en centavos);
 * impuestos, su tratamiento y el total vienen de la vista previa del servidor, la misma regla del registro.
 * Con datos pendientes o impuestos inválidos el total se marca como provisional y se dice qué falta.
 * @param props
 * @returns Resumen o null si no hay líneas incluidas.
 */
export const MerchandiseSummary = ({ rows, preview, loading, calculation, pendingReasons }: MerchandiseSummaryProps) => {
  const selected = includedRows(rows)
  if (selected.length === 0) {return null}
  const units = selected.reduce((sum, row) => sum + row.qty, 0)
  const priced = selected.map(lineBaseMinor)
  const localSubtotal = priced.every(value => value !== null) ? priced.reduce<bigint>((sum, value) => sum + (value ?? BigInt(0)), BigInt(0)) : null
  // La vista previa puede ir un paso atrás mientras se escribe: el subtotal local manda para no mostrar cifras viejas.
  const subtotal = localSubtotal ?? (preview ? preview.subtotal : null)
  const money = moneyGroup([subtotal, preview?.tax, preview?.deductible, preview?.nonRecoverable, preview?.pendingTax, preview?.excludedTax, preview?.total])
  const missingTax = localSubtotal === null
    ? 'Al completar cantidades y costos'
    : { LOADING: 'Calculando…', READY: '—', ERROR: 'No se pudo calcular', UNAVAILABLE: 'Al registrar la factura' }[calculation]
  const provisional = pendingReasons.length > 0 || Boolean(preview?.provisional)
  const ready = !provisional && Boolean(preview) && !loading
  const updating = loading ? styles.updating : ''

  return (
    <section aria-busy={loading} aria-labelledby='merchandise-summary-title' className={styles.summary}>
      <div className={styles.summaryHead}>
        <span className={styles.summaryTitle} id='merchandise-summary-title'>Resumen</span>
        <span className={styles.muted}>{selected.length === 1 ? '1 producto' : `${selected.length} productos`} · {units === 1 ? '1 unidad' : `${units} unidades`}</span>
      </div>
      <dl className={styles.totalsList}>
        <div>
          <dt>Subtotal antes de impuestos</dt>
          <dd>{subtotal === null ? '—' : money(subtotal)}</dd>
        </div>
        <div className={updating}>
          <dt>Impuestos</dt>
          <dd>{preview ? money(preview.tax) : <span className={styles.muted}>{missingTax}</span>}</dd>
        </div>
        {preview && !isZero(preview.deductible) && (
          <div className={`${styles.sub} ${updating}`}>
            <dt>IVA que descuentas en tu declaración</dt>
            <dd>{money(preview.deductible)}</dd>
          </div>
        )}
        {preview && !isZero(preview.nonRecoverable) && (
          <div className={`${styles.sub} ${updating}`}>
            <dt>Impuesto que se suma al costo</dt>
            <dd>{money(preview.nonRecoverable)}</dd>
          </div>
        )}
        {preview && !isZero(preview.pendingTax) && (
          <div className={`${styles.sub} ${styles.subPending} ${updating}`}>
            <dt>Por definir: falta indicar cómo lo vendes</dt>
            <dd>{money(preview.pendingTax)}</dd>
          </div>
        )}
        {preview && !isZero(preview.excludedTax) && (
          <div className={`${styles.excluded} ${updating}`}>
            <dt>Impuestos que no corresponden <span className={styles.muted}>(no se suman)</span></dt>
            <dd><s>{money(preview.excludedTax)}</s></dd>
          </div>
        )}
        <div className={`${styles.grand} ${updating}`}>
          <dt>
            Total de la factura
            {provisional && <span className={styles.provisionalTag}>Provisional</span>}
          </dt>
          <dd>{preview ? money(preview.total) : '—'}</dd>
        </div>
      </dl>
      {provisional && pendingReasons.length > 0 && (
        <div className={styles.summaryPending}>
          <span>Para obtener el total definitivo:</span>
          <ul>{pendingReasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
        </div>
      )}
      {ready && (
        <p className={styles.summaryReady}><Icon color='currentColor' icon='IconSuccess' size={14} />Todo listo. Al continuar revisas la factura antes de registrarla.</p>
      )}
    </section>
  )
}
