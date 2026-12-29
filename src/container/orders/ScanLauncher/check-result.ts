import type {
 WalletAttempt, WalletAttemptStatus, WalletCheckout 
} from 'npm-pkg-hook'

import { formatMinor } from '../../finance/refunds/refundMoney'

export interface CheckResult { type: 'success' | 'warning', title: string, message: string }

const TO_REVIEW: readonly WalletAttemptStatus[] = ['REVIEW', 'REVERSAL_REQUIRED', 'REVERSING']
/** Nequi todavía puede reportar el pago de estos. En los demás, `unconfirmed` es historia. */
const PAYABLE: readonly WalletAttemptStatus[] = ['PENDING', 'RELEASED']
const inDoubt = ({ status, unconfirmed }: WalletAttempt) => unconfirmed && (PAYABLE.includes(status) || status === 'REVERSAL_REQUIRED')
const warning = (title: string, message: string): CheckResult => ({ type: 'warning', title, message })

const closedResult = ({ status, saleReference: sale, problem, receivedMinor, outstandingMinor, attempts }: WalletCheckout, review: boolean): CheckResult => {
  if (status === 'REVIEW') {
    return warning('Pago por revisar', `${problem ? `${problem.replace(/[.\s]+$/, '')}. ` : ''}Finanzas debe revisar el cobro ${sale} antes de cobrar de nuevo.`)
  }
  if (status === 'COMPLETED') {
    return review || outstandingMinor !== '0'
      ? warning('Venta registrada, pago por revisar', `La venta ${sale} ya quedó registrada. Además, hay otro pago por revisar en Finanzas.`)
      : { type: 'success', title: 'Pago confirmado', message: `Se recibieron ${formatMinor(receivedMinor)} y la venta ${sale} quedó registrada.` }
  }
  if (review) { return warning('Pago por revisar', `El cobro ${sale} se cerró y tiene un pago por revisar en Finanzas. No cobres de nuevo hasta que lo revisen.`) }

  return warning('Cobro cerrado', attempts.some(attempt => attempt.status === 'RELEASED')
    ? `El cobro ${sale} se cerró sin un pago confirmado. Si alguien alcanzó a pagar ese QR, quedará por revisar en Finanzas.`
    : `El cobro ${sale} se cerró sin completar el pago.`)
}

/**
 * Lo que se le dice al cajero tras consultar un cobro. Solo hay pago si el servidor trae dinero confirmado.
 * El servidor puede contestar con su última consulta a Nequi, de hace unos minutos: el texto no la presenta como inmediata.
 * @param checkout cobro recién consultado
 * @returns aviso con el resultado
 */
export const checkResult = (checkout: WalletCheckout): CheckResult => {
  const { saleReference: sale, attempts, attempt, receivedMinor, outstandingMinor } = checkout
  const review = attempts.some(({ status }) => TO_REVIEW.includes(status))
  const received = receivedMinor === '0' ? '' : `Se recibieron ${formatMinor(receivedMinor)} de ${sale}. `
  if (checkout.status !== 'OPEN') { return closedResult(checkout, review) }
  if (outstandingMinor === '0') {
    return warning('Pago confirmado, venta sin registrar', `Se recibieron ${formatMinor(receivedMinor)}. No cobres de nuevo: falta registrar la venta ${sale}.${review ? ' Además, hay otro pago por revisar en Finanzas.' : ''}`)
  }
  if (attempts.some(item => TO_REVIEW.includes(item.status) && !inDoubt(item))) {
    return warning('Pago por revisar', `${received}El cobro ${sale} tiene un pago por revisar en Finanzas. No entregues la compra ni cobres de nuevo hasta que lo revisen.`)
  }
  // Antes que el saldo: cobrar lo que falta con un pago en duda es cobrar dos veces.
  if (attempts.some(inDoubt)) {
    return warning('Nequi no respondió', received
      ? `${received}Nequi no respondió por el resto. No cobres los ${formatMinor(outstandingMinor)} que faltan hasta confirmarlo: se sigue consultando, repite la consulta en unos minutos.`
      : `Según la última consulta, no se sabe si pagaron ${sale}. No cobres de nuevo: se sigue consultando, repite la consulta en unos minutos.`)
  }
  const waiting = attempts.some(({ status }) => PAYABLE.includes(status))
  if (received) {
    return warning('Pago parcial', waiting
      ? `${received}Según la última consulta, faltan ${formatMinor(outstandingMinor)}. Si el cliente ya los pagó, repite la consulta en unos minutos.`
      : `${received}Faltan ${formatMinor(outstandingMinor)}.`)
  }
  if (checkout.mode === 'MANUAL') { return warning('Sin confirmar', 'Este QR no se puede consultar con Nequi. Revisa el ingreso en la cuenta del comercio.') }
  if (attempt?.status === 'REQUESTING') { return warning('Generando el QR', `El QR de ${sale} se está generando. Espera unos segundos y vuelve a consultar.`) }

  return waiting
    ? warning('Pago sin confirmar', `Según la última consulta, Nequi no reporta el pago de ${sale}. No entregues la compra con un comprobante o una captura; si ya pagaron, repite la consulta en unos minutos.`)
    : warning('Sin QR vigente', `El cobro ${sale} no tiene un QR vigente ni un pago confirmado. No entregues la compra: genera otro QR desde la caja.`)
}
