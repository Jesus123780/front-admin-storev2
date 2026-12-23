'use client'

import { getDateFormatter, type ProductProfitability } from 'npm-pkg-hook'
import {
  FinancialMetricCard, FinancialMetricGroup, type FinancialMetricTone, LoaderSubItem, StatusTag, Text
} from 'pkg-components'
import Link from 'next/link'
import React from 'react'

import { PROFIT_VERDICT } from '@/components/ProfitVerdict/verdict'

import { moneyOrDash, PROFIT_FORMAT, percentOrDash } from './format'
import { type ProfitAction, type ProfitActionContext, profitInputs, recommendationActions } from './profitabilityActions'
import { COST_SOURCE_LABEL, reasonText, recommendationText } from './profitabilityCopy'
import styles from './styles.module.css'

interface ProductProfitabilityPanelProps {
  profitability: ProductProfitability | null
  loading: boolean
  /** La consulta falló: se muestra un mensaje para el usuario, nunca el error técnico. */
  failed?: boolean
  /** Producto y pantalla: con esto cada dato faltante y cada recomendación llevan a donde se resuelve. */
  actionContext?: ProfitActionContext
  /** Lleva al formulario ya abierto (edición): cierra el detalle y muestra el precio y el impuesto. */
  onEditForm?: () => void
}

/** Motivos que la lista «Qué falta» ya explica con su enlace: no se repiten en «Por qué» ni en recomendaciones. */
const MISSING_REASONS = new Set(['COST_UNKNOWN', 'PRICE_MISSING', 'TAX_UNDETERMINED'])
const MISSING_RECOMMENDATIONS = new Set(['REGISTER_COST', 'SET_PRICE', 'REVIEW_TAX', 'SET_TARGET_MARGIN'])

const ActionLinks: React.FC<{ actions: ProfitAction[], onEditForm?: () => void }> = ({ actions, onEditForm }) => {
  if (actions.length === 0) {return null}

  return (
    <span className={styles.actions}>
      {actions.map(action => ('href' in action
        ? <Link className={styles.actionLink} href={action.href} key={action.label}>{action.label} →</Link>
        : onEditForm
          ? <button className={styles.actionLink} key={action.label} onClick={onEditForm} type='button'>{action.label} →</button>
          : null))}
    </span>
  )
}

const toneOf = (value: number | null | undefined, low: boolean): FinancialMetricTone => {
  if (value === null || value === undefined) {return 'neutral'}
  if (value <= 0) {return 'danger'}

  return low ? 'warning' : 'positive'
}

const SEVERITY_LABEL = { CRITICAL: 'Crítico', WARNING: 'Atención', INFO: 'Nota' } as const

/**
 * Detalle de rentabilidad del producto: precio vigente contra costo vigente, resultado realizado del periodo
 * (mismos números que la tabla de rentabilidad del tablero), costo de reposición, motivos y recomendaciones.
 * @param root0 - Props.
 * @param root0.profitability - Diagnóstico del servidor.
 * @param root0.loading - Cargando.
 * @param root0.failed - La consulta falló.
 * @returns Panel.
 */
export const ProductProfitabilityPanel: React.FC<ProductProfitabilityPanelProps> = ({ profitability, loading, failed = false, actionContext, onEditForm }) => {
  if (loading && !profitability) {return <LoaderSubItem />}
  if (failed && !profitability) {return <Text as='p' color='gray-dark' size='sm'>No fue posible calcular la rentabilidad en este momento. Intenta de nuevo más tarde.</Text>}
  if (!profitability) {return <Text as='p' color='gray-dark' size='sm'>La rentabilidad estará disponible cuando cargue el producto.</Text>}

  const { unit, history, replacement, targetMarginPct } = profitability
  const verdict = PROFIT_VERDICT[profitability.verdict]
  const context = { targetMarginPct, supplierName: profitability.supplierName, priceIncludesTax: profitability.priceIncludesTax }
  const lowUnit = unit.verdict === 'LOW_MARGIN'
  const dates = getDateFormatter()
  const period = `${dates.formatDate(profitability.period.startAt, { fallback: '' })} – ${dates.formatDate(new Date(Date.parse(profitability.period.endAt) - 1).toISOString(), { fallback: '' })}`
  const inputs = actionContext ? profitInputs(profitability, actionContext) : []
  const missing = inputs.filter(input => !input.ok)
  const showMissing = missing.length > 0
  const reasons = profitability.reasons
    .filter(reason => !(showMissing && MISSING_REASONS.has(reason.code)))
    .map(reason => ({ ...reason, text: reasonText(reason, PROFIT_FORMAT, context) })).filter(item => item.text)
  const recommendations = profitability.recommendations
    .filter(item => !(showMissing && MISSING_RECOMMENDATIONS.has(item.code)))
    .map(item => ({ code: item.code, text: recommendationText(item, PROFIT_FORMAT, context), actions: actionContext ? recommendationActions(item.code, actionContext) : [] }))
    .filter(item => item.text)

  return (
    <div className={styles.panel}>
      <div className={styles.summary}>
        <StatusTag label={verdict.label} size='md' tone={verdict.tone} />
        {!showMissing && <Text color='gray-dark' size='sm'>{verdict.hint}</Text>}
        {!showMissing && targetMarginPct !== null && <Text color='gray-dark' size='xs'>{`Margen objetivo: ${PROFIT_FORMAT.percent(targetMarginPct)}`}</Text>}
      </div>

      {showMissing && (
        <section aria-label='Qué falta para calcular la rentabilidad' className={styles.missing}>
          <Text size='md' weight='bold'>Para saber si es rentable falta:</Text>
          <ul className={styles.checklist}>
            {inputs.map(input => (
              <li className={styles.check} data-ok={input.ok} key={input.key}>
                <span aria-hidden className={styles.checkMark}>{input.ok ? '✓' : '!'}</span>
                <span className={styles.checkBody}>
                  <Text size='sm' weight={input.ok ? 'normal' : 'bold'}>{input.label}{input.ok ? ' · listo' : ''}</Text>
                  {!input.ok && <Text color='gray-dark' size='xs'>{input.help}</Text>}
                  <ActionLinks actions={input.actions} onEditForm={onEditForm} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <FinancialMetricGroup kind='balance' scope='Precio y costo vigentes' scopeIcon='IconDollar' title='Por unidad'>
        <FinancialMetricCard
          description={unit.base === null
            ? 'Base sin impuestos no calculable'
            : `Base sin impuestos ${moneyOrDash(unit.base)}${profitability.taxLabel ? ` · ${profitability.taxLabel}` : ''}${profitability.priceIncludesTax === false ? ` · + impuesto al cobrar${unit.tax ? ` ${moneyOrDash(unit.tax)}` : ''}` : ''}`}
          icon='IconDollar'
          label='Precio de venta'
          value={moneyOrDash(unit.price)}
        />
        <FinancialMetricCard
          description={COST_SOURCE_LABEL[unit.costSource]}
          icon='IconInventory'
          info='Se toma, en orden: costo promedio del inventario, costo de lo vendido en el periodo y último costo del proveedor. Si no hay ninguno queda sin costo; nunca se asume cero.'
          label='Costo unitario'
          value={moneyOrDash(unit.cost)}
        />
        <FinancialMetricCard
          description='Base sin impuestos − costo'
          icon='IconWallet'
          info='Lo que te queda por unidad después de pagar el costo, sin contar el impuesto que recaudas para el Estado.'
          label='Utilidad por unidad'
          tone={toneOf(unit.profit, lowUnit)}
          value={moneyOrDash(unit.profit)}
        />
        <FinancialMetricCard
          description={`Markup ${percentOrDash(unit.markupPct)}`}
          info='Margen bruto = utilidad ÷ base sin impuestos. Markup = utilidad ÷ costo.'
          label='Margen'
          tone={toneOf(unit.marginPct, lowUnit)}
          value={percentOrDash(unit.marginPct)}
        />
        {replacement && (
          <FinancialMetricCard
            description={`Margen al reponer ${percentOrDash(replacement.marginPct)}`}
            icon='IconShopping'
            label={profitability.supplierName ? `Último costo de ${profitability.supplierName}` : 'Último costo del proveedor'}
            tone={replacement.verdict === 'LOSS' || replacement.verdict === 'BREAK_EVEN' ? 'danger' : 'warning'}
            value={moneyOrDash(replacement.cost)}
          />
        )}
      </FinancialMetricGroup>

      <FinancialMetricGroup kind='period' scope={`${period} · mismos números que la tabla de rentabilidad`} title='Realizado en el periodo'>
        {history && history.units > 0
          ? (
            <>
              <FinancialMetricCard description='Vendidas menos devueltas' label='Unidades' value={String(history.units)} />
              <FinancialMetricCard description='Ventas netas sin impuestos' label='Ingreso' value={moneyOrDash(history.revenueExTax)} />
              <FinancialMetricCard description='Costo de ventas neto' label='Costo' value={moneyOrDash(history.cost)} />
              <FinancialMetricCard
                description={`Margen ${percentOrDash(history.marginPct)}`}
                label='Utilidad bruta'
                tone={toneOf(history.profit, history.verdict === 'LOW_MARGIN')}
                value={moneyOrDash(history.profit)}
              />
            </>
            )
          : <Text color='gray-dark' size='sm'>Sin ventas en el periodo.</Text>}
      </FinancialMetricGroup>

      {!(showMissing && reasons.length === 0 && recommendations.length === 0) && (
      <div className={styles.columns}>
        <section aria-label='Por qué' className={styles.block}>
          <Text size='md' weight='bold'>Por qué</Text>
          {reasons.length === 0
            ? <Text color='gray-dark' size='sm'>El precio cubre el costo y deja utilidad.</Text>
            : (
              <ul className={styles.list}>
                {reasons.map(item => (
                  <li className={styles.item} data-severity={item.severity} key={item.code}>
                    <span className={styles.severity}>{SEVERITY_LABEL[item.severity]}</span>
                    <Text size='sm'>{item.text}</Text>
                  </li>
                ))}
              </ul>
              )}
        </section>
        {!(showMissing && recommendations.length === 0) && (
        <section aria-label='Recomendaciones' className={styles.block}>
          <Text size='md' weight='bold'>Recomendaciones</Text>
          {recommendations.length === 0
            ? <Text color='gray-dark' size='sm'>Sin acciones pendientes.</Text>
            : (
              <ol className={styles.list}>
                {recommendations.map(item => (
                  <li className={styles.item} key={item.code}>
                    <Text size='sm'>{item.text}</Text>
                    <ActionLinks actions={item.actions} onEditForm={onEditForm} />
                  </li>
                ))}
              </ol>
              )}
        </section>
        )}
      </div>
      )}
    </div>
  )
}
