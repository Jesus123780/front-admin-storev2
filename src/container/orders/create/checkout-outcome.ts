import type { OperationStatusFact, OperationStatusTone } from 'pkg-components'

/**
 * Estado de recuperación del cobro (unión discriminada): sustituye la combinación de
 * `pendingCashReference`, `cashStorageIssue` y las banderas de reintento/descarte por un
 * estado exhaustivo. Solo describe lo que useSales ya decidió; nunca autoriza un cobro.
 * - none: no hay intento pendiente.
 * - storage-issue: la caja local no pudo guardar/leer el intento; no se sabe si hubo cobro.
 * - unknown: hay un intento con referencia y su resultado no está confirmado.
 * - no-charge: el servidor confirmó que esa referencia no tiene ningún cobro.
 * `cartAvailable` viene del carrito real del contenedor: tras una recarga o un fallo de
 * almacenamiento el carrito puede no existir, así que el panel no lo afirma sin consultarlo.
 */
export type RecoveryPhase =
  | { kind: 'none' }
  | { kind: 'storage-issue', message: string, cartAvailable: boolean }
  | { kind: 'unknown', reference: string, message: string | null, canRetry: boolean, cartAvailable: boolean }
  | { kind: 'no-charge', reference: string, message: string | null, canRetry: boolean, cartAvailable: boolean }

export interface RecoveryInput {
  pendingReference?: string | null
  storageIssue?: string | null
  canRetry: boolean
  canDiscard: boolean
  /** true solo si el carrito del contenedor tiene al menos una línea. */
  cartAvailable: boolean
}

const text = (value: string | null | undefined): string => typeof value === 'string' ? value.trim() : ''

/**
 * @param input valores de useSales sobre el intento pendiente
 * @returns la fase de recuperación
 */
export function resolveRecoveryPhase (input: RecoveryInput): RecoveryPhase {
  const reference = text(input.pendingReference)
  const issue = text(input.storageIssue)
  const { canRetry, cartAvailable } = input
  if (reference !== '') {
    const message = issue === '' ? null : issue
    if (input.canDiscard) {return { kind: 'no-charge', reference, message, canRetry, cartAvailable }}
    return { kind: 'unknown', reference, message, canRetry, cartAvailable }
  }
  if (issue !== '') {return { kind: 'storage-issue', message: issue, cartAvailable }}
  return { kind: 'none' }
}

export interface RecoveryCopy {
  tone: OperationStatusTone
  title: string
  description: string
  facts: OperationStatusFact[]
}

const cartFact = (available: boolean): OperationStatusFact => available
  ? { label: '¿El carrito sigue disponible?', value: 'Sí', tone: 'success' }
  : { label: '¿El carrito sigue disponible?', value: 'No', tone: 'pending' }

const NO_CHARGE_HINT = 'El servidor confirma que este intento no tiene ningún cobro. Descártalo para volver a cobrar.'

/**
 * Responde qué pasó, si el dinero quedó registrado, si existe la venta y qué hacer.
 * @param phase fase de recuperación
 * @returns textos del panel o null si no hay nada que mostrar
 */
export function describeRecovery (phase: RecoveryPhase): RecoveryCopy | null {
  switch (phase.kind) {
    case 'none':
      return null
    case 'storage-issue':
      return {
        tone: 'unknown',
        title: 'Revisión de caja requerida',
        description: `${phase.message} No vuelvas a cobrar hasta revisar la caja.`,
        facts: [{ label: '¿Se registró el dinero?', value: 'Sin confirmar', tone: 'review' }, cartFact(phase.cartAvailable)]
      }
    case 'unknown':
      return {
        tone: 'unknown',
        title: 'No sabemos si el cobro quedó registrado',
        description: phase.message ?? 'No vuelvas a cobrar. Verifica el cobro anterior: si se registró, recuperas su comprobante.',
        facts: [
          { label: '¿Se registró el dinero?', value: 'Sin confirmar', tone: 'review' },
          { label: '¿Existe la venta?', value: 'Sin confirmar', tone: 'review' },
          cartFact(phase.cartAvailable)
        ]
      }
    case 'no-charge':
      return {
        tone: 'info',
        title: 'El cobro anterior no se registró',
        description: phase.message === null ? NO_CHARGE_HINT : `${phase.message} ${NO_CHARGE_HINT}`,
        facts: [
          { label: '¿Se registró el dinero?', value: 'No', tone: 'pending' },
          { label: '¿Existe la venta?', value: 'No', tone: 'pending' },
          cartFact(phase.cartAvailable)
        ]
      }
  }
}
