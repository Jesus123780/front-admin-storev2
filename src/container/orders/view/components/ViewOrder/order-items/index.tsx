'use client'
import { mapProductLines } from 'npm-pkg-hook'
import {
 getNumberCurrency, type OrderProductLine, OrderProductList 
} from 'pkg-components'
import {
 memo, useCallback, useMemo 
} from 'react'

import { useCatalogReference } from '../../../../catalog-reference/useCatalogReference'
import type { SaleFinancials } from '../../types/order'
import { getVerifiedLines, validQuantity } from '../helpers/order-financials'
import type { OrderItemCart } from './order-item.types'
import styles from './order-items.module.css'

/**
 * Sale products. Presentation lives in `pkg-components` (`OrderProductList`) and the mapping in
 * `npm-pkg-hook` (`mapProductLines`), shared with the recent-orders cards.
 */
const OrderItems = memo(function OrderItems ({ items, financials }: { items?: (OrderItemCart | null)[] | null, financials?: SaleFinancials | null }) {
  const catalog = useCatalogReference()
  const rows = useMemo(() => (items ?? []).filter((item): item is OrderItemCart => item !== null && item !== undefined), [items])
  const counts = rows.map(item => validQuantity(item.cantProducts))
  const count = counts.some(value => value === null) ? null : counts.reduce<number>((sum, value) => sum + (value ?? 0), 0)
  const products = useMemo(() => mapProductLines(rows as Parameters<typeof mapProductLines>[0], {
    verifiedLines: Array.from(getVerifiedLines(financials).values()) as unknown as NonNullable<Parameters<typeof mapProductLines>[1]>['verifiedLines']
  }), [rows, financials])
  const openProduct = useCallback((productId: string, line: OrderProductLine) => {
    void catalog.openProduct(productId, {
      name: line.name, reference: line.reference, image: line.image, unitPrice: line.unitPrice, originalUnitPrice: line.originalUnitPrice, catalogState: line.catalogState, description: line.description, barcode: line.barcode, quantity: line.quantity
    })
  }, [catalog])
  const openExtra = catalog.openExtra

  return (
    <section className={styles.container} aria-label='Productos de la orden'>
      <header className={styles.header}>
        <div className={styles.heading}>
          <h2 className={styles.title}>Productos</h2>
          <p className={styles.subtitle}>Importes de la venta y complementos seleccionados</p>
        </div>
        <span className={styles.counter}>{count === null ? `${rows.length} artículos` : `${count} ${count === 1 ? 'unidad' : 'unidades'}`}</span>
      </header>
      <OrderProductList products={products} currency={getNumberCurrency()} variant='detailed'
        emptyMessage='No hay productos registrados en esta orden.' onOpenProduct={openProduct} onOpenExtra={openExtra} onOpenOption={catalog.openOption} />
      {catalog.dialog}
    </section>
  )
})
export default OrderItems
