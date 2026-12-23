/** Lo que impide aplicar ahora la petición del salón (cobrar una mesa o tomarle un pedido). */
export interface TableRequestState {
  /** La caja no admite cambios en el carrito: comprobando, cobrando o con un cobro sin verificar. */
  locked: boolean
  storageIssue: string
  pendingReference: string
}

export type TableRequestGate = { status: 'apply' } | { status: 'wait' } | { status: 'blocked'; message: string }

/**
 * Mientras la caja se comprueba, el POS ignora los cambios del carrito: aplicar entonces la petición la perdería y
 * quedaría a la vista el carrito anterior, listo para cobrarse a otro cliente. Se espera; si lo que falta es que el
 * cajero resuelva un cobro, se le dice.
 */
export const tableRequestGate = ({ locked, storageIssue, pendingReference }: TableRequestState): TableRequestGate => {
  if (storageIssue) {return { status: 'blocked', message: storageIssue }}
  if (pendingReference) {return { status: 'blocked', message: `Verifica el cobro ${pendingReference} antes de atender la mesa.` }}
  return locked ? { status: 'wait' } : { status: 'apply' }
}
