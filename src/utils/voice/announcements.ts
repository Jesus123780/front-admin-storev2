import { toAnnounceableCents } from './sequence'

/** Locución completa de un evento del paquete de voz (eventos.json), con su monto si lo lleva. */
export interface VoiceSegment {
  event: string
  amount?: number
  /** Locución a usar si el paquete instalado no trae este evento (p. ej. pago sin cifras → «Pago recibido»). */
  fallback?: VoiceSegment
}

/** Canal del anuncio: un anuncio nuevo de un canal reemplaza al pendiente del mismo canal. */
export type VoiceChannel = 'total' | 'payment' | 'pending' | 'rejection'

export interface VoiceAnnouncement {
  /** Identidad estable (p. ej. código de venta) para no repetir el aviso por reintentos o renders. */
  id: string
  channel: VoiceChannel
  /** Entre segmentos el reproductor deja 200 ms. Los eventos que el paquete no trae se omiten. */
  segments: readonly VoiceSegment[]
}

/**
 * @param total importe a pagar en COP
 * @returns anuncio o null si el importe no es anunciable (sin él no hay nada que decir)
 */
export function totalAnnouncement (total: unknown): VoiceAnnouncement | null {
  const cents = toAnnounceableCents(total)
  if (cents === null) {return null}
  return { id: `total:${cents}`, channel: 'total', segments: [{ event: 'total', amount: cents / 100 }] }
}

export interface PaymentInput {
  /** Identidad del pago confirmado (código de venta o referencia del abono). */
  id: string
  /** Importe aplicado a la venta, sin el efectivo devuelto. */
  paid?: number | null
  /** Total de la venta; si paid es menor, el pago es un abono. */
  total?: number | null
  /** Cambio a devolver; solo se anuncia si es positivo y el pago no es un abono. */
  change?: number | null
}

/**
 * Solo debe llamarse cuando el servidor confirmó el pago.
 * Orden: pago, cambio (si corresponde) y un único agradecimiento al final.
 */
export function paymentAnnouncement (input: PaymentInput): VoiceAnnouncement {
  // Centavos enteros: el saldo de un abono se resta sin errores de coma flotante.
  const paid = toAnnounceableCents(input.paid)
  const total = toAnnounceableCents(input.total)
  const segments: VoiceSegment[] = []

  if (paid !== null && paid > 0 && total !== null && paid < total) {
    // Abono: importe abonado y saldo pendiente, sin agradecer una compra que no está saldada.
    // Sin locuciones de abono/saldo en el paquete: «Pago recibido por <abono>» y «El total a pagar es de <total>».
    segments.push(
      { event: 'abono', amount: paid / 100, fallback: { event: 'pago', amount: paid / 100 } },
      { event: 'saldo', amount: (total - paid) / 100, fallback: { event: 'total', amount: total / 100 } }
    )
  } else {
    segments.push(paid !== null && paid > 0 ? { event: 'pago', amount: paid / 100, fallback: { event: 'confirmado' } } : { event: 'confirmado' })
    const change = toAnnounceableCents(input.change)
    if (change !== null && change > 0) {segments.push({ event: 'cambio', amount: change / 100 })}
    segments.push({ event: 'gracias' })
  }
  return { id: `payment:${input.id}`, channel: 'payment', segments }
}

/**
 * Cobro con resultado desconocido: «Verifica el estado del pago antes de volver a cobrar».
 * @param reference referencia del intento sin confirmar
 */
export function pendingAnnouncement (reference: string): VoiceAnnouncement {
  return { id: `pending:${reference}`, channel: 'pending', segments: [{ event: 'incierto', fallback: { event: 'pendiente' } }] }
}

/**
 * Rechazo definitivo del cobro (el servidor confirma que no se cobró nada con esa referencia).
 * @param reference referencia del intento rechazado
 * @param hasAlternative true solo si la caja tiene otro medio de pago habilitado
 */
export function rejectionAnnouncement (reference: string, hasAlternative: boolean): VoiceAnnouncement {
  return {
    id: `rejection:${reference}`,
    channel: 'rejection',
    segments: hasAlternative ? [{ event: 'rechazo' }, { event: 'alternativa' }] : [{ event: 'rechazo' }]
  }
}
