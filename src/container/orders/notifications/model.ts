import type {
 ChannelState, NoticeVariable, OrderNotice 
} from './graphql'

export type NoticeTone = 'success' | 'info' | 'neutral' | 'warning' | 'danger'
export interface NoticeView { label: string, detail: string, tone: NoticeTone }

/** Motivos en lenguaje del comercio (notification-policy.ts del servidor). */
const REASONS: Record<string, string> = {
  NO_CLIENT: 'El pedido no tiene un cliente asignado.',
  NO_PHONE: 'El cliente no tiene número de teléfono.',
  INVALID_PHONE: 'El número del cliente no es válido para WhatsApp.',
  OPTED_OUT: 'El cliente pidió no recibir avisos.',
  USER: 'Alguien del equipo decidió no avisar este cambio.',
  SETTINGS_OFF: 'Los avisos de esta etapa se desactivaron antes de enviarlo.',
  REPLACED: 'Se envió otro aviso manual en su lugar.',
  CHANNEL_LOCKED: 'El plan actual no incluye WhatsApp.',
  MOVED: 'El pedido cambió de etapa antes de enviarlo.',
  EXPIRED: 'Pasó demasiado tiempo y ya no era útil.',
  ORDER_CLOSED: 'El pedido fue rechazado o devuelto.',
  NOT_CONNECTED: 'WhatsApp no está conectado.',
  SERVICE_DOWN: 'WhatsApp no está disponible en este momento.',
  RATE_LIMITED: 'Se enviaron muchos avisos en poco tiempo. Saldrá en unos minutos.',
  NOT_ON_WHATSAPP: 'El número del cliente no tiene WhatsApp.',
  REJECTED: 'WhatsApp no aceptó el mensaje.',
  NO_CONFIRMATION: 'WhatsApp no confirmó el envío. Revisa el chat antes de volver a escribirle.',
  INTERRUPTED: 'El envío se interrumpió. Revisa el chat antes de volver a escribirle.'
}

const FINAL = new Set<OrderNotice['status']>(['SENT', 'UNCONFIRMED', 'FAILED', 'SKIPPED', 'OBSOLETE'])
/** Un aviso cerrado no vuelve a estar por enviar: esa lectura es anterior. */
export const isOlderReading = (known: OrderNotice | undefined, read: OrderNotice): boolean =>
  known?.id === read.id && FINAL.has(known.status) && !FINAL.has(read.status)

export function noticeView (notice: Pick<OrderNotice, 'status' | 'reason'>): NoticeView {
  const detail = notice.reason ? REASONS[notice.reason] ?? '' : ''
  switch (notice.status) {
    case 'PENDING': return notice.reason
      ? { label: 'Aviso en espera', detail: `${detail} Se enviará cuando sea posible.`, tone: 'warning' }
      : { label: 'Aviso por enviar', detail: 'Saldrá en unos segundos.', tone: 'info' }
    case 'SENDING': return { label: 'Enviando aviso', detail: '', tone: 'info' }
    case 'SENT': return { label: 'Aviso enviado', detail: 'WhatsApp recibió el mensaje para entregarlo.', tone: 'success' }
    case 'UNCONFIRMED': return { label: 'Envío sin confirmar', detail, tone: 'warning' }
    case 'FAILED': return { label: 'Aviso no enviado', detail, tone: 'danger' }
    case 'SKIPPED': return { label: 'No se avisó', detail, tone: 'neutral' }
    default: return { label: 'Aviso descartado', detail, tone: 'neutral' }
  }
}

/** Omisiones que alguien puede corregir. El resto son decisiones: no ocupan espacio en la tarjeta. */
const FIXABLE = new Set(['NO_PHONE', 'INVALID_PHONE'])

/** Indicador de la tarjeta: solo el aviso de la etapa donde está el pedido. */
export function cardNotice (notice: OrderNotice | undefined, columnId: string | null | undefined): NoticeView | null {
  if (!notice || notice.statusId !== columnId || notice.status === 'OBSOLETE') { return null }
  if (notice.status === 'SKIPPED' && !FIXABLE.has(notice.reason ?? '')) { return null }

  return noticeView(notice)
}

export const CHANNEL_TEXT: Record<ChannelState, { label: string, detail: string }> = {
  CONNECTED: { label: 'WhatsApp conectado', detail: '' },
  NO_INTERNET: { label: 'WhatsApp sin conexión a internet', detail: 'Los avisos esperarán hasta que vuelva.' },
  CONNECTING: { label: 'WhatsApp se está conectando', detail: 'Los avisos saldrán cuando termine.' },
  DISCONNECTED: { label: 'WhatsApp no está conectado', detail: 'Los pedidos se mueven igual, pero tus clientes no recibirán avisos.' },
  NOT_LINKED: { label: 'WhatsApp no está conectado', detail: 'Vincula el número de tu comercio para avisar a tus clientes.' },
  UNAVAILABLE: { label: 'WhatsApp no está disponible', detail: 'Los pedidos se mueven igual, pero los avisos no están saliendo.' },
  LOCKED: { label: 'Tu plan no incluye WhatsApp', detail: 'Los avisos no se enviarán.' }
}

/** Qué pasará con el aviso recién programado; no promete lo que WhatsApp no puede cumplir ahora. */
export const UNDO_TEXT: Record<ChannelState | 'UNKNOWN', string> = {
  CONNECTED: 'Avisaremos al cliente',
  UNKNOWN: 'Aviso al cliente programado',
  NO_INTERNET: 'Avisaremos al cliente cuando vuelva internet',
  CONNECTING: 'Avisaremos al cliente cuando WhatsApp se conecte',
  DISCONNECTED: 'Avisaremos al cliente cuando WhatsApp se conecte',
  NOT_LINKED: 'Avisaremos al cliente cuando WhatsApp se conecte',
  UNAVAILABLE: 'Avisaremos al cliente cuando WhatsApp esté disponible',
  LOCKED: 'No avisaremos al cliente: tu plan no incluye WhatsApp'
}

/** Vista previa del editor con datos de ejemplo; el texto definitivo lo arma el servidor. */
export function previewOf (template: string, variables: readonly NoticeVariable[], stageName: string): string {
  const label = stageName.charAt(0).toLocaleUpperCase('es') + stageName.slice(1).toLocaleLowerCase('es')
  const samples = new Map(variables.map(({ key, sample }) => [key, key === 'nombre_etapa' ? label : sample]))

  return template.replace(/\{([^{}]*)\}/g, (match, key: string) => samples.get(key) ?? match)
}

export function insertAt (text: string, token: string, start: number, end: number): { text: string, caret: number } {
  return { text: text.slice(0, start) + token + text.slice(end), caret: start + token.length }
}
