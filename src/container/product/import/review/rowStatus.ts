import type {
 ProductImportIssue, ProductImportRow, ProductImportRowKind 
} from 'npm-pkg-hook'
import type { StatusTag } from 'pkg-components'
import type { ComponentProps } from 'react'

import { CATALOG_STEP, STOCK_STEP } from '../steps'

type Tone = ComponentProps<typeof StatusTag>['tone']

/** Celdas que se corrigen en la tabla del paso 2. */
export type EditableField = 'name' | 'barcode' | 'category' | 'salePrice' | 'unitCost' | 'quantity'
export const EDITABLE_FIELDS: readonly EditableField[] = ['name', 'barcode', 'category', 'salePrice', 'unitCost', 'quantity']
const isEditable = (field: string | null): field is EditableField => EDITABLE_FIELDS.includes(field as EditableField)

/**
 * Validación de una fila vista desde la revisión:
 * - fix:      error que se corrige aquí; impide continuar.
 * - decide:   decisión que se toma aquí (a qué producto corresponde); impide continuar.
 * - later:    información que se completa en un paso posterior; no impide continuar.
 * - warning:  advertencia; no impide continuar.
 * - ready:    lista para importarse.
 * - skipped:  omitida; no se importa.
 */
export type RowValidation = 'fix' | 'decide' | 'later' | 'warning' | 'ready' | 'skipped'

/**
 * Paso del asistente donde se resuelve cada advertencia pendiente. Debe coincidir con DEFERRED_ISSUES y las
 * esperas del backend (evaluate-row.ts): un error de un paso posterior no bloquea la fila, la deja por decidir.
 */
const ISSUE_STEP: Readonly<Record<string, number>> = {
  ADJUST_REASON_REQUIRED: STOCK_STEP,
  CATEGORY_AMBIGUOUS: CATALOG_STEP,
  CATEGORY_UNRESOLVED: CATALOG_STEP,
  CATEGORY_REQUIRED: CATALOG_STEP,
  CATEGORY_NOT_FOUND: CATALOG_STEP,
  SUPPLIER_UNRESOLVED: CATALOG_STEP,
  SUPPLIER_NOT_FOUND: CATALOG_STEP,
  SUPPLIER_INACTIVE: CATALOG_STEP,
  COST_REQUIRED: STOCK_STEP,
  PURCHASE_DOCUMENT_REQUIRED: STOCK_STEP,
  PURCHASE_DOCUMENT_UNKNOWN: STOCK_STEP,
  PURCHASE_DOCUMENT_SUPPLIER: STOCK_STEP,
  TAX_UNKNOWN: STOCK_STEP,
  // D-01: impuesto de la línea de compra (espejo de DEFERRED_ISSUES del backend).
  PURCHASE_TAX_REQUIRED: STOCK_STEP,
  PURCHASE_TAX_UNKNOWN: STOCK_STEP,
  PURCHASE_TAX_INVALID: STOCK_STEP,
  PURCHASE_DESTINATION_REQUIRED: STOCK_STEP,
  COST_INCLUDES_TAX_INVALID: STOCK_STEP
}

/** Texto corto de lo que queda para después; el mensaje completo del servidor va en el detalle. */
const LATER_TEXT: Readonly<Record<string, string>> = {
  ADJUST_REASON_REQUIRED: 'Falta el motivo de la baja: escríbelo aquí o en el paso 4',
  CATEGORY_AMBIGUOUS: 'Elegirás la categoría en el paso 3',
  CATEGORY_UNRESOLVED: 'Resolverás la categoría en el paso 3',
  CATEGORY_REQUIRED: 'Elegirás la categoría en el paso 3',
  CATEGORY_NOT_FOUND: 'Elegirás otra categoría en el paso 3',
  SUPPLIER_UNRESOLVED: 'Resolverás el proveedor en el paso 3',
  SUPPLIER_NOT_FOUND: 'Elegirás otro proveedor en el paso 3',
  SUPPLIER_INACTIVE: 'Elegirás otro proveedor en el paso 3',
  COST_REQUIRED: 'Indica el costo o elige la entrada en el paso 4',
  PURCHASE_DOCUMENT_REQUIRED: 'Completarás la factura del proveedor en el paso de inventario',
  PURCHASE_DOCUMENT_UNKNOWN: 'Revisarás la factura en el paso de inventario',
  PURCHASE_DOCUMENT_SUPPLIER: 'Revisarás la factura en el paso de inventario',
  TAX_UNKNOWN: 'Elegirás el impuesto en el paso de inventario',
  PURCHASE_TAX_REQUIRED: 'Indicarás el IVA de compra de la factura en el paso de inventario',
  PURCHASE_TAX_UNKNOWN: 'Elegirás el IVA de compra en el paso de inventario',
  PURCHASE_TAX_INVALID: 'Corregirás el IVA de compra en el paso de inventario',
  PURCHASE_DESTINATION_REQUIRED: 'Indicarás si lo vendes con IVA en el paso de inventario',
  COST_INCLUDES_TAX_INVALID: 'Indicarás si el costo incluye IVA en el paso de inventario'
}

/** Paso posterior donde se resuelve una incidencia; null si se resuelve aquí. Los errores siempre se corrigen aquí. */
export const laterStepOf = (issue: ProductImportIssue): number | null =>
  issue.level === 'WARNING' ? ISSUE_STEP[issue.code] ?? null : null

export const laterText = (issue: ProductImportIssue): string => LATER_TEXT[issue.code] ?? issue.message

/** Preguntas del servidor sobre un producto que ya existe (evaluate-row.ts): se responden en este paso. */
export const EXISTING_STOCK = 'EXISTING_STOCK_DECISION'
export const EXISTING_PRICE = 'EXISTING_PRICE_DECISION'

/** La fila ofrece elegir a qué producto corresponde; en las ya marcadas como nuevas, para poder rectificar. */
export const needsMatch = (row: ProductImportRow): boolean => row.kind === 'AMBIGUOUS' || (row.kind === 'NEW' && row.matches.length > 0)
export const isExistingRow = (row: ProductImportRow): boolean => row.kind === 'EXISTING' || (row.action === 'UPDATE' && Boolean(row.matchProductId))

export interface RowStatus {
  validation: RowValidation
  label: string
  tone: Tone
  /** Una línea: qué pasa. El detalle completo va en el panel de la fila. */
  reason: string
  /** Celda a corregir, si el problema está en una. */
  field: EditableField | null
}

const DUPLICATE_NAME = 'DUPLICATE_NAME_IN_FILE'

/** Clasifica una fila para la revisión sin repetir la lógica del servidor: se apoya en su estado y en el nivel de cada incidencia. */
export const rowStatus = (row: ProductImportRow): RowStatus => {
  if (row.state === 'SKIPPED') {return { validation: 'skipped', label: 'Omitido', tone: 'expired', reason: 'No se importará', field: null }}
  const error = row.issues.find(issue => issue.level === 'ERROR')
  if (row.state === 'BLOCKED' || error) {
    const first = error ?? row.issues[0]
    return { validation: 'fix', label: 'Corregir', tone: 'failed', reason: first?.message ?? 'Revisa los datos de la fila', field: isEditable(first?.field ?? null) ? first?.field as EditableField : null }
  }
  if (row.state === 'NEEDS_DECISION') {
    if (row.kind === 'AMBIGUOUS') {return { validation: 'decide', label: 'Por decidir', tone: 'pending', reason: 'Elige si es un producto de tu catálogo o uno nuevo', field: null }}
    const existing = row.issues.find(issue => issue.code === EXISTING_STOCK) ?? row.issues.find(issue => issue.code === EXISTING_PRICE)
    if (existing) {return { validation: 'decide', label: 'Por decidir', tone: 'pending', reason: existing.message, field: null }}
    const here = row.issues.find(issue => issue.level === 'WARNING' && laterStepOf(issue) === null && issue.code !== 'COST_ABOVE_PRICE' && issue.code !== 'COST_ZERO')
    const later = row.issues.find(issue => laterStepOf(issue) !== null)
    // No bloquea, pero solo se puede resolver aquí: que no lo tape lo que se completa en otro paso.
    if (later && here?.code === DUPLICATE_NAME) {return { validation: 'warning', label: 'Revisar', tone: 'review', reason: `Nombre repetido: ${here.message}`, field: null }}
    if (here && !later) {return { validation: 'decide', label: 'Por decidir', tone: 'pending', reason: here.message, field: null }}
    return { validation: 'later', label: 'Pendiente', tone: 'submitted', reason: later ? laterText(later) : 'Se completa en un paso posterior', field: null }
  }
  const warning = row.issues.find(issue => issue.level === 'WARNING')
  if (warning) {return { validation: 'warning', label: 'Revisar', tone: 'review', reason: warning.message, field: isEditable(warning.field) ? warning.field : null }}
  return { validation: 'ready', label: 'Lista', tone: 'success', reason: '', field: null }
}

export const KIND_LABEL: Readonly<Record<ProductImportRowKind, string>> = {
  NEW: 'Nuevo',
  EXISTING: 'Existente',
  DUPLICATE_IN_FILE: 'Duplicado',
  AMBIGUOUS: '¿Ya tienes este producto?'
}
