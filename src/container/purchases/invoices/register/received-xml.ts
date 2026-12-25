import type { ReceivedFiscalDocument, SupplierDocKind } from 'npm-pkg-hook'

import { mediumDate, money } from '../invoice-format'
import { type DraftHeader, headerErrors } from './invoice-draft'

/** El servidor rechaza un XML mayor; se avisa antes de subirlo. */
export const MAX_XML_BYTES = 10 * 1024 * 1024

/** NIT o cédula sin puntos, espacios ni dígito de verificación. */
const plainId = (value: string | null | undefined): string => String(value ?? '').split('-')[0].replace(/\D/g, '')

const INVOICE_CODES = new Set(['01', '02', '03', '04'])
const FINAL_CONSUMER = '222222222222'

/**
 * Tipo de soporte según el código de la DIAN: de él depende que el IVA sea descontable. Un documento equivalente a
 * nombre de consumidor final no identifica al comprador, así que se trata como tiquete.
 */
export const docKindFromXml = (document: ReceivedFiscalDocument): SupplierDocKind => {
  if (document.typeCode !== null && INVOICE_CODES.has(document.typeCode)) {return 'ELECTRONIC_INVOICE'}
  if (document.typeCode === '05') {return 'SUPPORT_DOCUMENT'}
  const buyer = plainId(document.customer.documentNumber)
  return buyer === '' || buyer === FINAL_CONSUMER ? 'POS_TICKET' : 'EQUIVALENT_DOCUMENT'
}

/**
 * Datos del encabezado que trae el XML. El número oficial incluye el prefijo (`FE1024`): aquí van separados.
 * @param document
 * @returns Encabezado para el borrador.
 */
export const headerFromXml = (document: ReceivedFiscalDocument): DraftHeader => {
  const full = document.number.trim()
  const prefix = document.prefix && full.startsWith(document.prefix) && full.length > document.prefix.length ? document.prefix : /^([A-Za-z]{1,10})\d+$/.exec(full)?.[1] ?? ''
  const issueDate = document.issueDate.slice(0, 10)
  const dueDate = document.dueDate?.slice(0, 10) ?? ''
  return { docKind: docKindFromXml(document), docPrefix: prefix.toUpperCase(), docNumber: full.slice(prefix.length), cufe: document.code.trim(), issueDate, dueDate: dueDate >= issueDate ? dueDate : '' }
}

/**
 * Motivo por el que el XML no puede llenar esta factura; null si sirve.
 * @param document
 * @param supplierDocNumber Documento del proveedor elegido.
 * @param today AAAA-MM-DD del negocio.
 */
export const xmlProblem = (document: ReceivedFiscalDocument, supplierDocNumber: string | null | undefined, today: string): string | null => {
  if (document.kind !== 'INVOICE') {return 'El archivo es una nota, no una factura. Regístrala desde el detalle de la factura que corrige.'}
  if (document.currency !== 'COP') {return `La factura está en ${document.currency}. Solo se registran compras en pesos colombianos.`}
  const expected = plainId(supplierDocNumber)
  if (expected === '' || plainId(document.supplier.documentNumber) !== expected) {
    return `La factura es de ${document.supplier.name || 'otro proveedor'} (NIT ${document.supplier.documentNumber || 'sin indicar'}) y no coincide con el proveedor elegido. Cambia el proveedor o revisa su documento.`
  }
  const [issue] = Object.values(headerErrors(headerFromXml(document), today))
  return issue ? `Los datos del archivo no son válidos: ${issue}.` : null
}

/** Decimal exacto en centavos; lo que el XML trae después del centavo se redondea. Null si no es un número. */
const cents = (value: string): bigint | null => {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value.trim())
  if (!match) {return null}
  const digits = (match[3] ?? '').padEnd(3, '0')
  const amount = BigInt(match[2]) * BigInt(100) + BigInt(digits.slice(0, 2)) + BigInt(digits[2] >= '5' ? 1 : 0)
  return match[1] ? -amount : amount
}
/** Hasta un peso es el redondeo por línea; importes ilegibles nunca se dan por iguales. */
const ONE_PESO = BigInt(100)
const compareMoney = (left: string, right: string): 'SAME' | 'ROUNDING' | 'DIFFERENT' => {
  const [a, b] = [cents(left), cents(right)]
  if (a === null || b === null) {return 'DIFFERENT'}
  const difference = a > b ? a - b : b - a
  return difference === BigInt(0) ? 'SAME' : difference <= ONE_PESO ? 'ROUNDING' : 'DIFFERENT'
}

export interface XmlDifference { label: string, xml: string, registered: string }
export interface XmlCheck {
  differences: XmlDifference[]
  /** Importes que difieren en un peso o menos: se informan, no exigen confirmar. */
  rounding: XmlDifference[]
  /** Datos que no se pudieron comparar. */
  notCompared: string[]
}

/**
 * Compara lo que se va a registrar con el XML del proveedor.
 * @param document
 * @param header Datos del documento en pantalla.
 * @param totals Impuesto y total calculados por el servidor; null si no se pudieron calcular.
 * @returns Diferencias, redondeos y datos sin comparar; todos vacíos si todo coincide.
 */
export const compareWithXml = (document: ReceivedFiscalDocument, header: DraftHeader, totals: { tax: string, total: string } | null): XmlCheck => {
  const check: XmlCheck = { differences: [], rounding: [], notCompared: [] }
  const text = (label: string, xml: string, registered: string, show: (value: string) => string = value => value) => {
    if (xml.trim().toUpperCase() !== registered.trim().toUpperCase()) {check.differences.push({ label, xml: xml.trim() ? show(xml.trim()) : 'sin dato', registered: registered.trim() ? show(registered.trim()) : 'sin dato' })}
  }
  text('Número', document.number, `${header.docPrefix.trim()}${header.docNumber.trim()}`)
  text('Fecha de emisión', document.issueDate.slice(0, 10), header.issueDate, mediumDate)
  text('CUFE / CUDE', document.code, header.cufe)
  if (!totals) {
    check.notCompared.push('impuesto', 'total')
    return check
  }
  for (const [label, xml, registered] of [['Impuestos', document.taxTotal, totals.tax], ['Total', document.total, totals.total]] as const) {
    const result = compareMoney(xml, registered)
    if (result !== 'SAME') {check[result === 'ROUNDING' ? 'rounding' : 'differences'].push({ label, xml: money(xml), registered: money(registered) })}
  }
  return check
}

/** Hay algo que una persona debe revisar antes de registrar. */
export const needsXmlConfirmation = (check: XmlCheck): boolean => check.differences.length > 0 || check.notCompared.length > 0
