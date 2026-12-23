'use client'

import Image from 'next/image'
import { useTopProducts, useTopProductsMovements } from 'npm-pkg-hook'
import {
  getGlobalStyle,
  Icon,
  numberFormat,
  Text
} from 'pkg-components'
import PropTypes from 'prop-types'
import { useState } from 'react'

import { storeImageUrl } from '@/utils/images/storeImageUrl'

import { formatCurrency } from '../dashboard/utils/format'
import styles from './styles.module.css'

const RANK_CLASSES = [
  styles.rankFirst,
  styles.rankSecond,
  styles.rankThird
]

const NUMBER_FORMAT_OPTIONS = {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
  style: 'decimal'
}

const ProductThumbnail = ({ image }) => {
  const [failed, setFailed] = useState(false)
  const source = typeof image === 'string' ? image.trim() : ''
  const src = /^(?:https?:|data:|blob:|\/)/i.test(source) ? source : storeImageUrl(source)

  return (
    <span aria-hidden='true' className={styles.thumb}>
      {src && !failed && src !== '/images/DEFAULTBANNER.png'
        ? (
          <Image
            alt=''
            className={styles.thumbImg}
            height={48}
            onError={() => setFailed(true)}
            src={src}
            unoptimized
            width={48}
          />
          )
        : <Icon color='currentColor' icon='IconBox' size={20} />}
    </span>
  )
}

ProductThumbnail.propTypes = { image: PropTypes.string }

/**
 * Best-selling products widget.
 *
 * When a `filter` is supplied it uses real completed-sales data (units sold and
 * revenue) via `useTopProducts`. Without a filter it preserves the original
 * inventory behavior, ranking by outgoing stock movements via
 * `useTopProductsMovements`, so existing usages keep working unchanged.
 *
 * @param {object} props - Component props.
 * @param {string} [props.className] - Optional wrapper class.
 * @param {object} [props.filter] - DashboardFilterInput. Enables sales mode.
 * @param {('units'|'revenue')} [props.sortBy] - Ranking criterion in sales mode.
 * @param {string} [props.currency] - ISO currency code for revenue display.
 * @returns The top products ranking.
 */
export const TopProductsList = ({ className = '', filter = null, sortBy = 'units', currency }) => {
  const salesMode = Boolean(filter)

  // Hooks must be called unconditionally; only the active result is consumed.
  const salesFilter = salesMode ? { ...filter, sortBy } : {}
  const [salesData, salesState] = useTopProducts(salesMode ? salesFilter : {})
  const [movementsData, movementsState] = useTopProductsMovements()

  const loading = salesMode ? salesState.loading : movementsState.loading
  const error = salesMode ? salesState.error : movementsState.error
  const rawProducts = salesMode ? salesData : movementsData
  const products = Array.isArray(rawProducts) ? rawProducts : []

  const renderEmptyState = () => (
    <div className={styles.stateBox}>
      <Icon color={getGlobalStyle('--color-icons-gray-light')} icon='IconSales' size={32} />
      <Text as='p' className={styles.stateText} size='md'>
        Aún no hay ventas registradas para generar un ranking.
      </Text>
    </div>
  )

  const renderErrorState = () => (
    <div className={styles.stateBox} role='alert'>
      <Icon color={getGlobalStyle('--color-icons-error')} icon='IconError' size={32} />
      <Text as='p' className={styles.stateText} size='md'>
        No pudimos cargar el ranking. Intenta nuevamente más tarde.
      </Text>
    </div>
  )

  const renderProduct = (product, index) => {
    const {
      idProduct,
      productName,
      totalMovements,
      unitsSold,
      revenue,
      image
    } = product || {}

    const rank = index + 1
    const rankClass = RANK_CLASSES[index] ?? styles.rankDefault

    const units = Number(salesMode ? unitsSold : totalMovements)
    const safeUnits = Number.isFinite(units) ? units : 0
    const formattedUnits = numberFormat(safeUnits, NUMBER_FORMAT_OPTIONS)
    const primaryValue = salesMode
      ? formatCurrency(revenue ?? 0, { currency })
      : formattedUnits
    const name = productName || 'Producto sin nombre'

    return (
      <li className={styles.product} key={idProduct ?? `product-${index}`}>
        <span aria-label={`Posición ${rank}`} className={`${styles.rankBadge} ${rankClass}`}>
          {rank}
        </span>
        <ProductThumbnail image={image} key={image} />
        <div className={styles.details}>
          <Text as='span' className={styles.productName} lineClamp={2} size='md' title={name} weight={600}>
            {name}
          </Text>
          {salesMode && (
            <Text as='span' className={styles.salesLabel} size='sm'>
              {formattedUnits} uds vendidas
            </Text>
          )}
        </div>
        <Text as='span' className={styles.salesValue} size='lg' weight={600}>
          {primaryValue}
          {!salesMode && <span className={styles.unitLabel}> unidades</span>}
        </Text>
      </li>
    )
  }

  return (
    <section
      aria-busy={loading}
      aria-label='Productos más vendidos'
      className={`${styles.wrapper} ${className}`.trim()}
    >
      <header className={styles.header}>
        <Text as='h2' className={styles.title} size='lg' weight={600}>
          Productos destacados
        </Text>
        <Text as='p' className={styles.subtitle} size='sm'>
          {salesMode
            ? (sortBy === 'revenue' ? 'Productos con mayores ingresos' : 'Ranking por unidades vendidas')
            : 'Ranking por unidades despachadas (salidas de inventario)'}
        </Text>
      </header>

      {error && renderErrorState()}
      {!error && products.length === 0 && renderEmptyState()}
      {!error && products.length > 0 && (
        <ol className={styles.ranking}>
          {products.map(renderProduct)}
        </ol>
      )}
    </section>
  )
}

TopProductsList.propTypes = {
  className: PropTypes.string,
  filter: PropTypes.object,
  sortBy: PropTypes.oneOf(['units', 'revenue']),
  currency: PropTypes.string
}
