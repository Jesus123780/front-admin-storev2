'use client'
import Link from 'next/link'
import {
 type TaxReportRow, useReportsExport, useStoreTaxProfile, useTaxReport 
} from 'npm-pkg-hook'
import {
  numberFormat,
  ReportDateRangePicker,
  type ReportDateRangeValue,
  Text
} from 'pkg-components'
import React, {
 useContext, useMemo, useState 
} from 'react'

import { useAccess } from '@/context/AccessContext'
import { Context } from '@/context/Context'

import { UNCLASSIFIED_PRODUCTS_HREF } from '../../configuration/general/taxSettings'
import styles from '../accounting/styles.module.css'
import cash from '../cash/styles.module.css'
import {
  conceptLabel,
  currentMonthRange,
  familyLabel,
  rateLabel,
  sortTaxRows,
  summarizeTaxReport,
  sumMoney,
  TAX_REPORT_ID,
  TAX_REPORT_TIME_ZONE,
  toYMD
} from './helpers'
import local from './styles.module.css'

type ExportFormat = 'XLSX' | 'CSV'

// R9.10: los montos llegan como Money (decimal en texto); se llevan a centavos exactos solo para mostrar.
// H11: un monto ausente o no parseable se muestra "—", nunca "0".
const money = (value: string | number | null | undefined): string => {
  const total = sumMoney([value])
  return total === null ? '—' : String(numberFormat(total) ?? '')
}

const createDefaultRange = (): ReportDateRangeValue => ({ ...currentMonthRange(), preset: 'thisMonth' })

/** Reporte fiscal del periodo: IVA/INC por tarifa, ventas − devoluciones (días civiles de Bogotá). */
export default function TaxesPage () {
  const { sendNotification } = useContext(Context)
  const { can } = useAccess()
  const canExport = can('reports', 'export')
  const [range, setRange] = useState<ReportDateRangeValue>(createDefaultRange)
  const from = toYMD(range.startDate)
  const to = toYMD(range.endDate)
  const rangeError = to < from ? 'La fecha final es anterior a la inicial.' : undefined

  const { profile } = useStoreTaxProfile()
  // D-1: el periodo fiscal son días civiles de Colombia (como el back y el exporte), no la zona del comercio.
  const { report, loading, error, refetch } = useTaxReport({ from, to, skip: rangeError !== undefined })
  const { submit, isSubmitting, isProcessing } = useReportsExport({ sendNotification, recentLimit: 1, autoDownload: true })

  const summary = useMemo(() => summarizeTaxReport(report), [report])
  const rows = useMemo<TaxReportRow[]>(() => sortTaxRows(report?.rows ?? []), [report])
  // H11: aviso explícito si algún monto mostrado no es parseable (se ve "—" en su celda).
  const invalidAmounts = useMemo(() => report !== null && report !== undefined && [
    summary.ivaNetTax, summary.incNetTax, summary.bagNetTax, summary.taxedBase, report.totals?.netBase, report.totals?.netTax,
    ...rows.flatMap(row => [row.salesBase, row.salesTax, row.refundBase, row.refundTax, row.netBase, row.netTax])
  ].some(value => sumMoney([value]) === null), [report, rows, summary])
  const exporting = Boolean(isSubmitting || isProcessing)

  const handleExport = (format: ExportFormat) => {
    if (rangeError || exporting) {return}
    void submit({ reportIds: [TAX_REPORT_ID], format, startDate: from, endDate: to, timezone: TAX_REPORT_TIME_ZONE })
  }

  return (
    <main className={cash.page}>
      <header className={cash.heading}>
        <div>
          <Text as='p' color='gray'>
            IVA e impuesto al consumo causados por tarifa. Los netos restan las devoluciones confirmadas en el periodo.
          </Text>
          <p className={styles.note} role='note' aria-label='Alcance del reporte'>
            <strong>Auxiliar de impuestos generados — no sustituye la declaración ni la facturación electrónica.</strong>{' '}
            No incluye: ventas anteriores al motor de impuestos, IVA descontable de compras, retenciones (en la fuente, IVA e ICA)
            ni documentos electrónicos DIAN.
          </p>
        </div>
        <Link href='/finance/accounting'>Ir a contabilidad</Link>
      </header>

      {profile?.taxEnabled === false && (
        <p className={cash.error} role='status'>
          Los impuestos están desactivados para esta tienda: las ventas nuevas no causan IVA ni INC.{' '}
          <Link href='/configuration/general'>Activarlos en la configuración</Link>
        </p>
      )}

      <section className={cash.card} aria-labelledby='tax-period-title'>
        <h2 id='tax-period-title'>Periodo</h2>
        <div className={styles.toolbar}>
          <div className={cash.ownStyles}>
            <ReportDateRangePicker label='' value={range} onChange={setRange} error={rangeError} />
            <small className={styles.muted}>Días en hora de Colombia (America/Bogota), igual que el exporte.</small>
          </div>
          {canExport && (
            <div className={cash.actions} role='group' aria-label='Exportar reporte de impuestos'>
              <button type='button' disabled={exporting || !!rangeError} onClick={() => handleExport('XLSX')}>
                {exporting ? 'Generando…' : 'Exportar Excel'}
              </button>
              <button type='button' disabled={exporting || !!rangeError} onClick={() => handleExport('CSV')}>
                Exportar CSV
              </button>
            </div>
          )}
        </div>
      </section>

      {error
        ? (
          <p className={cash.error} role='alert'>
            No fue posible cargar el reporte de impuestos. {error.message}{' '}
            <button type='button' onClick={() => { void refetch() }}>Reintentar</button>
          </p>
          )
        : !report
            ? <p className={styles.muted} role='status'>{loading ? 'Cargando reporte…' : 'Selecciona un periodo válido.'}</p>
            : (
              <>
                {invalidAmounts && (
                  <p className={cash.error} role='alert'>Hay montos inválidos en el reporte: se muestran como “—” y no se suman. Revisa los datos antes de declarar.</p>
                )}
                <section className={cash.metrics} aria-label='Resumen del periodo'>
                  <div><small>IVA generado neto</small><strong>{money(summary.ivaNetTax)}</strong></div>
                  <div><small>INC neto</small><strong>{money(summary.incNetTax)}</strong></div>
                  <div><small>Bolsas (DIAN 22)</small><strong>{money(summary.bagNetTax)}</strong></div>
                  <div><small>Base gravada</small><strong>{money(summary.taxedBase)}</strong></div>
                </section>

                <p className={styles.note} role='note' aria-label='Alcance del IVA generado neto'>
                  El IVA generado neto son las ventas menos las devoluciones: no es lo que debes pagar, porque no resta el IVA
                  descontable de compras ni de gastos. El de compras está en el reporte «IVA descontable en compras» del{' '}
                  <Link href='/analytics/export'>centro de reportes</Link>.
                </p>

                {report.unclassified
                  ? report.unclassified.lineCount > 0 && (
                    <p className={cash.error} role='status'>
                      {report.unclassified.saleCount === 1 ? '1 venta tiene' : `${report.unclassified.saleCount} ventas tienen`} productos
                      sin categoría de impuesto, por {money(report.unclassified.base)} de base sin restar devoluciones: se registraron sin
                      impuesto. Clasificarlos corrige las ventas nuevas, no las anteriores.{' '}
                      <Link href={UNCLASSIFIED_PRODUCTS_HREF}>Clasificar productos</Link>
                    </p>
                  )
                  : <p className={styles.note} role='note'>No se pudo comprobar si hay ventas de productos sin categoría de impuesto.</p>}

                {!report.refundsIncluded && (
                  <p className={styles.note} role='note'>
                    Las devoluciones de este periodo aún no se descuentan: los netos corresponden solo a ventas.
                  </p>
                )}

                <section className={cash.card} aria-labelledby='tax-rows-title'>
                  <h2 id='tax-rows-title'>Detalle por tarifa</h2>
                  {rows.length === 0
                    ? <p className={styles.empty}>No hay ventas ni devoluciones con impuestos en este periodo.</p>
                    : (
                      <div className={cash.tableWrap}>
                        <table className={styles.table}>
                          <thead>
                            <tr>
                              <th scope='col' rowSpan={2}>Tarifa</th>
                              <th scope='colgroup' colSpan={2} className={styles.num}>Ventas</th>
                              <th scope='colgroup' colSpan={2} className={styles.num}>Devoluciones</th>
                              <th scope='colgroup' colSpan={2} className={styles.num}>Neto</th>
                              <th scope='col' rowSpan={2} className={styles.num}>N.º ventas</th>
                            </tr>
                            <tr>
                              <th scope='col' className={styles.num}>Base</th>
                              <th scope='col' className={styles.num}>Impuesto</th>
                              <th scope='col' className={styles.num}>Base</th>
                              <th scope='col' className={styles.num}>Impuesto</th>
                              <th scope='col' className={styles.num}>Base</th>
                              <th scope='col' className={styles.num}>Impuesto</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map(row => (
                              <tr key={`${row.taxCode}|${row.kind}|${row.rate}`}>
                                <th scope='row'>
                                  {row.label}
                                  <small className={local.sub}>{familyLabel(row.family)} · {rateLabel(row, money)}</small>
                                </th>
                                <td className={styles.num}>{money(row.salesBase)}</td>
                                <td className={styles.num}>{money(row.salesTax)}</td>
                                <td className={styles.num}>{money(row.refundBase)}</td>
                                <td className={styles.num}>{money(row.refundTax)}</td>
                                <td className={styles.num}>{money(row.netBase)}</td>
                                <td className={styles.num}>{money(row.netTax)}</td>
                                <td className={styles.num}>{row.saleCount}</td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr>
                              <th scope='row' colSpan={5}>Total neto</th>
                              <td className={styles.num}>{money(report.totals.netBase)}</td>
                              <td className={styles.num}>{money(report.totals.netTax)}</td>
                              <td />
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                      )}
                  <ul className={local.legend}>
                    <li>El IVA de bienes exentos se declara con tarifa 0.</li>
                    <li>INC no es descontable.</li>
                  </ul>
                </section>

                {report.reconciliation && (
                  <section className={cash.card} aria-labelledby='tax-reconciliation-title'>
                    <h2 id='tax-reconciliation-title'>Conciliación con contabilidad</h2>
                    <p className={styles.muted}>
                      Impuesto neto del reporte frente al movimiento neto de la cuenta por pagar en el diario, mismos días (hora de Colombia).
                    </p>
                    <div className={cash.tableWrap}>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th scope='col'>Cuenta</th>
                            <th scope='col' className={styles.num}>Reporte</th>
                            <th scope='col' className={styles.num}>Diario</th>
                            <th scope='col' className={styles.num}>Diferencia</th>
                            <th scope='col' className={styles.num}>Cobradas en otro periodo</th>
                            <th scope='col' className={styles.num}>Sin explicar</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.reconciliation.lines.map(line => (
                            <tr key={line.concept}>
                              <th scope='row'>
                                {conceptLabel(line.concept)}
                                <small className={local.sub}>
                                  {line.accountCode ?? 'Sin cuenta'} · {line.families.map(familyLabel).join(' + ')}
                                </small>
                              </th>
                              <td className={styles.num}>{money(line.reportNetTax)}</td>
                              <td className={styles.num}>{money(line.ledgerNetTax)}</td>
                              <td className={styles.num}>{money(line.difference)}</td>
                              <td className={styles.num}>{line.timingAdjustment !== null && line.timingAdjustment !== undefined ? money(line.timingAdjustment) : '—'}</td>
                              <td className={styles.num}>{line.unexplainedDifference !== null && line.unexplainedDifference !== undefined ? money(line.unexplainedDifference) : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {report.reconciliation.warning && (
                      <p className={styles.note} role='note'>{report.reconciliation.warning}</p>
                    )}
                    {report.reconciliation.balanced
                      ? <p className={styles.muted} role='status'>El reporte cuadra con el diario.</p>
                      : <p className={cash.error} role='alert'>{report.reconciliation.explanation}</p>}
                  </section>
                )}
              </>
              )}
    </main>
  )
}
