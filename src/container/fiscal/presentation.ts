import type {
 FiscalDelivery, FiscalDocument, FiscalIntent, FiscalRange, FiscalRangeAlert, FiscalResult 
} from 'npm-pkg-hook'
import { formatExactMoney, type StatusTone } from 'pkg-components'

import { FISCAL_SETTINGS_PATH } from './catalog'

export interface StatusView {
  label: string
  tone: StatusTone
  /** Qué significa y si alguien debe hacer algo. */
  help: string
}

/**
 * Estado ante la DIAN. Es independiente del estado del pedido y del pago: un rechazo no anula la venta.
 * Solo se dice «validado» con respuesta aceptada en producción.
 */
export const documentStatus = (document: Pick<FiscalDocument, 'status' | 'environment' | 'contingency' | 'reissuable'>): StatusView => {
  switch (document.status) {
    case 'ACCEPTED':
      return document.environment === 'PRODUCTION'
        ? { label: 'Validado por la DIAN', tone: 'success', help: 'La DIAN recibió y validó el documento.' }
        : { label: 'Aceptado en pruebas', tone: 'success', help: 'Documento de prueba: no tiene validez fiscal.' }
    case 'REJECTED':
      return { label: 'Rechazado', tone: 'failed', help: document.reissuable
        ? 'La DIAN lo rechazó. Corrige la causa y expide otro documento; la venta no cambia.'
        : 'La DIAN lo rechazó. Ya se reemplazó, o su reemplazo está en curso.' }
    case 'UNCERTAIN':
      return document.reissuable
        ? { label: 'Número en conflicto', tone: 'review', help: 'La DIAN ya tiene otro documento con este número. Concilia la numeración y expide otro.' }
        : { label: 'Consultando a la DIAN', tone: 'submitted', help: 'Se envió y aún no hay respuesta definitiva. El sistema consulta solo; no lo expidas de nuevo.' }
    case 'SENDING':
      return { label: 'Enviando', tone: 'submitted', help: 'Se está transmitiendo a la DIAN.' }
    default:
      return document.contingency
        ? { label: 'En contingencia', tone: 'review', help: 'La DIAN no está disponible. El documento es entregable y se enviará al restablecerse el servicio.' }
        : { label: 'Por enviar', tone: 'progress', help: 'Está numerado y firmado. El envío es automático.' }
  }
}

/** Un corte de red no es un rechazo: no se sabe si la acción se completó. */
export const resultTone = (result: Pick<FiscalResult, 'success' | 'code'>): 'success' | 'warning' | 'error' =>
  result.success ? 'success' : result.code === 'NETWORK' ? 'warning' : 'error'

/** Estado de la obligación de una venta o devolución, antes de que exista documento. */
export const intentStatus = (intent: Pick<FiscalIntent, 'status' | 'sourceKind' | 'reasons'>): StatusView => {
  const source = intent.sourceKind === 'SALE' ? 'la venta' : 'la devolución'
  switch (intent.status) {
    case 'BLOCKED': return { label: 'Necesita corrección', tone: 'review', help: `No se pudo expedir el documento de ${source}. No se usó ningún número.` }
    case 'SKIPPED': return { label: 'Sin documento', tone: 'expired', help: `No corresponde documento electrónico para ${source}.` }
    case 'ISSUED': return { label: 'Expedido', tone: 'success', help: `El documento de ${source} ya se expidió.` }
    default: return intent.reasons.length > 0
      ? { label: 'En espera', tone: 'pending', help: 'Se expedirá automáticamente cuando se cumpla la condición.' }
      : { label: 'Por expedir', tone: 'progress', help: 'Se expide automáticamente en unos segundos.' }
  }
}

const CLIENT_REASONS = new Set(['CUSTOMER_EMAIL'])
/** El dato que falta está en la configuración fiscal o en la numeración. */
const SETTINGS_REASONS = /^(NOT_ENABLED|ENVIRONMENT|PRODUCTION_LOCKED|ISSUER_INCOMPLETE|SOFTWARE_INCOMPLETE|COURTESY_POLICY|CREDENTIALS|TECHNICAL_KEY|NO_RANGE|RANGE_(INACTIVE|EXPIRED|EXHAUSTED)|NUMBERING_\w+)$/

/**
 * Pantalla donde se corrige la causa. Sin enlace cuando no hay nada que editar: los datos de una venta ya
 * registrada (impuestos, valores) quedan congelados.
 */
export const fixLink = (code: string): { href: string, label: string } | null => {
  if (CLIENT_REASONS.has(code)) {return { href: '/clients/active', label: 'Completar datos del cliente' }}
  if (SETTINGS_REASONS.test(code)) {return { href: FISCAL_SETTINGS_PATH, label: 'Ir a la configuración' }}
  return null
}

const ALERTS: Readonly<Record<FiscalRangeAlert, StatusView>> = {
  EXHAUSTED: { label: 'Agotado', tone: 'failed', help: 'Ya no quedan números. Solicita otra resolución en el portal de la DIAN y crea el rango.' },
  EXPIRED: { label: 'Vencido', tone: 'failed', help: 'La vigencia terminó. Solicita otra resolución en el portal de la DIAN y crea el rango.' },
  LOW: { label: 'Quedan pocos números', tone: 'review', help: 'Solicita otra resolución antes de que se agoten.' },
  EXPIRING: { label: 'Vence pronto', tone: 'review', help: 'La vigencia termina en 30 días o menos.' }
}
const SEVERITY: readonly FiscalRangeAlert[] = ['EXHAUSTED', 'EXPIRED', 'LOW', 'EXPIRING']

/** Estado del rango: primero lo que impide expedir. `today` en AAAA-MM-DD, calendario de Colombia. */
export const rangeStatus = (range: Pick<FiscalRange, 'active' | 'alerts' | 'validFrom'>, today: string): StatusView => {
  if (!range.active) {return { label: 'Cerrado', tone: 'expired', help: 'No expide más documentos.' }}
  const alert = SEVERITY.find(code => range.alerts.includes(code))
  if (alert) {return ALERTS[alert]}
  if (range.validFrom > today) {return { label: 'Aún no vigente', tone: 'pending', help: 'Se usará a partir de su fecha inicial.' }}
  return { label: 'Vigente', tone: 'success', help: 'Disponible para expedir.' }
}

/** Números que quedan, sin perder precisión. */
export const remainingNumbers = (range: Pick<FiscalRange, 'toNumber' | 'nextNumber'>): string => {
  const left = BigInt(range.toNumber) - BigInt(range.nextNumber) + BigInt(1)
  return (left > BigInt(0) ? left : BigInt(0)).toString()
}

/** Importe exacto del documento (texto decimal). */
export const fiscalMoney = (value: string | null | undefined): string => formatExactMoney(value ?? null, { hideZeroCents: true })

const OPERATIONS: Readonly<Record<string, string>> = { SEND: 'Envío', QUERY: 'Consulta' }
const OUTCOMES: Readonly<Record<string, StatusView>> = {
  ACCEPTED: { label: 'Aceptado', tone: 'success', help: '' },
  REJECTED: { label: 'Rechazado', tone: 'failed', help: '' },
  NOT_FOUND: { label: 'La DIAN no lo tiene', tone: 'pending', help: '' },
  QUEUED: { label: 'En cola de la DIAN', tone: 'submitted', help: '' },
  UNREACHABLE: { label: 'Sin conexión', tone: 'review', help: '' },
  SERVICE_FAILURE: { label: 'Sin respuesta definitiva', tone: 'review', help: '' },
  CONFIGURATION: { label: 'Falla de configuración', tone: 'failed', help: '' }
}
export const operationLabel = (operation: string): string => OPERATIONS[operation] ?? operation
export const outcomeStatus = (outcome: string): StatusView => OUTCOMES[outcome] ?? { label: outcome, tone: 'pending', help: '' }

/** Un envío «en curso» que no termina quedó interrumpido: no se sabe si el cliente lo recibió. */
const DELIVERIES: Readonly<Record<FiscalDelivery['status'], StatusView>> = {
  SENDING: { label: 'Sin confirmar', tone: 'pending', help: 'No se sabe si el correo salió. Confírmalo con el cliente antes de reenviarlo.' },
  SENT: { label: 'Enviado', tone: 'success', help: '' },
  FAILED: { label: 'No se envió', tone: 'failed', help: '' },
  SKIPPED: { label: 'Sin correo', tone: 'expired', help: '' }
}
export const deliveryStatus = (status: FiscalDelivery['status']): StatusView => DELIVERIES[status]
