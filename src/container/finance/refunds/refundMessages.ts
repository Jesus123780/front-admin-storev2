import type {
  RefundCashIneligibleReason, RefundFailure, RefundStockLine
} from 'npm-pkg-hook'

/** Acciones que puede ofrecer la alerta de un fallo. */
export type RefundAlertAction = 'CHANGE_CASH' | 'RELOAD_CASH' | 'GO_TO_CASH' | 'VERIFY' | 'RETRY_SAME_KEY' | 'DISCARD'

/** Fallo traducido a lo que ve y puede hacer el operador. */
export interface RefundAlert {
  title: string
  description: string
  type: 'error' | 'warning'
  actions: RefundAlertAction[]
  /** El mensaje va junto a los productos (FIX_INPUT), no como alerta general. */
  field: 'products' | null
}

interface Message { title: string, description: string }

/** Mensajes en español por código del servidor. Lo que no está aquí usa el mensaje del servidor. */
export const REFUND_ERROR_MESSAGES: Readonly<Record<string, Message>> = {
  REFUND_CASH_OPERATOR: {
    title: 'Esta caja pertenece a otro operador',
    description: 'Solo el operador que abrió la caja puede entregar efectivo desde ella. Selecciona una caja abierta a tu nombre para continuar.'
  },
  REFUND_CASH_SESSION_REQUIRED: { title: 'Caja requerida', description: 'Elige una caja abierta a tu nombre para entregar el efectivo.' },
  SESSION_NOT_FOUND: { title: 'La caja ya no existe', description: 'Vuelve a consultar las cajas y elige otra.' },
  SESSION_NOT_OPEN: { title: 'La caja ya no está abierta', description: 'Vuelve a consultar las cajas y elige una abierta a tu nombre.' },
  REFUND_CASH_INSUFFICIENT: { title: 'Saldo de caja insuficiente', description: 'La caja elegida no tiene saldo esperado suficiente. Elige otra caja.' },
  REFUND_CASH_NOT_REPRESENTABLE: { title: 'Importe no entregable', description: 'El efectivo no se puede entregar con las denominaciones de esta caja. Elige otra caja.' },
  REFUND_CASH_CHANGED: { title: 'El efectivo a entregar cambió', description: 'Revisa de nuevo la devolución para ver el importe actualizado.' },
  REFUND_FORBIDDEN: { title: 'Sin permiso', description: 'Tu rol no puede realizar esta operación de devolución.' },
  FORBIDDEN: { title: 'Sin permiso', description: 'Tu rol no puede realizar esta operación de devolución.' },
  REFUND_SECOND_APPROVER_REQUIRED: { title: 'Se requiere otro supervisor', description: 'Un supervisor distinto de quien solicitó la devolución debe confirmar el abono.' },
  REFUND_STOCK_MISSING: { title: 'No se registró la devolución', description: 'Algunos productos no se pueden reintegrar al inventario. Elige otro destino para los productos marcados.' },
  REFUND_STOCK_UNMANAGED: { title: 'No se registró la devolución', description: 'Algunos productos no controlan inventario. Elige otro destino para los productos marcados.' },
  REFUND_INVALID_QUANTITY: { title: 'Cantidad no válida', description: 'Revisa las cantidades seleccionadas.' },
  REFUND_LINES: { title: 'Selección no válida', description: 'Revisa los productos seleccionados.' },
  REFUND_DUPLICATE_LINE: { title: 'Producto repetido', description: 'Un producto aparece dos veces en la selección.' },
  REFUND_INVALID_DISPOSITION: { title: 'Destino no válido', description: 'Elige el destino de cada producto.' },
  REFUND_SCOPE: { title: 'Tipo de devolución no válido', description: 'Elige devolución parcial o total.' },
  REFUND_INVALID_INPUT: { title: 'Datos incompletos', description: 'Revisa la selección y el motivo.' },
  REFUND_NOT_VERIFIED: { title: 'Venta sin verificar', description: 'Los importes de la venta no están verificados; no se puede devolver todavía.' },
  REFUND_QUANTITY_EXCEEDED: { title: 'La venta cambió', description: 'Otra devolución reservó unidades. Actualizamos los disponibles: revisa la selección.' },
  REFUND_NOTHING_LEFT: { title: 'No queda nada por devolver', description: 'Todas las unidades ya se devolvieron o están en proceso.' },
  REFUND_PENDING_EXISTS: { title: 'Ya hay una devolución pendiente', description: 'Confirma o cancela la devolución pendiente de esta venta antes de solicitar otra.' },
  REFUND_LINE_NOT_FOUND: { title: 'La venta cambió', description: 'Un producto ya no está disponible. Actualizamos la venta: revisa la selección.' },
  REFUND_NOT_FOUND: { title: 'Devolución no encontrada', description: 'Actualizamos el historial de la venta.' },
  REFUND_INVALID_STATE: { title: 'La devolución cambió de estado', description: 'Actualizamos el historial de la venta.' },
  REFUND_IDEMPOTENCY_CONFLICT: { title: 'Solicitud distinta a la anterior', description: 'Revisa la devolución y envíala de nuevo.' },
  REFUND_WRONG_METHOD: { title: 'Método de pago distinto', description: 'La venta original no se cobró en efectivo, por eso no se puede devolver en efectivo.' },
  REFUND_SALE_NOT_FOUND: { title: 'Venta no encontrada', description: 'Verifica la referencia de la venta.' },
  REFUND_LEGACY_SALE: { title: 'Venta antigua', description: 'Esta venta se registró antes del módulo de devoluciones y no se puede devolver aquí.' },
  REFUND_PAYMENT_UNSUPPORTED: { title: 'Medio de pago no admitido', description: 'Este medio de pago no admite devoluciones desde aquí.' },
  REFUND_FINANCIAL_MISMATCH: { title: 'Importes de la venta inconsistentes', description: 'Los importes de la venta no cuadran; no se registró la devolución.' },
  REFUND_PAYMENT_MISMATCH: { title: 'Pago inconsistente', description: 'El pago de la venta no cuadra; no se registró la devolución.' },
  REFUND_MANAGED_BY_CANCELLATION: {
    title: 'Devolución de una cancelación',
    description: 'Esta devolución se creó al cancelar la venta: confírmala o retírala desde Cancelaciones para cerrar también la conciliación y la nota crédito.'
  },
  REFUND_EXTERNAL_REFERENCE_DUPLICATE: {
    title: 'Comprobante externo repetido',
    description: 'Ese comprobante externo ya está registrado en otra devolución. Revisa la referencia del proveedor.'
  }
}

/** Códigos de la confirmación externa que se corrigen en el campo del comprobante (no como alerta general). */
export const EXTERNAL_REFERENCE_FIELD_CODES: ReadonlySet<string> = new Set(['REFUND_EXTERNAL_REFERENCE_DUPLICATE'])

const UNCERTAIN: Message = {
  title: 'No sabemos si la devolución se registró',
  description: 'La respuesta del servidor no llegó. Verifica el estado antes de reintentar; no cambies los datos de la devolución.'
}
const NOT_RECORDED: Message = {
  title: 'La devolución no se registró',
  description: 'Verificamos la solicitud y no quedó registrada. Puedes reintentar con la misma solicitud (no se duplicará) o descartar el intento.'
}

const message = (code: string | null, serverMessage: string, fallbackTitle: string): Message =>
  (code !== null ? REFUND_ERROR_MESSAGES[code] : undefined) ??
  { title: fallbackTitle, description: serverMessage.trim() || 'Intenta de nuevo.' }

const CASH_ACTIONS: RefundAlertAction[] = ['CHANGE_CASH', 'RELOAD_CASH', 'GO_TO_CASH']

/**
 * Traduce el fallo clasificado por npm-pkg-hook al mensaje y las acciones del flujo.
 * @param failure - Marca del fallo (código, kind, recovery, verifyByKey).
 * @param serverMessage - Mensaje del servidor, para códigos sin traducción.
 * @param verifiedMissing - Ya se verificó por llave y el intento no quedó registrado.
 * @returns Alerta a mostrar.
 */
export function describeRefundFailure (failure: RefundFailure, serverMessage: string, verifiedMissing = false): RefundAlert {
  if (failure.verifyByKey && failure.operation !== 'request') {
    return {
      title: failure.operation === 'cancel' ? 'No sabemos si la cancelación se registró' : 'No sabemos si la confirmación se registró',
      description: 'Actualizamos el historial. Si la devolución sigue pendiente, repite la acción: se reutiliza la misma solicitud y no se duplica.',
      type: 'error',
      actions: [],
      field: null
    }
  }
  if (failure.verifyByKey) {
    return verifiedMissing
      ? { ...NOT_RECORDED, type: 'warning', actions: ['RETRY_SAME_KEY', 'DISCARD'], field: null }
      : { ...UNCERTAIN, type: 'error', actions: ['VERIFY'], field: null }
  }
  const text = message(failure.code, serverMessage, 'No se registró la devolución')
  if (failure.recovery === 'CHANGE_CASH') {return { ...text, type: 'error', actions: CASH_ACTIONS, field: null }}
  if (failure.recovery === 'FIX_INPUT') {return { ...text, type: 'warning', actions: [], field: 'products' }}
  if (failure.kind === 'STATE_STALE' || failure.recovery === 'REFRESH' || failure.recovery === 'NEW_KEY') {
    return { ...text, type: 'warning', actions: [], field: null }
  }
  return { ...text, type: 'error', actions: [], field: null }
}

/** Motivo por el que una caja no puede entregar el efectivo. */
export const CASH_INELIGIBLE_MESSAGES: Readonly<Record<RefundCashIneligibleReason, string>> = {
  NOT_OWNER: 'Abierta por otro operador',
  NOT_OPEN: 'No está abierta',
  INSUFFICIENT: 'Saldo esperado insuficiente',
  NOT_REPRESENTABLE: 'El efectivo no se puede entregar con las denominaciones de esta caja'
}

/** Aviso por línea cuando el servidor rechaza reintegrarla (refundStockLines). */
export const STOCK_FAILURE_MESSAGES: Readonly<Record<RefundStockLine['reason'], string>> = {
  OTHER_STORE: 'No se registró la devolución: este producto pertenece al inventario de otro comercio. Elige un destino sin reintegro.',
  MISSING: 'No se registró la devolución: este producto no está en el inventario. Elige un destino sin reintegro.',
  UNMANAGED: 'No se registró la devolución: este producto no controla inventario. Elige un destino sin reintegro.'
}
