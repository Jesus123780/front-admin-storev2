'use client'
import type { PaymentBreakdownKind, PaymentMoney } from 'pkg-components'
import { PaymentBreakdown } from 'pkg-components'
import React from 'react'

import type {
 PaymentMethod, SaleCashRounding, SaleFinancials 
} from '../../types/order'
import { isCashPayment, isPositiveMoney } from '../helpers/order-financials'
import { formatOrderDate, moneyMinor } from '../helpers/order-format'

export type { PaymentMethod }

type Props = {
  paymentMethod?: PaymentMethod | null
  financials?: SaleFinancials | null
  change?: unknown
  cashRounding?: SaleCashRounding | null
  /** Referencia de la venta (pCodeRef). */
  reference?: string | null
  /** Fecha de registro de la venta. */
  registeredAt?: string | null
}

const ALLOWED_PAYMENT_ICONS = new Set(['IconWallet', 'IconVisa', 'IconMasterCard', 'IconVisaSimple', 'IconMasterCardSimple', 'IconTransfer', 'IconDollar'])
const CARD_ICONS = new Set(['IconVisa', 'IconMasterCard', 'IconVisaSimple', 'IconMasterCardSimple'])

/** Unidades menores (string entera, p. ej. "18730674") → decimal exacto ("187306.74"), sin pasar por float. */
export const minorToDecimal = (value: string | null | undefined): PaymentMoney => {
  if (typeof value !== 'string' || !/^-?\d+$/.test(value.trim())) {return null}
  const text = value.trim()
  const negative = text.startsWith('-')
  const digits = (negative ? text.slice(1) : text).replace(/^0+(?=\d)/, '')
  const padded = digits.padStart(3, '0')
  const decimal = `${padded.slice(0, -2)}.${padded.slice(-2)}`
  return negative && digits !== '0' ? `-${decimal}` : decimal
}

const bigintToDecimal = (minor: bigint | null): PaymentMoney => (minor === null ? null : minorToDecimal(minor.toString()))

const resolveKind = (cash: boolean, icon: string): PaymentBreakdownKind => {
  if (cash) {return 'cash'}
  if (icon === 'IconTransfer') {return 'transfer'}
  if (CARD_ICONS.has(icon)) {return 'card'}
  return 'other'
}

const OrderPayments: React.FC<Props> = ({ paymentMethod, financials, change, cashRounding, reference, registeredAt }) => {
  const name = paymentMethod?.name?.trim() || 'No registrado'
  const icon = paymentMethod?.icon && ALLOWED_PAYMENT_ICONS.has(paymentMethod.icon) ? paymentMethod.icon : 'IconWallet'
  const cash = isCashPayment(paymentMethod?.name)
  const reportedChange = financials ? financials.exact?.change ?? financials.change : change
  const roundingApplied = cashRounding?.applied === true

  // Total de la venta: con redondeo, el persistido en cashRounding; sin redondeo, el total financiero verificado.
  const payableMinor = moneyMinor(financials?.exact?.payableTotal ?? financials?.payableTotal)
  const saleTotal = roundingApplied ? minorToDecimal(cashRounding.saleTotalMinor) : bigintToDecimal(payableMinor)
  // Importe cobrado: con redondeo, lo que entró a caja; sin redondeo, el total cobrado.
  const collected = roundingApplied ? minorToDecimal(cashRounding.collectedMinor) : saleTotal

  // Cambio: en efectivo siempre aplica; en otros medios solo se muestra si hay un valor registrado (a revisar).
  const changeMinor = moneyMinor(reportedChange)
  const showChange = cash || isPositiveMoney(reportedChange)
  // Cambio registrado en un medio no efectivo: a revisar. Se marca también en la cabecera plegada.
  const reviewRequired = !cash && showChange

  return (
    <PaymentBreakdown
      collapsible
      kind={resolveKind(cash, icon)}
      methodName={name}
      icon={icon}
      collected={collected}
      saleTotal={saleTotal}
      rounding={roundingApplied ? { amount: minorToDecimal(cashRounding.roundingMinor), note: cashRounding.message ?? null } : null}
      change={{
        // Sin método registrado no se puede afirmar que no aplique: se muestra el valor o "No registrado".
        applies: showChange || !paymentMethod?.name,
        amount: showChange ? bigintToDecimal(changeMinor) : null,
        reviewRequired
      }}
      status={reviewRequired ? { tone: 'review', label: 'Revisar' } : null}
      trace={{ reference: reference ?? null, registeredAt: registeredAt ? formatOrderDate(registeredAt) : null }}
    />
  )
}

export default React.memo(OrderPayments)
