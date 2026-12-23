'use client'

import { type ProductProfitability, useProductInventory } from 'npm-pkg-hook'
import { Text } from 'pkg-components'
import React from 'react'

import { RecentStockMovements } from '../insights/RecentStockMovements'
import { moneyOrDash } from './format'
import styles from './styles.module.css'

/**
 * Último costo del proveedor según el diagnóstico (sin consultas nuevas): costo de reposición si supera el
 * costo vigente, o el costo vigente cuando sale del último costo del proveedor.
 * @param profitability - Diagnóstico del servidor.
 * @returns Línea para el usuario, o null sin diagnóstico.
 */
export const supplierCostLine = (profitability: ProductProfitability | null): string | null => {
  if (!profitability) {return null}
  const { replacement, unit, supplierName } = profitability
  const supplier = supplierName ? `de ${supplierName}` : 'del proveedor'

  if (replacement) {return `Último costo ${supplier}: ${moneyOrDash(replacement.cost)}, mayor que el costo vigente (${moneyOrDash(unit.cost)}).`}
  if (unit.costSource === 'SUPPLIER_LAST') {return `El costo vigente es el último costo ${supplier}: ${moneyOrDash(unit.cost)}.`}
  if (supplierName) {return `Último costo de ${supplierName}: no supera el costo vigente (${moneyOrDash(unit.cost)}).`}

  return 'Sin costo de proveedor registrado para este producto.'
}

interface ProductProfitabilityStockProps {
  productId: string | null | undefined
  profitability: ProductProfitability | null
  /** El producto controla existencias: solo entonces hay kardex. */
  stockManaged: boolean
}

/**
 * Costo del proveedor y últimos movimientos del kardex en la pestaña de rentabilidad (mismo listado que el resumen).
 * @param root0 - Props.
 * @param root0.productId - Producto.
 * @param root0.profitability - Diagnóstico.
 * @param root0.stockManaged - Controla existencias.
 * @returns Sección.
 */
export const ProductProfitabilityStock: React.FC<ProductProfitabilityStockProps> = ({ productId, profitability, stockManaged }) => {
  const { movements, loading, error } = useProductInventory({ pId: productId, skip: !productId || !stockManaged, limit: 8 })
  const line = supplierCostLine(profitability)

  return (
    <div className={styles.stock}>
      {line && <Text as='p' color='gray-dark' size='sm'>{line}</Text>}
      {stockManaged && <RecentStockMovements error={Boolean(error)} loading={loading} movements={movements} />}
    </div>
  )
}
