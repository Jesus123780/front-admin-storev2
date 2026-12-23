'use client'

import {
  type ProductImportProfitStatus, type ProductImportRow, type ProductImportRowFilter, useProductImportMutations, useProductImportRows
} from 'npm-pkg-hook'
import {
  Button, formatNumber, StatusTag, Text
} from 'pkg-components'
import {
 useEffect, useMemo, useState 
} from 'react'

import {
  Money, NOT_COMPUTABLE, PAGE_SIZE, Pager, percentText, productsText, PROFIT_STATUS, StepFooter
} from './shared'
import type { WizardStepProps } from './steps'
import styles from './styles.module.css'

type StatusFilter = ProductImportProfitStatus | 'ALL'

const STATUS_ORDER: readonly ProductImportProfitStatus[] = ['LOSS', 'ZERO', 'BELOW_TARGET', 'OK', 'UNKNOWN']
const PROJECTION_NOTE = 'Proyección suponiendo que se venden todas las unidades al precio indicado, sin descuentos, devoluciones ni gastos operativos adicionales.'
const isUnknown = (row: ProductImportRow) => !row.profit || row.profit.status === 'UNKNOWN'
/** Motivo que da el servidor; si no lo trae, la causa general. */
const unknownReason = (row: ProductImportRow): string =>
  row.issues.filter(issue => ['salePrice', 'unitCost', 'taxCode', 'quantity'].includes(issue.field ?? '')).map(issue => issue.message).join(' ') ||
  'Falta el costo, el precio o el impuesto de este producto.'
const taxText = (row: ProductImportRow): string =>
  row.profit?.taxLabel ? `${row.profit.taxLabel}${row.profit.taxRate ? ` (${percentText(row.profit.taxRate)})` : ''}` : '—'

/** Solo para dibujar la barra: proporciones entre cifras del servidor. No produce ningún monto. */
const barShares = (row: ProductImportRow): { cost: number, profit: number, tax: number } | null => {
  const cost = Number(row.profit?.unitCost)
  const profit = Number(row.profit?.grossProfitUnit)
  const tax = Number(row.profit?.taxAmount ?? 0)
  if (![cost, profit, tax].every(Number.isFinite) || cost < 0 || tax < 0) {return null}
  const gain = Math.max(profit, 0)
  const total = cost + gain + tax
  return total > 0 ? { cost: (cost / total) * 100, profit: (gain / total) * 100, tax: (tax / total) * 100 } : null
}

const ProfitDetail = ({ row }: { row: ProductImportRow }) => {
  const profit = row.profit
  const shares = barShares(row)
  if (!profit || isUnknown(row)) {
    return (
      <section aria-label={`Detalle de ${row.name ?? 'producto'}`} className={styles.sectionCard}>
        <Text as='h4' weight='bold'>{row.name ?? 'Producto sin nombre'}</Text>
        <Text weight='bold'>{NOT_COMPUTABLE}</Text>
        <Text color='gray-dark' size='sm'>{unknownReason(row)}</Text>
      </section>
    )
  }
  return (
    <section aria-label={`Detalle de ${row.name ?? 'producto'}`} className={styles.sectionCard}>
      <div className={styles.inline}>
        <Text as='h4' weight='bold'>{row.name ?? 'Producto sin nombre'}</Text>
        <StatusTag label={PROFIT_STATUS[profit.status].label} size='sm' tone={PROFIT_STATUS[profit.status].tone} />
      </div>
      <dl className={styles.metrics}>
        <div className={`${styles.metric} ${styles.highlight}`}><dt>Utilidad bruta por unidad</dt><dd><Money value={profit.grossProfitUnit} /></dd></div>
        <div className={`${styles.metric} ${styles.highlight}`}><dt>Margen bruto</dt><dd>{percentText(profit.marginPercent)}</dd></div>
      </dl>
      {shares && (
        <>
          <div aria-label='Composición del precio: costo, utilidad bruta e impuesto' className={styles.stackedBar} role='img'>
            <span className={styles.barCost} style={{ width: `${shares.cost}%` }} />
            <span className={styles.barProfit} style={{ width: `${shares.profit}%` }} />
            <span className={styles.barTax} style={{ width: `${shares.tax}%` }} />
          </div>
          <ul className={styles.legend}>
            <li><span className={`${styles.swatch} ${styles.barCost}`} />Costo</li>
            <li><span className={`${styles.swatch} ${styles.barProfit}`} />Utilidad bruta</li>
            <li><span className={`${styles.swatch} ${styles.barTax}`} />Impuesto</li>
          </ul>
        </>
      )}
      <dl className={styles.detailList}>
        <dt>Precio de venta</dt><dd><Money value={profit.salePrice} /></dd>
        <dt>Impuesto incluido{profit.taxLabel ? ` · ${taxText(row)}` : ''}</dt><dd><Money value={profit.taxAmount} /></dd>
        <dt>Base de venta sin impuesto</dt><dd><Money value={profit.saleBase} /></dd>
        <dt>Costo unitario</dt><dd><Money value={profit.unitCost} /></dd>
        <dt>Inversión total</dt><dd><Money value={profit.investment} /></dd>
        <dt>Valor potencial de venta</dt><dd><Money value={profit.potentialSale} /></dd>
        <dt>Utilidad bruta potencial</dt><dd><Money value={profit.potentialProfit} /></dd>
      </dl>
      <Text color='gray-dark' size='sm'>{PROJECTION_NOTE}</Text>
    </section>
  )
}

/** Paso 5: inversión, utilidad y margen antes de confirmar. Todas las cifras vienen calculadas del servidor. */
export const ProfitStep = ({ jobId, summary, canEdit, onBack, onNext }: WizardStepProps) => {
  const mutations = useProductImportMutations()
  const [status, setStatus] = useState<StatusFilter>('ALL')
  const [page, setPage] = useState(0)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editingTarget, setEditingTarget] = useState(false)
  const [target, setTarget] = useState('')
  const [targetError, setTargetError] = useState('')

  const filter = useMemo<ProductImportRowFilter>(() => status === 'ALL' ? {} : { profitStatus: status }, [status])
  const list = useProductImportRows(jobId, filter, { limit: PAGE_SIZE, offset: page * PAGE_SIZE })
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE))
  useEffect(() => {
    if (!list.loading && !list.errorMessage && page > totalPages - 1) {setPage(totalPages - 1)}
  }, [list.loading, list.errorMessage, page, totalPages])
  const selected = list.items.find(row => row.id === selectedId) ?? null
  const selectStatus = (next: StatusFilter) => { setStatus(next); setPage(0); setSelectedId(null) }

  const saveTarget = async (percent: string | null) => {
    setTargetError('')
    const result = await mutations.setProductImportTargetMargin(percent)
    if (result.success) {setEditingTarget(false)} else {setTargetError(result.message || 'No se pudo guardar el margen objetivo.')}
  }
  const submitTarget = () => {
    const value = target.trim().replace(',', '.')
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(value) || Number(value) > 100) { setTargetError('Escribe un porcentaje entre 0 y 100.'); return }
    void saveTarget(value)
  }

  return (
    <div className={styles.panel}>
      {summary && (
        <dl className={styles.metrics}>
          <div className={styles.metric}><dt>Inversión en inventario</dt><dd><Money value={summary.investment} /></dd></div>
          <div className={styles.metric}><dt>Valor potencial de venta</dt><dd><Money value={summary.potentialSale} /></dd></div>
          <div className={styles.metric}><dt>Utilidad bruta potencial</dt><dd>{summary.potentialProfit === null ? NOT_COMPUTABLE : <Money value={summary.potentialProfit} />}</dd></div>
          <div className={styles.metric}><dt>Ganancia promedio</dt><dd>{summary.weightedMarginPercent === null ? NOT_COMPUTABLE : percentText(summary.weightedMarginPercent)}</dd></div>
          <div className={styles.metric}><dt>Productos con pérdida</dt><dd>{formatNumber(summary.lossRows)}</dd></div>
          <div className={styles.metric}><dt>Sin información suficiente</dt><dd>{formatNumber(summary.unknownProfitRows)}</dd></div>
        </dl>
      )}
      {summary && summary.purchases > 0 && (
        <Text color='gray-dark' size='sm'>En las compras, el costo es el que entra a tu inventario: incluye el IVA que no puedes descontar y deja por fuera el que sí.</Text>
      )}

      <div className={styles.sectionCard}>
        <div className={styles.inline}>
          <Text weight='bold'>Margen objetivo del comercio:</Text>
          <Text>{summary?.targetMarginPercent ? percentText(summary.targetMarginPercent) : 'Sin objetivo'}</Text>
          {canEdit && !editingTarget && (
            <Button type='button' onClick={() => { setTarget(summary?.targetMarginPercent ?? ''); setTargetError(''); setEditingTarget(true) }}>Cambiar</Button>
          )}
          {editingTarget && (
            <>
              <input aria-label='Margen objetivo en porcentaje' className={styles.textInput} inputMode='decimal' maxLength={6} value={target} onChange={event => setTarget(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') {submitTarget()} }} />
              <Button disabled={mutations.saving} primary type='button' onClick={submitTarget}>Guardar</Button>
              {summary?.targetMarginPercent && <Button disabled={mutations.saving} type='button' onClick={() => { void saveTarget(null) }}>Quitar objetivo</Button>}
              <Button type='button' onClick={() => setEditingTarget(false)}>Cancelar</Button>
            </>
          )}
        </div>
        <Text color='gray-dark' size='sm'>Los productos con margen menor aparecen como «Bajo el objetivo». El margen es la utilidad bruta sobre la base de venta sin impuesto.</Text>
        {targetError && <Text className={styles.cellError} role='alert' size='sm'>{targetError}</Text>}
      </div>

      <div className={styles.toolbar}>
        <div aria-label='Filtrar por rentabilidad' className={styles.chips} role='group'>
          <button aria-pressed={status === 'ALL'} className={styles.chip} type='button' onClick={() => selectStatus('ALL')}>Todos</button>
          {STATUS_ORDER.map(item => (
            <button aria-pressed={status === item} className={styles.chip} key={item} type='button' onClick={() => selectStatus(item)}>{PROFIT_STATUS[item].label}</button>
          ))}
        </div>
        <Text aria-live='polite' color='gray-dark' role='status' size='sm'>{list.loading ? 'Cargando…' : productsText(list.total)}</Text>
      </div>
      {list.errorMessage && <div className={styles.alert} role='alert'><Text>{list.errorMessage}</Text></div>}

      <div aria-busy={list.loading} className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className={styles.visuallyHidden}>Rentabilidad por producto. Elige un producto para ver su detalle.</caption>
          <thead>
            <tr>
              <th scope='col'>Producto</th>
              <th scope='col'>Categoría</th>
              <th scope='col'>Proveedor</th>
              <th className={styles.numeric} scope='col'>Stock actual</th>
              <th className={styles.numeric} scope='col'>Cantidad a ingresar</th>
              <th className={styles.numeric} scope='col'>Stock resultante</th>
              <th className={styles.numeric} scope='col'>Costo unitario</th>
              <th className={styles.numeric} scope='col'>Costo valorizado</th>
              <th className={styles.numeric} scope='col'>Precio de venta</th>
              <th scope='col'>Impuesto</th>
              <th className={styles.numeric} scope='col'>Base sin impuesto</th>
              <th className={styles.numeric} scope='col'>Utilidad por unidad</th>
              <th className={styles.numeric} scope='col'>Margen %</th>
              <th className={styles.numeric} scope='col'>Inversión</th>
              <th className={styles.numeric} scope='col'>Valor potencial</th>
            </tr>
          </thead>
          <tbody>
            {list.items.map(row => {
              const profit = row.profit
              const unknown = isUnknown(row)
              const tag = PROFIT_STATUS[profit?.status ?? 'UNKNOWN']
              return (
                <tr className={row.id === selectedId ? styles.rowSelected : undefined} key={row.id}>
                  <td>
                    <button aria-pressed={row.id === selectedId} className={styles.rowButton} type='button' onClick={() => setSelectedId(current => current === row.id ? null : row.id)}>
                      {row.name ?? 'Sin nombre'}
                    </button>
                    <div><StatusTag label={tag.label} size='sm' tone={tag.tone} /></div>
                    {unknown && <div className={styles.issue}>{unknownReason(row)}</div>}
                  </td>
                  <td>{row.category ?? '—'}</td>
                  <td>{row.supplier ?? '—'}</td>
                  <td className={styles.numeric}>{row.currentStock === null ? '—' : formatNumber(row.currentStock)}</td>
                  <td className={styles.numeric}>{row.quantity === null ? '—' : formatNumber(row.quantity)}</td>
                  <td className={styles.numeric}>{row.resultingStock === null ? '—' : formatNumber(row.resultingStock)}</td>
                  <td className={styles.numeric}><Money value={profit?.unitCost ?? row.unitCost} /></td>
                  <td className={styles.numeric}><Money value={profit?.valuedUnitCost} /></td>
                  <td className={styles.numeric}><Money value={profit?.salePrice ?? row.salePrice} /></td>
                  <td className={styles.nowrap}>{taxText(row)}</td>
                  <td className={styles.numeric}><Money value={profit?.saleBase} /></td>
                  <td className={`${styles.numeric} ${styles.nowrap}`}>{unknown ? NOT_COMPUTABLE : <Money value={profit?.grossProfitUnit} />}</td>
                  <td className={`${styles.numeric} ${styles.nowrap}`}>{unknown ? NOT_COMPUTABLE : percentText(profit?.marginPercent)}</td>
                  <td className={styles.numeric}><Money value={profit?.investment} /></td>
                  <td className={styles.numeric}><Money value={profit?.potentialSale} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!list.loading && list.items.length === 0 && <div className={styles.empty}>Ningún producto está en este estado.</div>}
      </div>
      <Pager loading={list.loading} page={page} total={list.total} onPage={next => { setPage(next); setSelectedId(null) }} />

      {selected && <ProfitDetail row={selected} />}

      {summary && summary.taxDistribution.length > 0 && (
        <section aria-label='Distribución de impuestos' className={styles.panel}>
          <Text as='h4' weight='bold'>Distribución de impuestos</Text>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope='col'>Impuesto</th>
                  <th className={styles.numeric} scope='col'>Productos</th>
                  <th className={styles.numeric} scope='col'>Base de venta</th>
                  <th className={styles.numeric} scope='col'>Impuesto</th>
                </tr>
              </thead>
              <tbody>
                {summary.taxDistribution.map(bucket => (
                  <tr key={bucket.taxCode ?? bucket.label}>
                    <td>{bucket.label}</td>
                    <td className={styles.numeric}>{formatNumber(bucket.rows)}</td>
                    <td className={styles.numeric}><Money value={bucket.saleBase} /></td>
                    <td className={styles.numeric}><Money value={bucket.taxAmount} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <Text color='gray-dark' size='sm'>{PROJECTION_NOTE}</Text>

      <StepFooter onBack={onBack} onNext={onNext} />
    </div>
  )
}
