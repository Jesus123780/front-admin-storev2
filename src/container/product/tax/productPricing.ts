import type { EffectiveTax, TaxPreviewAmounts } from './taxPreview'
import { computeTaxPreview, toPrice } from './taxPreview'

/**
 * Presentation of the product price according to the store's fiscal configuration. Amounts come from
 * `computeTaxPreview` (exact-cart-totals' computeLineTax, same rule as the back and the POS); nothing is
 * recomputed here. Rules (POS-Knowledge-Base/07-Financial-Engine/IVA-y-clasificacion.md):
 *  - `taxEnabled` false → the engine applies no tax: the price is final and all of it is the merchant's income.
 *  - `product.priceIncludesTax ?? store.pricesIncludeTax ?? true` decides if the typed price already has the tax.
 */
export interface PricingRow {
  key: 'base' | 'tax' | 'total'
  label: string
  amount: number
  hint: string
}

export interface ProductPricing {
  /** null while the fiscal profile is still loading: the neutral label is kept. */
  mode: 'loading' | 'disabled' | 'included' | 'excluded'
  priceLabel: string
  priceHint: string
  /** The fiscal selectors are only meaningful when the store charges taxes. */
  showTaxFields: boolean
  rows: PricingRow[]
  /** What the consumer pays per unit: the typed price, plus the tax when it is added on top. null while loading. */
  finalPrice: number | null
}

const LOADING_LABEL = 'Precio de venta'

export function describeProductPricing ({ taxEnabled, effective, price }: {
  /** null = fiscal profile not loaded yet. */
  taxEnabled: boolean | null
  effective: Pick<EffectiveTax, 'category' | 'included'>
  price: unknown
}): ProductPricing {
  if (taxEnabled === null) {return { mode: 'loading', priceLabel: LOADING_LABEL, priceHint: '', showTaxFields: false, rows: [], finalPrice: null }}
  if (!taxEnabled) {
    return {
      mode: 'disabled',
      priceLabel: 'Precio de venta (precio final)',
      priceHint: 'Tu tienda no cobra impuestos: este es el precio final que paga el consumidor y todo es ingreso del comercio.',
      showTaxFields: false,
      rows: [],
      finalPrice: toPrice(price)
    }
  }
  const category = effective.category
  const included = effective.included
  const amounts: TaxPreviewAmounts = computeTaxPreview(price, category, included)
  const taxLabel = category?.label ?? 'Impuesto'
  const rows: PricingRow[] = [
    { key: 'base', label: 'Base gravable (tu ingreso)', amount: amounts.base, hint: 'Valor sobre el que se calcula el impuesto. Es el ingreso del comercio por cada unidad.' },
    { key: 'tax', label: taxLabel, amount: amounts.tax, hint: 'Impuesto que el comercio recauda para el Estado. No es ingreso propio.' },
    { key: 'total', label: 'Precio final al consumidor', amount: amounts.total, hint: 'Lo que paga el consumidor por una unidad: base más impuesto.' }
  ]
  return included
    ? {
        mode: 'included',
        priceLabel: 'Precio final al consumidor (impuestos incluidos)',
        priceHint: 'Escribe lo que paga el consumidor. El sistema separa el impuesto de ese valor.',
        showTaxFields: true,
        rows,
        finalPrice: amounts.total
      }
    : {
        mode: 'excluded',
        priceLabel: 'Precio base antes de impuestos',
        priceHint: 'Escribe el precio sin impuesto. El sistema lo suma y el consumidor paga el precio final.',
        showTaxFields: true,
        rows,
        finalPrice: amounts.total
      }
}
