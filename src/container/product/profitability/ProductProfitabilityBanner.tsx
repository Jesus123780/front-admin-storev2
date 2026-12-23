'use client'

import { useProductProfitability } from 'npm-pkg-hook'
import {
  AlertInfo, AwesomeModal, Button, StatusTag
} from 'pkg-components'
import React, { useState } from 'react'

import { PROFIT_VERDICT } from '@/components/ProfitVerdict/verdict'
import { useAccess } from '@/context/AccessContext'

import { PROFIT_FORMAT } from './format'
import { ProductProfitabilityAlert } from './ProductProfitabilityAlert'
import { ProductProfitabilityPanel } from './ProductProfitabilityPanel'
import { ProductProfitabilityStock } from './ProductProfitabilityStock'
import { ProductProfitabilityTrend } from './ProductProfitabilityTrend'
import { profitInputs } from './profitabilityActions'
import styles from './styles.module.css'

interface ProductProfitabilityBannerProps {
  productId: string | null
  /** Nombre del producto: filtra la valoración del inventario al abrirla desde aquí. */
  productName?: string | null
  /** El producto controla existencias (muestra el kardex en el detalle). */
  stockManaged: boolean
}

/**
 * Estado de rentabilidad para pantallas del producto que no tienen la pestaña Rentabilidad (p. ej. la edición):
 * alerta si no es rentable, aviso positivo si lo es, y por qué no se puede calcular si faltan datos. El detalle
 * (motivos, recomendaciones, tendencia y kardex) se abre en un modal con los mismos componentes de la vista.
 * Sin permiso de finanzas no consulta ni muestra nada.
 * @param root0 - Props.
 * @param root0.productId - Producto.
 * @param root0.stockManaged - Controla existencias.
 * @returns Banner o null.
 */
export const ProductProfitabilityBanner: React.FC<ProductProfitabilityBannerProps> = ({ productId, productName, stockManaged }) => {
  const { can } = useAccess()
  const canReadFinance = can('finance', 'read')
  const [open, setOpen] = useState(false)
  const [profitability, { loading, error }] = useProductProfitability(productId, { skip: !canReadFinance })
  if (!canReadFinance || !productId || (!profitability && !error)) {return null}

  const actionContext = { productId, productName, stockManaged, inEditForm: true }
  const showDetail = () => { setOpen(true) }
  // Precio e impuesto están en este mismo formulario: se cierra el detalle y se sube al inicio del formulario.
  const goToForm = () => { setOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const detailButton = (label: string) => <Button fontSize='13px' iconName='IconInfo' iconPosition='left' onClick={showDetail} padding='4px 12px'>{label}</Button>
  let banner: React.ReactNode
  if (error || !profitability) {
    banner = <AlertInfo message='No fue posible calcular la rentabilidad de este producto.' role='status' size='sm' type='info' />
  } else if (profitability.alert) {
    banner = <ProductProfitabilityAlert onShowDetail={showDetail} profitability={profitability} />
  } else if (profitability.verdict === 'UNKNOWN') {
    const missing = profitInputs(profitability, actionContext).filter(input => !input.ok).map(input => input.label.toLowerCase())
    const message = missing.length > 0 ? `Falta: ${missing.join(', ')}. Te mostramos dónde registrarlo.` : 'Faltan datos para calcularla.'
    banner = <AlertInfo actions={detailButton('Ver qué falta')} message={message} role='status' size='sm' title='Aún no se puede saber si este producto es rentable' type='info' />
  } else {
    const margin = profitability.unit.marginPct ?? profitability.history?.marginPct ?? null
    banner = (
      <AlertInfo
        actions={detailButton('Ver rentabilidad')}
        icon={<StatusTag label={PROFIT_VERDICT[profitability.verdict].label} size='sm' tone={PROFIT_VERDICT[profitability.verdict].tone} />}
        message={margin === null ? PROFIT_VERDICT[profitability.verdict].hint : `Margen bruto ${PROFIT_FORMAT.percent(margin)}. ${PROFIT_VERDICT[profitability.verdict].hint}`}
        role='status'
        size='sm'
        title='Este producto es rentable'
        type='info'
      />
    )
  }

  return (
    <div className={styles.banner}>
      {banner}
      <AwesomeModal footer={false} header onCancel={() => { setOpen(false) }} onHide={() => { setOpen(false) }} padding='var(--spacing-2xl)' show={open} size='large' title='Rentabilidad del producto'>
        <div className={styles.panel}>
          <ProductProfitabilityPanel actionContext={actionContext} failed={Boolean(error)} loading={loading} onEditForm={goToForm} profitability={profitability} />
          <ProductProfitabilityTrend productId={productId} />
          <ProductProfitabilityStock productId={productId} profitability={profitability} stockManaged={stockManaged} />
        </div>
      </AwesomeModal>
    </div>
  )
}
