'use client'

import type { ProductProfitability } from 'npm-pkg-hook'
import {
 Button, Icon, Text 
} from 'pkg-components'
import React from 'react'

import { isUnprofitable } from '@/components/ProfitVerdict/verdict'

import { PROFIT_FORMAT } from './format'
import {
 alertMetrics, alertTitle, headlineReason, reasonText, recommendationText 
} from './profitabilityCopy'
import styles from './styles.module.css'

interface ProductProfitabilityAlertProps {
  profitability: ProductProfitability | null
  /** Abre el detalle (pestaña Rentabilidad). */
  onShowDetail: () => void
  className?: string
}

/**
 * Alerta del encabezado del producto cuando el motor de rentabilidad lo marca como no rentable. Tres niveles: qué
 * pasa (título), cuánto (las cifras del motivo principal y de la primera recomendación) y el acceso al análisis.
 * Sin cifras disponibles muestra la explicación en texto. No aparece si el producto es rentable o faltan datos.
 * @param root0 - Props.
 * @param root0.profitability - Diagnóstico del servidor.
 * @param root0.onShowDetail - Abre el detalle.
 * @param root0.className - Clase adicional.
 * @returns Alerta o null.
 */
export const ProductProfitabilityAlert: React.FC<ProductProfitabilityAlertProps> = ({ profitability, onShowDetail, className }) => {
  if (!profitability?.alert) {return null}
  const current = isUnprofitable(profitability.verdict)
  const reason = headlineReason(profitability)
  const recommendation = profitability.recommendations.find(item => item.code !== 'SET_TARGET_MARGIN') ?? null
  const context = { targetMarginPct: profitability.targetMarginPct, supplierName: profitability.supplierName, priceIncludesTax: profitability.priceIncludesTax }
  const metrics = alertMetrics(reason, recommendation, PROFIT_FORMAT, context)
  const why = reason ? reasonText(reason, PROFIT_FORMAT, context) : ''
  const next = recommendation ? recommendationText(recommendation, PROFIT_FORMAT, context) : ''
  const explanation = [why, next].filter(Boolean).join(' ')
  const severe = profitability.verdict === 'LOSS' || profitability.verdict === 'BREAK_EVEN'

  return (
    <section
      aria-label='Rentabilidad del producto'
      className={[styles.alert, className].filter(Boolean).join(' ')}
      data-type={severe ? 'error' : 'warning'}
      role='alert'
    >
      <span aria-hidden='true' className={styles.alertIcon}>
        <Icon color='currentColor' icon='IconWarning' size={18} />
      </span>
      <div className={styles.alertBody}>
        <Text as='h3' className={styles.alertTitle} title={explanation}>{alertTitle(profitability.verdict, current)}</Text>
        {metrics.length === 0 && explanation !== '' && <Text as='p' className={styles.alertText}>{explanation}</Text>}
      </div>
      {metrics.length > 0 && (
        <dl className={styles.alertMetrics}>
          {metrics.map(metric => (
            <div className={styles.alertMetric} data-tone={metric.tone} key={metric.label}>
              <dt>{metric.label}</dt>
              <dd>
                {metric.value}
                {metric.note ? <small>{metric.note}</small> : null}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <Button
        borderRadius='10px'
        className={styles.alertAction}
        fontSize='13px'
        iconName='IconArrowRight'
        iconPosition='right'
        iconSize={14}
        neutral
        onClick={onShowDetail}
        padding='0 12px'
        styles={{ justifyContent: 'center' }}
      >
        Ver análisis y recomendaciones
      </Button>
    </section>
  )
}
