import type { ProductProfitability, ProductProfitRecommendationCode } from 'npm-pkg-hook'

/** Destino de una acción: una pantalla (href) o el formulario que ya está abierto (`form`). */
export type ProfitAction = { label: string, href: string } | { label: string, form: true }

export interface ProfitActionContext {
  productId: string
  productName?: string | null
  /** El producto controla existencias: solo así tiene sentido la valoración del inventario. */
  stockManaged: boolean
  /** La pantalla ya muestra el formulario del producto (edición): precio e impuesto se cambian ahí mismo. */
  inEditForm: boolean
}

export const PROFIT_PATHS = {
  valuation: '/purchases/valuation',
  invoices: '/purchases/invoices',
  receipts: '/purchases/receipts',
  recipes: '/purchases/recipes',
  suppliers: '/suppliers'
} as const

const editProduct = (context: ProfitActionContext, label: string): ProfitAction =>
  context.inEditForm ? { label, form: true } : { label, href: `/products/edit?pId=${encodeURIComponent(context.productId)}` }

/** Formas de registrar el costo, de la más directa a la menos. */
export const costActions = (context: ProfitActionContext): ProfitAction[] => [
  ...(context.stockManaged
    ? [{ label: 'Valorar el inventario', href: context.productName ? `${PROFIT_PATHS.valuation}?search=${encodeURIComponent(context.productName)}` : PROFIT_PATHS.valuation }]
    : []),
  { label: 'Registrar una compra', href: PROFIT_PATHS.invoices },
  { label: 'Armar la receta', href: PROFIT_PATHS.recipes }
]

export interface ProfitInput {
  key: 'price' | 'tax' | 'cost'
  label: string
  ok: boolean
  /** Qué significa que falte y por qué importa; vacío si está completo. */
  help: string
  actions: ProfitAction[]
}

/**
 * Los tres datos que necesita el motor (precio, impuesto y costo) y si están. El impuesto solo se evalúa con
 * precio: sin precio no hay base que calcular. Sirve para decir qué falta y dónde se registra.
 * @param profitability - Diagnóstico del servidor.
 * @param context - Producto y pantalla.
 * @returns Los tres datos en orden.
 */
export const profitInputs = (profitability: ProductProfitability, context: ProfitActionContext): ProfitInput[] => {
  const { unit } = profitability
  const hasPrice = unit.price !== null && unit.price > 0
  const hasTax = !hasPrice || unit.base !== null
  const hasCost = unit.cost !== null

  return [
    { key: 'price', label: 'Precio de venta', ok: hasPrice, help: hasPrice ? '' : 'Sin precio no hay ingreso que comparar.', actions: hasPrice ? [] : [editProduct(context, 'Asignar precio')] },
    {
      key: 'tax',
      label: 'Impuesto',
      ok: hasTax,
      help: hasTax ? '' : 'Sin impuesto definido no se sabe cuánto del precio es tuyo.',
      actions: hasTax ? [] : [editProduct(context, 'Revisar impuesto')]
    },
    {
      key: 'cost',
      label: 'Costo',
      ok: hasCost,
      help: hasCost
        ? ''
        : context.stockManaged
          ? 'Registra cuánto te cuesta cada unidad con cualquiera de estas opciones.'
          : 'No controla existencias: registra una compra o arma su receta.',
      actions: hasCost ? [] : costActions(context)
    }
  ]
}

/**
 * A dónde ir para cumplir cada recomendación del motor. Las que no tienen pantalla propia (subir precio,
 * revisar descuentos) llevan al producto o no llevan enlace.
 * @param code - Recomendación.
 * @param context - Producto y pantalla.
 * @returns Acciones (puede ser vacío).
 */
export const recommendationActions = (code: ProductProfitRecommendationCode, context: ProfitActionContext): ProfitAction[] => {
  switch (code) {
    case 'RAISE_PRICE':
    case 'SET_PRICE': return [editProduct(context, 'Cambiar el precio')]
    case 'REVIEW_TAX': return [editProduct(context, 'Revisar el impuesto')]
    case 'REGISTER_COST': return costActions(context)
    case 'INVOICE_RECEIPT': return [{ label: 'Ver recepciones', href: PROFIT_PATHS.receipts }]
    case 'NEGOTIATE_COST':
    case 'REVIEW_SUPPLIER': return [{ label: 'Ver proveedores', href: PROFIT_PATHS.suppliers }]
    default: return []
  }
}
