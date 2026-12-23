import type {
 SupplierPaymentInput, SupplierSettlementOption, SupplierSettlementOptionKind 
} from 'npm-pkg-hook'

import { parseMoney } from './advance-applications'
import { fromMinor } from './allocation'
import { money } from './format'

const ZERO = BigInt(0)

/** Forma de liquidar elegida por quien paga. Copia los valores que vio: lo que se confirma es eso, no un recálculo. */
export interface SettlementChoice {
  kind: SupplierSettlementOptionKind
  cashMinor: bigint
  bankMinor: bigint
}

export const choiceOf = (option: SupplierSettlementOption): SettlementChoice => ({
  kind: option.kind, cashMinor: parseMoney(option.cash) ?? ZERO, bankMinor: parseMoney(option.bank) ?? ZERO
})

/** Lo que de verdad sale hacia el proveedor con la forma elegida. */
export const deliveredOf = (choice: SettlementChoice): bigint => choice.cashMinor + choice.bankMinor

/** La caja no puede entregar ese valor exacto con su moneda más pequeña. */
export const needsSettlement = (amountMinor: bigint | null, unitMinor: bigint | null): boolean =>
  amountMinor !== null && amountMinor > ZERO && unitMinor !== null && unitMinor > ZERO && amountMinor % unitMinor !== ZERO

/** Medio con que se registra: la opción «Transferencia» deja la caja fuera del pago. */
export const paymentMethodOf = (method: 'CASH' | 'BANK', choice: SettlementChoice | null): SupplierPaymentInput['method'] =>
  method === 'CASH' && choice?.kind === 'MIXED' ? 'MIXED' : method === 'CASH' && choice?.kind === 'TRANSFER' ? 'BANK' : method

export const PAYMENT_METHOD_LABEL: Readonly<Record<SupplierPaymentInput['method'], string>> = {
  CASH: 'Efectivo de caja', BANK: 'Transferencia / banco', MIXED: 'Efectivo y transferencia'
}

export const RESOLUTION_LABEL: Readonly<Record<string, string>> = {
  EXACT: 'Pago exacto', PARTIAL: 'Quedó un saldo pendiente', MIXED: 'Efectivo y transferencia', ADVANCE: 'Excedente reconocido como anticipo'
}

/** Título y explicación de cada opción, con sus consecuencias en plata. */
export const describeOption = (option: SupplierSettlementOption): { title: string, description: string, icon: string } => {
  const pending = parseMoney(option.pending) ?? ZERO
  const advance = parseMoney(option.advance) ?? ZERO
  const rest = pending > ZERO ? `Quedan ${money(fromMinor(pending))} por pagar en facturas.` : 'Las facturas quedan pagadas por completo.'
  switch (option.kind) {
    case 'MIXED': return { icon: 'IconWallet', title: `${money(option.cash)} en efectivo y ${money(option.bank)} por transferencia`, description: `Pagas el valor exacto en una sola operación. ${rest}` }
    case 'TRANSFER': return { icon: 'IconTransfer', title: `Todo por transferencia: ${money(option.bank)}`, description: `No sale dinero de la caja. ${rest}` }
    case 'ROUND_UP': return {
      icon: 'IconBanknote', title: `${money(option.cash)} en efectivo`,
      description: advance > ZERO ? `Entregas de más: ${money(fromMinor(advance))} quedan como anticipo con el proveedor. Debes confirmarlo y escribir el motivo.` : `Abonas un poco más de lo que escribiste. ${rest}`
    }
    case 'ADJUSTMENT': return { icon: 'IconInvoice', title: `Ajustar ${money(option.pending)} en contabilidad`, description: 'Cierra la diferencia sin pagarla.' }
    default: return { icon: 'IconBanknote', title: `${money(option.cash)} en efectivo`, description: rest }
  }
}
