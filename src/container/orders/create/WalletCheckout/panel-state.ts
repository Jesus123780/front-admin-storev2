import type { WalletCheckout } from 'npm-pkg-hook'
import type { WalletCheckoutPanelState } from 'pkg-components'

/**
 * Traduce el cobro del servidor a lo que ve la caja. Nunca concluye que entró dinero: eso viene en los importes confirmados.
 * @param checkout cobro abierto
 * @returns estado del panel
 */
export function walletPanelState (checkout: WalletCheckout): WalletCheckoutPanelState {
  if (checkout.outstandingMinor === '0') {return checkout.problem ? 'unregistered' : 'registering'}
  if (checkout.mode === 'MANUAL') {return 'manual'}
  const { attempts, attempt } = checkout
  if (attempts.some(({ status }) => status === 'REVIEW')) {return 'review'}
  switch (attempt?.status) {
    case 'REQUESTING': return 'requesting'
    case 'PENDING': return attempt.unconfirmed ? 'unconfirmed' : 'waiting'
    case 'REVERSAL_REQUIRED': return 'reversal'
    case 'REVERSING': return 'reversing'
    default: return 'next'
  }
}

const ENDED: Partial<Record<string, string>> = {
  CANCELLED: 'Nequi reporta que ese pago no se hizo. No se cobró nada con ese QR.',
  FAILED: 'No se pudo generar el QR. No se cobró nada.',
  RELEASED: 'El QR anterior se soltó, pero todavía se puede pagar. No dejes que el cliente lo use.',
  REVERSED: 'Nequi confirmó la devolución del pago anterior.'
}

const note = (checkout: WalletCheckout): string | null => {
  const { attempt, receipts } = checkout
  switch (walletPanelState(checkout)) {
    // Una respuesta desconocida también queda por revisar: solo hay pago si hay recibo.
    case 'review': return receipts.some(({ status }) => status === 'REVIEW') ? 'Llegó un pago que no coincide con el cobro.' : null
    case 'next':
      if (attempt?.status === 'FAILED' && attempt.lastCode === 'RESOLVED') {return 'Finanzas cerró la revisión de ese pago. Consulta antes de cobrar otra vez.'}
      return ENDED[attempt?.status ?? ''] ?? null
    default: return null
  }
}

/**
 * @param checkout cobro abierto
 * @returns motivo que acompaña el estado, o null
 */
export const walletPanelProblem = (checkout: WalletCheckout): string | null =>
  checkout.problem ?? note(checkout)
