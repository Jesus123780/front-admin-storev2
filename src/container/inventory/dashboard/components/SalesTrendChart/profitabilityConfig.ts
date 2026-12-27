import type { DashboardProfitabilityDimension, DashboardProfitabilityOrder } from 'npm-pkg-hook'

export type ProfitabilityColumnId = 'name' | 'units' | 'revenue' | 'cost' | 'profit' | 'margin' | 'markup' | 'share'

export interface ProfitabilityColumn {
  id: ProfitabilityColumnId
  /** Título visible (puede ir abreviado). */
  label: string
  /** Explicación de la métrica; se muestra en el tooltip de la cabecera. */
  hint?: string
  width: string
  minWidth: number
  numeric: boolean
}

export const PROFITABILITY_DIMENSIONS: ReadonlyArray<{ value: DashboardProfitabilityDimension, label: string, column: string, icon: string }> = [
  { value: 'PRODUCT', label: 'Por producto', column: 'Producto', icon: 'IconBox' },
  { value: 'CATEGORY', label: 'Por categoría', column: 'Categoría', icon: 'IconCategorie' }
]

export const PROFITABILITY_ORDERS: ReadonlyArray<{ value: DashboardProfitabilityOrder, label: string }> = [
  { value: 'PROFIT_DESC', label: 'Mayor utilidad' },
  { value: 'PROFIT_ASC', label: 'Menor utilidad' },
  { value: 'MARGIN_ASC', label: 'Menor margen' }
]

/** Textos de ayuda: misma terminología que el catálogo (utilidad bruta, margen bruto, markup). */
export const PROFITABILITY_HINTS = {
  revenue: 'Ingreso sin impuestos: ventas netas del periodo sin impuestos.',
  cost: 'Costo de ventas neto: costo de las unidades vendidas menos devoluciones, según el costo registrado.',
  profit: 'Utilidad bruta de los productos = ingreso sin impuestos − costo de ventas neto. No incluye domicilios ni descuenta gastos operativos.',
  margin: 'Margen bruto = utilidad bruta de los productos ÷ ingreso sin impuestos. No incluye domicilios.',
  markup: 'Markup = utilidad bruta ÷ costo de ventas neto.',
  share: 'Parte de la utilidad bruta de los productos en el periodo (sin domicilios) que aporta esta fila.',
  belowCost: 'El precio neto es menor que el costo: cada venta deja pérdida.',
  notComputable: 'No calculable: hay unidades vendidas sin costo registrado.'
} as const

/**
 * Columnas de la tabla. Texto a la izquierda, cifras a la derecha.
 * Los anchos `fr` se reparten sobre el ancho real del widget respetando `minWidth`.
 */
export const profitabilityColumns = (nameLabel: string): ProfitabilityColumn[] => [
  { id: 'name', label: nameLabel, width: '2.4fr', minWidth: 240, numeric: false },
  { id: 'units', label: 'Unid.', hint: 'Unidades vendidas en el periodo.', width: '0.6fr', minWidth: 76, numeric: true },
  { id: 'revenue', label: 'Ingreso s/ imp.', hint: PROFITABILITY_HINTS.revenue, width: '1fr', minWidth: 156, numeric: true },
  { id: 'cost', label: 'Costo', hint: PROFITABILITY_HINTS.cost, width: '1fr', minWidth: 112, numeric: true },
  { id: 'profit', label: 'Utilidad bruta', hint: PROFITABILITY_HINTS.profit, width: '1.1fr', minWidth: 148, numeric: true },
  { id: 'margin', label: 'Margen', hint: PROFITABILITY_HINTS.margin, width: '1fr', minWidth: 112, numeric: true },
  { id: 'markup', label: 'Markup', hint: PROFITABILITY_HINTS.markup, width: '0.8fr', minWidth: 96, numeric: true },
  { id: 'share', label: '% utilidad', hint: PROFITABILITY_HINTS.share, width: '1fr', minWidth: 112, numeric: true }
]
