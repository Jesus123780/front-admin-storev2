import { formatNumber } from 'pkg-components'
export interface SaleRulesInput {
  /** Cart gross before discounts. */
  gross: number
  /** Discount applied to the cart (absolute amount). */
  discount: number
  clientId?: string | null
  isOwner: boolean
  maxDiscountPercent: number
  requireClientOnSale: boolean
}

export interface SaleRuleViolation {
  title: string
  description: string
}

/**
 * Store rules (Configuración general) checked before registering a sale.
 * The owner is exempt from the discount cap: it limits what the team applies.
 */
export const validateSaleRules = ({
  gross,
  discount,
  clientId,
  isOwner,
  maxDiscountPercent,
  requireClientOnSale
}: SaleRulesInput): SaleRuleViolation | null => {
  if (requireClientOnSale && !clientId) {
    return {
      title: 'Cliente requerido',
      description: 'Este comercio exige asociar un cliente a cada venta.'
    }
  }

  if (!isOwner && gross > 0 && discount > 0 && maxDiscountPercent < 100) {
    const percent = (discount / gross) * 100
    // Small tolerance for rounding of percentage discounts.
    if (percent > maxDiscountPercent + 0.01) {
      return {
        title: 'Descuento no permitido',
        description: `El descuento (${formatNumber(percent, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%) supera el máximo de ${maxDiscountPercent}% definido por el propietario.`
      }
    }
  }

  return null
}
