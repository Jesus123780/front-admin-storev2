import type { PurchaseDestination, SupplierDocKind } from 'npm-pkg-hook'

/**
 * Borrador del registro de factura de proveedor y sus validaciones por paso.
 * Las reglas replican las del backend (`validateHeader` y precios de línea) solo para avisar antes;
 * el servidor sigue siendo quien decide.
 */

export type PurchaseFlow = 'RECEIVED' | 'DIRECT'

export interface DraftRow {
  /** Clave estable: línea de recepción (RECEIVED) o `TIPO:unidad` (DIRECT). */
  key: string
  unitType?: 'PRODUCT' | 'EXTRA'
  unitId?: string
  receiptLineId: string
  receiptNumber: number | null
  label: string
  reference: string | null
  /** Unidades pendientes de facturar (RECEIVED); null en compra directa. */
  pending: number | null
  /** Costo de la recepción (RECEIVED), para comparar con el facturado. */
  receivedCost: string | null
  include: boolean
  qty: number
  unitPrice: string
  taxCode: string
  taxAmount: string
  destination: PurchaseDestination | null
}

export interface DraftHeader {
  docKind: SupplierDocKind
  docPrefix: string
  docNumber: string
  cufe: string
  issueDate: string
  dueDate: string
}

export type HeaderField = keyof DraftHeader
export type RowField = 'qty' | 'unitPrice' | 'taxAmount' | 'destination'

export const MAX_DIRECT_QTY = 1_000_000
export const PRICE_PATTERN = /^\d+(\.\d{1,2})?$/

/**
 * «Cómo lo vendes» (destinación de la compra en el backend): define si el IVA pagado se descuenta o se suma al costo.
 * Rótulos en lenguaje del comercio; la descripción aparece en la lista.
 */
export const DESTINATION_OPTIONS: ReadonlyArray<{ value: PurchaseDestination, label: string, hint: string }> = [
  { value: 'TAXED', label: 'Con IVA', hint: 'Cobras IVA cuando lo vendes' },
  { value: 'EXEMPT', label: 'Exento de IVA', hint: 'Lo vendes con IVA del 0 %' },
  { value: 'EXCLUDED', label: 'Excluido de IVA', hint: 'Su venta no lleva IVA' }
]

/**
 * Tarifas de IVA mayores a cero: un proveedor no responsable de IVA no puede cobrarlas
 * (`PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE` del backend). Exento y excluido no cobran IVA.
 */
export const VAT_CHARGING_CODES: ReadonlySet<string> = new Set(['IVA_19', 'IVA_5'])

/**
 * Responsabilidad de IVA del proveedor a una fecha, con la misma elección de versión que el backend (`profileAt`;
 * sin versión vigente se usa la primera). null si no hay perfil.
 * @param profiles Versiones del perfil tributario.
 * @param date AAAA-MM-DD
 * @returns true/false o null.
 */
export const vatResponsibleAt = (profiles: ReadonlyArray<{ vatResponsible: boolean, validFrom: string, validTo: string | null }>, date: string): boolean | null => {
  if (profiles.length === 0) {return null}
  const sorted = [...profiles].sort((a, b) => a.validFrom.localeCompare(b.validFrom))
  const version = sorted.find(item => item.validFrom <= date && (item.validTo === null || item.validTo > date)) ?? sorted[0]
  return version.vatResponsible
}

/** Solo estos documentos soportan IVA descontable (regla R15 del backend); el CUFE/CUDE aplica a los electrónicos. */
export const DOC_KINDS_WITH_CUFE: ReadonlySet<SupplierDocKind> = new Set(['ELECTRONIC_INVOICE', 'SUPPORT_DOCUMENT'])

export const emptyHeader = (): DraftHeader => ({ docKind: 'ELECTRONIC_INVOICE', docPrefix: '', docNumber: '', cufe: '', issueDate: '', dueDate: '' })

/** Normaliza un decimal escrito con coma. */
export const normalizeDecimal = (value: string): string => value.replace(',', '.').trim()

/**
 * Errores del encabezado, por campo, con los mismos límites que el backend.
 * @param header
 * @param today AAAA-MM-DD del negocio
 * @returns Mapa campo → mensaje.
 */
export const headerErrors = (header: DraftHeader, today: string): Partial<Record<HeaderField, string>> => {
  const errors: Partial<Record<HeaderField, string>> = {}
  const number = header.docNumber.trim()
  if (!number) {errors.docNumber = 'Escribe el número de la factura'}
  else if (!/^[A-Za-z0-9-]{1,30}$/.test(number)) {errors.docNumber = 'Solo letras, números y guiones (máximo 30)'}
  if (!/^[A-Za-z0-9]{0,10}$/.test(header.docPrefix.trim())) {errors.docPrefix = 'Solo letras o números (máximo 10)'}
  const cufe = header.cufe.trim()
  if (cufe && !/^[A-Za-z0-9]{20,120}$/.test(cufe)) {errors.cufe = 'Entre 20 y 120 letras o números, sin espacios'}
  if (!header.issueDate) {errors.issueDate = 'Indica la fecha de emisión'}
  else if (header.issueDate > today) {errors.issueDate = 'No puede ser una fecha futura'}
  if (header.dueDate && header.issueDate && header.dueDate < header.issueDate) {errors.dueDate = 'No puede ser anterior a la emisión'}
  return errors
}

/** Filas marcadas, aunque aún no tengan cantidad: lo que el usuario ve como parte de la factura. */
export const includedRows = (rows: readonly DraftRow[]): DraftRow[] => rows.filter(row => row.include)

/** Filas que se enviarán. */
export const selectedRows = (rows: readonly DraftRow[]): DraftRow[] => rows.filter(row => row.include && row.qty > 0)

/**
 * Errores por fila incluida.
 * @param rows
 * @returns Mapa clave de fila → campo → mensaje.
 */
export const rowErrors = (rows: readonly DraftRow[]): Record<string, Partial<Record<RowField, string>>> => {
  const result: Record<string, Partial<Record<RowField, string>>> = {}
  for (const row of rows) {
    if (!row.include) {continue}
    const errors: Partial<Record<RowField, string>> = {}
    const max = row.pending ?? MAX_DIRECT_QTY
    if (!Number.isInteger(row.qty) || row.qty < 1) {errors.qty = 'Escribe al menos 1'}
    else if (row.qty > max) {errors.qty = row.pending === null ? `Máximo ${max}` : `Solo faltan ${max} por facturar`}
    if (!PRICE_PATTERN.test(row.unitPrice)) {errors.unitPrice = row.unitPrice ? 'Usa máximo dos decimales' : 'Escribe el costo unitario'}
    if (row.taxAmount && !PRICE_PATTERN.test(row.taxAmount)) {errors.taxAmount = 'Escribe solo números, con máximo dos decimales'}
    if (!row.destination) {errors.destination = 'Elige cómo vendes este producto'}
    if (Object.keys(errors).length) {result[row.key] = errors}
  }
  return result
}

/** Base de la línea en centavos (precio × cantidad), o null si el precio no es válido. */
export const lineBaseMinor = (row: Pick<DraftRow, 'qty' | 'unitPrice'>): bigint | null => {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(row.unitPrice)
  if (!match || !Number.isInteger(row.qty) || row.qty < 1) {return null}
  return (BigInt(match[1]) * BigInt(100) + BigInt((match[2] ?? '').padEnd(2, '0'))) * BigInt(row.qty)
}

/** Estado del cálculo de impuestos en el servidor. `UNAVAILABLE`: el usuario no tiene permiso para la vista previa. */
export type TaxCalculation = 'LOADING' | 'READY' | 'ERROR' | 'UNAVAILABLE'

/** Por qué una línea aún no tiene impuesto calculado. Sin cantidad o costo no se pide: nunca es «Calculando…». */
export const missingTaxText = (row: Pick<DraftRow, 'include' | 'qty' | 'unitPrice'>, calculation: TaxCalculation): string => {
  if (!row.include) {return '—'}
  if (!Number.isInteger(row.qty) || row.qty < 1) {return 'Falta la cantidad'}
  if (lineBaseMinor(row) === null) {return 'Falta el costo'}
  if (calculation === 'ERROR') {return 'No se pudo calcular'}
  if (calculation === 'UNAVAILABLE') {return 'Al registrar'}
  return calculation === 'LOADING' ? 'Calculando…' : '—'
}

export interface StepState {
  /** El paso tiene todo lo necesario para avanzar. */
  complete: boolean
  /** Mensaje que explica por qué no se puede avanzar. */
  blocker: string | null
}

/**
 * Campo de la primera fila con un problema, en orden de lectura (fila, luego columna), para llevar el foco ahí.
 * @param rows Filas en pantalla.
 * @param errors Errores por fila.
 * @param issues Código de rechazo del servidor por fila.
 * @returns Nombre del control (atributo `name`) o null.
 */
export const firstProblemField = (
  rows: readonly DraftRow[], errors: Record<string, Partial<Record<RowField, string>>>, issues: ReadonlyMap<string, string>
): string | null => {
  for (const row of rows) {
    if (!row.include) {continue}
    const rowErrors = errors[row.key] ?? {}
    if (rowErrors.qty) {return `qty-${row.key}`}
    if (rowErrors.unitPrice) {return `price-${row.key}`}
    const issue = issues.get(row.key)
    if (issue === 'PURCHASE_TAX_MISMATCH') {return `tax-amount-${row.key}`}
    if (issue) {return `tax-${row.key}`}
    if (rowErrors.taxAmount) {return `tax-amount-${row.key}`}
    if (rowErrors.destination) {return `destination-${row.key}`}
  }
  return null
}

/** Mensaje para PURCHASE_SUPPLIER_PROFILE_MISSING: sin perfil tributario no se puede liquidar el impuesto. */
export const SUPPLIER_PROFILE_MISSING_MESSAGE = 'El proveedor no tiene perfil tributario: complétalo en Proveedores antes de registrar'

/**
 * Motivo corto por el que el servidor rechazaría una línea de la vista previa.
 * @param code Código `issue` de la línea.
 * @returns Texto corto de la línea.
 */
export const lineIssueMessage = (code: string): string => {
  if (code === 'PURCHASE_TAX_MISMATCH') {return 'El valor del impuesto no coincide con la tarifa'}
  if (code === 'PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE') {return 'Este proveedor no puede cobrar IVA'}
  if (code === 'PURCHASE_SUPPLIER_PROFILE_MISSING') {return 'Al proveedor le falta su información tributaria'}
  if (code === 'PURCHASE_LINE_PRICE_INVALID') {return 'El costo unitario no es válido'}
  return 'Esta línea no se puede registrar así'
}

/**
 * Mensaje de bloqueo de la revisión según los códigos de la vista previa. Prioridad: perfil faltante,
 * proveedor no responsable de IVA, diferencia de impuesto, otras validaciones de línea.
 * @param codes Códigos `issue` de las líneas incluidas.
 * @returns Mensaje de bloqueo.
 */
const taxIssueBlocker = (codes: readonly string[]): string => {
  if (codes.includes('PURCHASE_SUPPLIER_PROFILE_MISSING')) {return SUPPLIER_PROFILE_MISSING_MESSAGE}
  if (codes.includes('PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE')) {return 'El proveedor no es responsable de IVA: quita el impuesto de las líneas marcadas'}
  if (codes.includes('PURCHASE_TAX_MISMATCH')) {return 'Hay impuestos fuera de la tolerancia permitida'}
  return 'Hay productos que no se pueden registrar: revisa los marcados'
}

/**
 * Estado de cada paso en orden: proveedor, documento, mercancía, revisión.
 * @param input
 * @param input.flow
 * @param input.thirdPartyId
 * @param input.supplierConfirmed
 * @param input.supplierChecking
 * @param input.header
 * @param input.rows
 * @param input.today
 * @param input.prefillPending
 * @param input.taxIssues
 * @param input.taxIssueCodes
 * @returns Estados de los cuatro pasos.
 */
export const stepStates = (input: {
  flow: PurchaseFlow
  thirdPartyId: string
  supplierConfirmed: boolean
  supplierChecking: boolean
  header: DraftHeader
  rows: readonly DraftRow[]
  today: string
  prefillPending: boolean
  /** Líneas que el servidor rechazaría (vista previa), p. ej. diferencia de impuesto. */
  taxIssues: number
  /** Códigos `issue` de esas líneas; definen el mensaje de bloqueo. */
  taxIssueCodes?: readonly string[]
}): [StepState, StepState, StepState, StepState] => {
  const supplier: StepState = !input.thirdPartyId
    ? { complete: false, blocker: 'Selecciona el proveedor' }
    : input.supplierChecking
      ? { complete: false, blocker: 'Confirmando el proveedor…' }
      : !input.supplierConfirmed
        ? { complete: false, blocker: 'El proveedor no se pudo confirmar como activo' }
        : { complete: true, blocker: null }
  const headerFailures = Object.keys(headerErrors(input.header, input.today)).length
  const document: StepState = headerFailures ? { complete: false, blocker: 'Completa los datos del documento' } : { complete: true, blocker: null }
  const selected = selectedRows(input.rows)
  const lineFailures = Object.keys(rowErrors(input.rows)).length
  const lines: StepState = input.prefillPending
    ? { complete: false, blocker: 'Confirmando los productos seleccionados…' }
    : selected.length === 0
      ? { complete: false, blocker: includedRows(input.rows).length > 0 ? 'Escribe la cantidad de los productos' : input.flow === 'DIRECT' ? 'Agrega al menos un producto' : 'Incluye al menos una línea por facturar' }
      : lineFailures
        ? { complete: false, blocker: 'Completa la cantidad, el costo unitario y cómo vendes cada producto' }
        // Un impuesto que el servidor rechazaría se corrige aquí, donde está el dato; no se deja avanzar a la revisión.
        : input.taxIssues
          ? { complete: false, blocker: taxIssueBlocker(input.taxIssueCodes ?? []) }
          : { complete: true, blocker: null }
  const review: StepState = input.taxIssues
    ? { complete: false, blocker: taxIssueBlocker(input.taxIssueCodes ?? []) }
    : { complete: supplier.complete && document.complete && lines.complete, blocker: null }
  return [supplier, document, lines, review]
}
