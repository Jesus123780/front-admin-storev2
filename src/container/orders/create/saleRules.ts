import { formatNumber } from 'pkg-components'

import type { PermissionAction } from '../../../context/AccessContext'

/** D-12 (RT-06-02): cortesías y descuentos por encima del umbral exigen dueño u orders.approve. */
export const canApproveDiscount = (access: { isOwner: boolean, can: (view: string, action?: PermissionAction) => boolean }): boolean =>
  access.isOwner || access.can('orders', 'approve')

export interface SaleRulesInput {
  /** Cart gross before discounts. */
  gross: number
  /** Discount applied to the cart (absolute amount). */
  discount: number
  clientId?: string | null
  /** Dueño u orders.approve (D-12): sin él no hay cortesías y el descuento se limita al tope. */
  canApproveDiscount: boolean
  /** Hay al menos una línea en cortesía. */
  hasCourtesy?: boolean
  maxDiscountPercent: number
  requireClientOnSale: boolean
}

export interface SaleRuleViolation {
  title: string
  description: string
}

/**
 * Store rules (Configuración general) checked before registering a sale.
 * Owner or orders.approve are exempt from the discount cap and may give courtesies (D-12);
 * the back enforces the same rule (SALE_DISCOUNT_FORBIDDEN).
 */
export const validateSaleRules = ({
  gross,
  discount,
  clientId,
  canApproveDiscount,
  hasCourtesy = false,
  maxDiscountPercent,
  requireClientOnSale
}: SaleRulesInput): SaleRuleViolation | null => {
  if (requireClientOnSale && !clientId) {
    return {
      title: 'Cliente requerido',
      description: 'Este comercio exige asociar un cliente a cada venta.'
    }
  }

  if (!canApproveDiscount && hasCourtesy) {
    return {
      title: 'Cortesía no permitida',
      description: 'Las cortesías requieren permiso para aprobar descuentos.'
    }
  }

  if (!canApproveDiscount && gross > 0 && discount > 0 && maxDiscountPercent < 100) {
    const percent = (discount / gross) * 100
    // Small tolerance for rounding of percentage discounts.
    if (percent > maxDiscountPercent + 0.01) {
      return {
        title: 'Descuento no permitido',
        description: `El descuento (${formatNumber(percent, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%) supera el máximo de ${maxDiscountPercent}% permitido sin permiso para aprobar descuentos.`
      }
    }
  }

  return null
}
