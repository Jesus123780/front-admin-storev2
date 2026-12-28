import {
 type FiscalDocument, type FiscalDocumentType, type FiscalIntent, getDateFormatter 
} from 'npm-pkg-hook'

import { DOCUMENT_TYPE_LABEL } from '../../fiscal/catalog'
import { documentStatus, intentStatus } from '../../fiscal/presentation'
import {
  arr, formatReceiptMoney, paymentRows, rec, receiptRows, str
} from '../create/receipt/financial-receipt'
import { NON_FISCAL_RECEIPT_LEGEND } from '../create/receipt/nonFiscalLegend'
import type { InvoiceSnapshot } from '../create/sale-invoice-snapshot'
import { CORRECTED_COLUMN_ID } from '../view/model/orderBoard'

/**
 * Modelo del informe completo de una venta (PDF). Es una función pura: recibe lo ya consultado y devuelve secciones
 * listas para pintar. Nada se calcula aquí con cifras propias: los importes salen de los datos persistidos (el
 * comprobante conciliado, las devoluciones, los asientos contables) y se formatean sin pasar por float cuando son
 * unidades menores. Si una fuente no se pudo consultar, su sección lo dice en vez de omitirse en silencio.
 */

export interface ReportRow { label: string, value: string, strong?: boolean, muted?: boolean, href?: string }
export interface ReportColumn { key: string, label: string, flex: number, align?: 'right' }
export interface ReportTable { columns: ReportColumn[], rows: Array<Record<string, string>> }
export interface ReportItem {
  name: string
  total: string
  detail: string
  lines: string[]
  extras: Array<{ label: string, total: string }>
  options: Array<{ group: string, choices: string[] }>
}
export interface ReportBlock { title: string, table: ReportTable }
export interface ReportSection {
  id: string
  title: string
  rows?: ReportRow[]
  table?: ReportTable
  blocks?: ReportBlock[]
  items?: ReportItem[]
  notes?: string[]
  /** Texto cuando la sección no tiene datos o no se pudo consultar. */
  empty?: string
}

export interface OrderReport {
  reference: string
  title: string
  store: { name: string, lines: string[] }
  headerNote: string | null
  generatedLabel: string
  footer: string
  /** null: la venta tiene documento electrónico expedido. */
  nonFiscalLegend: string | null
  sections: ReportSection[]
  /** Avisos que afectan a todo el informe (p. ej. la venta no concilia). */
  warnings: string[]
}

export interface OrderReportInput {
  reference: string
  generatedAt: Date
  /** Comprobante conciliado; null si no se pudo construir (ver `snapshotError`). */
  snapshot: InvoiceSnapshot | null
  snapshotError: string | null
  sale: unknown
  activity: unknown
  statusHistory: unknown
  notes: unknown
  journal: unknown
  payments: unknown
  /** `saleVersionLinks`: con qué venta sigue esta si se corrigió. */
  versions: unknown
  fiscal: unknown
  /** Motivo por el que una fuente no se pudo consultar (permiso, red…). */
  unavailable: Partial<Record<'sale' | 'activity' | 'statusHistory' | 'notes' | 'journal' | 'payments' | 'fiscal', string>>
  texts: { header?: string, footer?: string }
}

const MINOR = /^-?\d{1,16}$/

/** Unidades menores (texto entero, p. ej. "1250000") → importe con formato, sin pasar por float. */
export const minorMoney = (value: unknown): string => {
  const text = str(value)
  if (!MINOR.test(text)) { return '—' }
  const negative = text.startsWith('-')
  const digits = (negative ? text.slice(1) : text).replace(/^0+(?=\d)/, '').padStart(3, '0')
  const decimal = `${digits.slice(0, -2)}.${digits.slice(-2)}`

  return `${negative && digits !== '000' ? '- ' : ''}${formatReceiptMoney(decimal)}`
}

/** Importe decimal exacto en texto ("75000.00") con formato; '—' si no es un importe. */
const exactMoney = (value: unknown): string => {
  const text = str(value)

  return /^-?\d+(\.\d+)?$/.test(text) ? formatReceiptMoney(text) : '—'
}

export const dateTime = (value: unknown): string => {
  const text = str(value)
  if (!text) { return '—' }
  return getDateFormatter().formatDateTime(text, { fallback: text })
}

/** Fecha contable `AAAA-MM-DD` con el patrón del comercio; el día civil no se corre por la zona horaria. */
export const dateOnly = (value: unknown): string => {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(str(value))

  return match ? getDateFormatter().formatDate(match[1]) : str(value) || '—'
}

const CHANNELS: Record<string, string> = { 1: 'Venta en local', 2: 'Pedido online' }
const ACTOR_ROLES: Record<string, string> = { EMPLOYEE: 'Empleado', SUPERADMIN: 'Administrador' }
const SETTLEMENT_STATE: Record<string, string> = {
  UNPAID: 'Sin cobrar', CANCELLED: 'Cancelada', PAID: 'Pagada', PARTIALLY_REFUNDED: 'Devuelta parcialmente', FULLY_REFUNDED: 'Devuelta totalmente'
}
const COMMERCIAL_STATUS: Record<string, string> = {
  NOT_REFUNDED: 'Sin devoluciones', FULLY_REFUNDED: 'Devuelta totalmente', PARTIALLY_REFUNDED: 'Devuelta parcialmente',
  REFUND_PENDING: 'Devolución pendiente', REVIEW_REQUIRED: 'Requiere revisión'
}
const PAYMENT_KINDS: Record<string, string> = {
  CASH: 'Efectivo', CARD: 'Tarjeta', BANK_TRANSFER: 'Transferencia', DIGITAL_WALLET: 'Billetera digital', OTHER: 'Otro', UNKNOWN: 'No identificado'
}
const DIRECTIONS: Record<string, string> = { COLLECTION: 'Cobro', REFUND: 'Reembolso' }
const PAYMENT_STATUS: Record<string, string> = { CONFIRMED: 'Confirmado', PENDING: 'Pendiente', CANCELLED: 'Cancelado', REJECTED: 'Rechazado', FAILED: 'Fallido' }
const JOURNAL_SOURCES: Record<string, string> = {
  SALE_PAYMENT: 'Cobro de venta', REFUND_PAYMENT: 'Devolución', CASH_MOVEMENT: 'Movimiento de caja', CASH_OPENING: 'Apertura de caja',
  CASH_CLOSING_VARIANCE: 'Diferencia de cierre', REVERSAL: 'Reverso', SALE_CORRECTION: 'Corrección de medio de pago', ADJUSTMENT: 'Ajuste'
}
const DELIVERY_MODES: Record<string, string> = {}

const label = (map: Record<string, string>, key: unknown): string => map[str(key)] ?? (str(key) || '—')
const present = (...values: unknown[]): boolean => values.every(value => str(value) !== '')

/** Cada evento financiero igual que lo titula la pantalla de la orden. */
const activityTitle = (item: Record<string, unknown>, corrected: boolean): string => {
  switch (str(item.kind)) {
    case 'REFUND_COMPLETED':
      if (item.cancellation === true) { return 'Venta cancelada y reembolsada' }

      if (corrected) { return 'Revertida por la corrección' }

      return str(item.scope) === 'TOTAL' ? 'Devolución total realizada' : 'Devolución parcial realizada'
    case 'REFUND_PENDING': return 'Reembolso pendiente de confirmar'
    case 'REFUND_REJECTED': return 'Reembolso rechazado'
    case 'ORDER_CANCELLED_UNPAID': return 'Pedido cancelado sin cobro'
    default: return str(item.kind) || 'Movimiento'
  }
}

const unavailable = (input: OrderReportInput, key: keyof OrderReportInput['unavailable'], what: string): string | null => {
  const reason = input.unavailable[key]

  return reason ? `No se pudo consultar ${what}: ${reason}` : null
}

const compact = (rows: Array<ReportRow | null>): ReportRow[] => rows.filter((row): row is ReportRow => row !== null)
const row = (labelText: string, value: unknown, extra: Partial<ReportRow> = {}): ReportRow | null => {
  const text = typeof value === 'string' ? value.trim() : (value === null || value === undefined) ? '' : String(value)

  return text === '' ? null : { label: labelText, value: text, ...extra }
}

const itemsOf = (snapshot: InvoiceSnapshot): ReportItem[] => snapshot.view.items.map(item => ({
  name: `${item.name}${item.free ? ' (Cortesía)' : ''}`,
  total: formatReceiptMoney(item.total),
  detail: `${item.quantity ?? '—'} x ${formatReceiptMoney(item.unitPrice)}${item.sku ? ` · Ref. ${item.sku}` : ''}`,
  lines: [
    ...(item.discountAmount !== null && item.discountAmount > 0 ? [`Descuento del producto: ${formatReceiptMoney(item.discountAmount)}`] : []),
    ...(item.comment ? [`Nota: ${item.comment}`] : [])
  ],
  extras: item.extras.map(extra => ({ label: `${extra.quantity ?? '—'} x ${extra.name}`, total: formatReceiptMoney(extra.total) })),
  options: item.optionals.map(group => ({ group: group.name, choices: group.options.map(option => option.name) }))
}))

export function buildOrderReport (input: OrderReportInput): OrderReport {
  const { snapshot } = input
  const sale = rec(rec(input.sale).data ?? input.sale)
  // Corregir revierte la venta completa por dentro y la registra de nuevo: cambian los rótulos, nunca las cifras.
  const replacedBy = str(rec(input.versions).replacedBy) || null
  const corrected = str(sale.boardColumnId) === CORRECTED_COLUMN_ID || replacedBy !== null
  const warnings: string[] = []
  if (input.snapshotError) { warnings.push(`El comprobante no se pudo conciliar: ${input.snapshotError}. Las cifras de productos y desglose no se incluyen.`) }

  const sections: ReportSection[] = []

  // 1. Datos de la venta ---------------------------------------------------------------------------------------
  const attendant = rec(sale.saleAttendant)
  const table = rec(sale.table)
  const status = rec(sale.statusOrder)
  const saleRows = compact([
    row('Referencia', input.reference, { strong: true }),
    row('Estado operativo', str(status.name) || null),
    row('Canal', CHANNELS[str(sale.channel)] ?? null),
    row('Mesa', present(table.tableName) ? `${str(table.tableName)}${present(table.section) ? ` · ${str(table.section)}` : ''}` : null),
    row('Atendió', present(attendant.name) ? `${str(attendant.name)}${present(attendant.role) ? ` (${label(ACTOR_ROLES, attendant.role)})` : ''}` : null),
    row('Registrada', dateTime(sale.createdAt ?? snapshot?.date?.iso)),
    row('Última actualización', present(sale.updatedAt) ? dateTime(sale.updatedAt) : null),
    row('Ubicación / dirección de entrega', str(sale.locationUser) || null)
  ])
  sections.push({ id: 'sale', title: 'Datos de la venta', rows: saleRows, empty: unavailable(input, 'sale', 'los datos de la venta') ?? undefined })

  // 2. Cliente ---------------------------------------------------------------------------------------------------
  if (snapshot) {
    const client = snapshot.client
    sections.push({
      id: 'client',
      title: 'Cliente',
      rows: client
        ? compact([row('Nombre', client.name), row('Documento', client.document), row('Teléfono', client.phone), row('Dirección', client.address)])
        : [],
      empty: client ? undefined : 'Venta sin cliente registrado.'
    })

    // 3. Productos ------------------------------------------------------------------------------------------------
    sections.push({ id: 'items', title: 'Detalle de productos', items: itemsOf(snapshot), empty: snapshot.view.items.length ? undefined : 'Sin productos.' })

    // 4. Resumen financiero --------------------------------------------------------------------------------------
    const summary = receiptRows(snapshot.view.financials)
    sections.push({
      id: 'summary',
      title: 'Resumen financiero',
      rows: summary.map(item => ({
        label: item.label === 'Total a cobrar en POS' ? 'Total registrado en POS' : item.label,
        value: item.value ? `${item.effect === 'SUBTRACT' ? '- ' : ''}${item.value}` : '',
        strong: item.effect === 'TOTAL'
      }))
    })
    warnings.push(...snapshot.view.financials.warnings)

    // 5. Domicilio y reparto ------------------------------------------------------------------------------------
    const delivery = snapshot.view.financials.settlement
    if (delivery) {
      const classified = delivery.classification === 'CLASSIFIED'
      sections.push({
        id: 'delivery',
        title: 'Domicilio y reparto del cobro',
        rows: compact([
          row('Clasificación', classified ? 'Con condiciones de domicilio registradas' : 'Sin domicilio clasificado (venta en local o histórica)'),
          row('Modalidad', snapshot.view.financials.deliveryLabel ?? label(DELIVERY_MODES, delivery.mode)),
          row('Mercancía (neto)', exactMoney(delivery.merchandiseNet)),
          row('Cobro de domicilio en POS', exactMoney(delivery.posCharge)),
          classified ? row('Tarifa al cliente', exactMoney(delivery.customerFee)) : null,
          classified ? row('Cargo externo (repartidor)', exactMoney(delivery.externalCharge)) : null,
          row('Propina', exactMoney(delivery.tip)),
          row('Total cobrado en POS', exactMoney(delivery.checkoutTotal), { strong: true }),
          classified ? row('Total del cliente (incluye pago externo)', exactMoney(delivery.customerTotal)) : null,
          classified ? row('Ingreso del comercio por domicilio', exactMoney(delivery.deliveryRevenue)) : null,
          classified ? row('Ingreso total del comercio', exactMoney(delivery.merchantRevenue)) : null,
          classified ? row('A pagar a terceros', exactMoney(delivery.thirdPartyPayable)) : null,
          classified ? row('Costo del domicilio a cargo del comercio', exactMoney(delivery.merchantCost)) : null,
          classified && (delivery.policyVersion !== null && delivery.policyVersion !== undefined) ? row('Versión de la política', String(delivery.policyVersion), { muted: true }) : null
        ])
      })
    }

    // 6. Pago --------------------------------------------------------------------------------------------------------
    sections.push({ id: 'payment', title: 'Pago', rows: paymentRows(snapshot.view.payment).map(item => ({ label: item.label, value: item.value })) })
  } else {
    sections.push({ id: 'items', title: 'Detalle de productos y desglose financiero', empty: input.snapshotError ?? 'Comprobante no disponible.' })
  }

  // 7. Pagos registrados (quién cobró, en qué caja) ------------------------------------------------------------
  const evidence = arr(input.payments).map(rec)
  sections.push({
    id: 'payments',
    title: 'Pagos registrados',
    table: evidence.length
      ? {
          columns: [
            { key: 'when', label: 'Fecha', flex: 2 }, { key: 'kind', label: 'Medio', flex: 2 }, { key: 'type', label: 'Tipo', flex: 1.4 },
            { key: 'amount', label: 'Importe', flex: 1.6, align: 'right' }, { key: 'detail', label: 'Efectivo', flex: 2.4 }, { key: 'who', label: 'Registró / caja', flex: 2.8 }
          ],
          rows: evidence.map(payment => ({
            when: dateTime(payment.confirmedAt),
            kind: `${label(PAYMENT_KINDS, payment.paymentKind)}${present(payment.methodNameSnapshot) ? ` · ${str(payment.methodNameSnapshot)}` : ''}`,
            type: `${corrected && str(payment.direction) === 'REFUND' ? 'Reversión' : label(DIRECTIONS, payment.direction)} · ${label(PAYMENT_STATUS, payment.status)}`,
            amount: minorMoney(payment.settlementAmountMinor),
            detail: str(payment.paymentKind) === 'CASH'
              ? `Recibido ${minorMoney(payment.cashTenderedMinor)} · vuelto ${minorMoney(payment.cashChangeMinor)}${str(payment.roundingDeltaMinor) && str(payment.roundingDeltaMinor) !== '0' ? ` · redondeo ${minorMoney(payment.roundingDeltaMinor)}` : ''}`
              : '—',
            who: [str(payment.actorEmployeeName) || str(payment.actorName), label(ACTOR_ROLES, payment.actorRole) !== '—' ? `(${label(ACTOR_ROLES, payment.actorRole)})` : '', present(payment.registerName) ? `· ${str(payment.registerName)}` : ''].filter(Boolean).join(' ') || '—'
          }))
        }
      : undefined,
    empty: evidence.length ? undefined : unavailable(input, 'payments', 'los pagos registrados') ?? 'Sin pagos registrados.'
  })

  // 8. Estado financiero y devoluciones -----------------------------------------------------------------------
  const settlement = rec(sale.settlement)
  const refund = rec(sale.refundSummary)
  const refundRows = compact([
    row('Estado financiero', corrected ? 'Corregida' : present(settlement.state) ? label(SETTLEMENT_STATE, settlement.state) : null, { strong: true }),
    row('Venta real', replacedBy, { strong: true }),
    present(settlement.originalMinor) ? row('Importe original', minorMoney(settlement.originalMinor)) : null,
    present(settlement.confirmedRefundMinor) ? row(corrected ? 'Revertido por la corrección' : 'Devuelto (confirmado)', minorMoney(settlement.confirmedRefundMinor)) : null,
    present(settlement.pendingRefundMinor) && str(settlement.pendingRefundMinor) !== '0' ? row('Devolución pendiente', minorMoney(settlement.pendingRefundMinor)) : null,
    present(settlement.netMinor) ? row(corrected ? 'Neto en esta versión' : 'Neto de la venta', minorMoney(settlement.netMinor), { strong: true }) : null,
    (settlement.returnedUnits !== null && settlement.returnedUnits !== undefined) ? row(corrected ? 'Unidades revertidas' : 'Unidades devueltas', String(settlement.returnedUnits)) : null,
    present(settlement.lastRefundAt) ? row(corrected ? 'Fecha de la reversión' : 'Última devolución', dateTime(settlement.lastRefundAt)) : null,
    present(refund.commercialStatus) ? row('Estado comercial', corrected && str(refund.commercialStatus) === 'FULLY_REFUNDED' ? 'Corregida' : label(COMMERCIAL_STATUS, refund.commercialStatus)) : null,
    present(refund.effectiveMerchandiseMinor) ? row(corrected ? 'Mercancía efectiva en esta versión' : 'Mercancía efectiva (tras devoluciones)', minorMoney(refund.effectiveMerchandiseMinor)) : null,
    (refund.confirmedRefundCount !== null && refund.confirmedRefundCount !== undefined) ? row(corrected ? 'Reversiones confirmadas / pendientes / canceladas' : 'Devoluciones confirmadas / pendientes / canceladas', `${refund.confirmedRefundCount} / ${refund.pendingRefundCount ?? 0} / ${refund.cancelledRefundCount ?? 0}`) : null,
    (refund.verified !== null && refund.verified !== undefined) ? row(corrected ? 'Conciliación de la reversión' : 'Conciliación de la devolución', refund.verified === true ? 'Verificada' : 'Con diferencias') : null,
    (refund.kardexVerified !== null && refund.kardexVerified !== undefined) ? row('Inventario repuesto (kardex)', refund.kardexVerified === true ? 'Verificado' : 'Con diferencias') : null,
    ...arr(refund.issues).map((issue, index) => row(index === 0 ? 'Diferencias detectadas' : '', str(issue))),
    ...arr(refund.stockIssues).map((issue, index) => row(index === 0 ? 'Diferencias de inventario' : '', str(issue)))
  ])
  const refundLines = arr(refund.lines).map(rec)
  const refundTaxes = arr(refund.confirmedTaxes).map(rec)
  sections.push({
    id: 'refunds',
    title: corrected ? 'Estado financiero y corrección' : 'Estado financiero y devoluciones',
    rows: refundRows,
    table: refundLines.length
      ? {
          columns: [
            { key: 'product', label: 'Producto', flex: 4 }, { key: 'sold', label: 'Vendidas', flex: 1, align: 'right' },
            { key: 'returned', label: corrected ? 'Revertidas' : 'Devueltas', flex: 1, align: 'right' }, { key: 'left', label: 'Restantes', flex: 1, align: 'right' },
            { key: 'restocked', label: 'Repuestas al inventario', flex: 2, align: 'right' }
          ],
          rows: refundLines.map(line => ({
            product: str(line.productName), sold: String(line.soldQuantity ?? '—'), returned: String(line.returnedQuantity ?? '—'),
            left: String(line.remainingQuantity ?? '—'), restocked: `${line.restockedQuantity ?? 0}${line.restockVerified === false ? ' (no verificado)' : ''}`
          }))
        }
      : undefined,
    notes: refundTaxes.length
      ? refundTaxes.map(tax => `Impuesto ${corrected ? 'revertido' : 'devuelto'} ${str(tax.taxCode)} ${str(tax.rate)}%: base ${minorMoney(tax.baseMinor)}, impuesto ${minorMoney(tax.taxMinor)}`)
      : undefined,
    empty: refundRows.length ? undefined : unavailable(input, 'sale', 'el estado de devoluciones') ?? 'Esta venta no tiene devoluciones ni cancelaciones.'
  })

  // 9. Historial financiero ----------------------------------------------------------------------------------------
  const activity = arr(input.activity).map(rec)
  const created = sale.createdAt ?? snapshot?.date?.iso
  const timeline: Array<Record<string, string>> = [
    ...(present(created) ? [{ when: dateTime(created), event: 'Venta registrada', method: '—', amount: '—', who: '—', reason: '—' }] : []),
    ...activity.map(item => ({
      when: dateTime(item.occurredAt),
      event: activityTitle(item, corrected),
      method: str(item.methodName) || '—',
      amount: str(item.kind) === 'ORDER_CANCELLED_UNPAID' ? '—' : `${str(item.kind) === 'REFUND_COMPLETED' ? '- ' : ''}${minorMoney(item.amountMinor)}`.replace('- - ', '- '),
      who: str(item.actorName) || '—',
      reason: str(item.reason) || '—'
    }))
  ]
  sections.push({
    id: 'financial-history',
    title: 'Historial financiero',
    table: timeline.length
      ? {
          columns: [
            { key: 'when', label: 'Fecha', flex: 2 }, { key: 'event', label: 'Evento', flex: 3 }, { key: 'method', label: 'Medio', flex: 1.6 },
            { key: 'amount', label: 'Importe', flex: 1.6, align: 'right' }, { key: 'who', label: 'Responsable', flex: 2 }, { key: 'reason', label: 'Motivo', flex: 2.6 }
          ],
          rows: timeline
        }
      : undefined,
    empty: timeline.length ? undefined : unavailable(input, 'activity', 'el historial financiero') ?? 'Sin movimientos.'
  })

  // 10. Cambios de estado -------------------------------------------------------------------------------------------
  const history = arr(input.statusHistory).map(rec)
  sections.push({
    id: 'status-history',
    title: 'Cambios de estado',
    table: history.length
      ? {
          columns: [{ key: 'when', label: 'Fecha', flex: 2 }, { key: 'from', label: 'De', flex: 2 }, { key: 'to', label: 'A', flex: 2 }, { key: 'who', label: 'Movido por', flex: 2.4 }],
          rows: history.map(item => ({ when: dateTime(item.createdAt), from: str(item.fromStatusName) || 'Inicio', to: str(item.toStatusName) || '—', who: str(item.movedByName) || '—' }))
        }
      : undefined,
    empty: history.length ? undefined : unavailable(input, 'statusHistory', 'los cambios de estado') ?? 'Esta orden aún no ha cambiado de estado.'
  })

  // 11. Contabilidad ------------------------------------------------------------------------------------------------
  const entries = arr(input.journal).map(rec)
  let debit = BigInt(0)
  let credit = BigInt(0)
  const blocks: ReportBlock[] = entries.map(entry => {
    const lines = arr(entry.lines).map(rec)
    for (const line of lines) {
      const d = str(line.debit).replace('.', '')
      const c = str(line.credit).replace('.', '')
      if (MINOR.test(d)) { debit += BigInt(d) }
      if (MINOR.test(c)) { credit += BigInt(c) }
    }

    return {
      title: `Asiento #${str(entry.number)} · ${dateOnly(entry.accountingDate)} · ${corrected && str(entry.sourceType) === 'REFUND_PAYMENT' ? 'Reversión por corrección' : label(JOURNAL_SOURCES, entry.sourceType)} · ${str(entry.status)}${present(entry.reversalOf) ? ' · reversa otro asiento' : ''}${present(entry.reversedBy) ? ' · reversado' : ''}`,
      table: {
        columns: [
          { key: 'account', label: 'Cuenta', flex: 4 }, { key: 'debit', label: 'Débito', flex: 1.6, align: 'right' },
          { key: 'credit', label: 'Crédito', flex: 1.6, align: 'right' }, { key: 'memo', label: 'Detalle', flex: 3 }
        ],
        rows: [
          ...lines.map(line => ({ account: `${str(line.accountCode)} · ${str(line.accountName)}`, debit: exactMoney(line.debit), credit: exactMoney(line.credit), memo: str(line.memo) || '—' })),
          { account: `Total · ${str(entry.description)}`, debit: exactMoney(entry.totalDebit), credit: exactMoney(entry.totalCredit), memo: '' }
        ]
      }
    }
  })
  sections.push({
    id: 'accounting',
    title: 'Contabilidad (libro diario)',
    blocks: blocks.length ? blocks : undefined,
    notes: blocks.length
      ? [`${entries.length} ${entries.length === 1 ? 'asiento' : 'asientos'} de esta venta. Débitos ${minorMoney(debit.toString())} · créditos ${minorMoney(credit.toString())}: ${debit === credit ? 'partida doble cuadrada' : 'NO cuadra, revisar'}.`]
      : undefined,
    empty: blocks.length ? undefined : unavailable(input, 'journal', 'los asientos contables') ?? 'Esta venta no tiene asientos contables registrados.'
  })

  // 12. Facturación electrónica: solo si el comercio la usa o la venta ya tiene documentos ------------------------------
  const fiscal = rec(input.fiscal)
  const documents = arr(fiscal.documents).map(rec)
  // Lo ya expedido se ve por su documento; lo pendiente o detenido, por su obligación y sus motivos.
  const intents = [fiscal.intent, ...arr(fiscal.adjustments)].map(rec).filter(intent => str(intent.status) !== '' && intent.status !== 'ISSUED')
  if (input.unavailable.fiscal || fiscal.enabled === true || documents.length || intents.length) {
    sections.push({
      id: 'fiscal',
      title: 'Facturación electrónica',
      rows: [...documents.flatMap(document => compact([
        row(DOCUMENT_TYPE_LABEL[str(document.docType) as FiscalDocumentType] ?? 'Documento', document.number, { strong: true }),
        row('Estado', documentStatus(document as unknown as FiscalDocument).label),
        row('Expedido', dateTime(document.issuedAt)),
        row(str(document.codeName) || 'Código único', document.code),
        row('Verificar en la DIAN', document.verificationUrl, { href: str(document.verificationUrl) }),
        row('Validez', document.notice),
        row('Verificación', str(document.representationError) && `No se pudo consultar el enlace ni la validez: ${str(document.representationError)}`)
      ])), ...intents.flatMap(intent => {
        const status = intentStatus({ ...intent, reasons: arr(intent.reasons) } as unknown as FiscalIntent)
        return compact([
          row(intent.sourceKind === 'REFUND' ? 'Nota por devolución' : 'Documento de la venta', status.label, { strong: true }),
          row('Detalle', status.help),
          ...arr(intent.reasons).map(reason => row('Motivo', rec(reason).message))
        ])
      })],
      empty: documents.length || intents.length ? undefined : unavailable(input, 'fiscal', 'los documentos electrónicos') ?? 'Esta venta no tiene documentos electrónicos.'
    })
  }

  // 13. Notas --------------------------------------------------------------------------------------------------------
  const notes = arr(input.notes).map(rec)
  sections.push({
    id: 'notes',
    title: 'Notas del pedido',
    notes: notes.length ? notes.map(note => `${dateTime(note.createdAt)} · ${str(note.authorName) || 'Sin autor'}: ${str(note.body)}`) : undefined,
    empty: notes.length ? undefined : unavailable(input, 'notes', 'las notas') ?? 'Sin notas.'
  })

  // 14. Verificación y trazabilidad -------------------------------------------------------------------------------
  sections.push({
    id: 'traceability',
    title: 'Verificación y trazabilidad',
    rows: compact([
      row('Conciliación del comprobante', snapshot ? (snapshot.view.financials.netMatches ? 'Verificada: las partes coinciden con el total cobrado' : 'Con diferencias') : 'No disponible'),
      row('Origen de las cifras', snapshot?.view.financials.source === 'persisted' ? 'Registros persistidos de la venta' : null),
      row('Referencia', input.reference),
      row('Informe generado', dateTime(input.generatedAt.toISOString()))
    ])
  })

  const store = snapshot?.store
  return {
    reference: input.reference,
    title: `Detalle completo de la venta · ${input.reference}`,
    store: {
      name: store?.name ?? 'Comercio',
      lines: [store?.nit ? `NIT: ${store.nit}` : '', store?.address ?? '', store?.phone ? `Tel: ${store.phone}` : ''].filter(Boolean)
    },
    headerNote: input.texts.header?.trim() || null,
    generatedLabel: dateTime(input.generatedAt.toISOString()),
    footer: input.texts.footer?.trim() || 'Gracias por su compra',
    nonFiscalLegend: snapshot ? snapshot.nonFiscalLegend : NON_FISCAL_RECEIPT_LEGEND,
    sections,
    warnings: [...new Set(warnings.filter(Boolean))]
  }
}
