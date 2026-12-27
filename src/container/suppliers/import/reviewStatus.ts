import {
  SUPPLIER_IMPORT_FIELDS, type SupplierImportIssue, type SupplierImportRow, type SupplierImportRowKind, type SupplierImportRowState, type SupplierImportSummary
} from 'npm-pkg-hook'
import { formatNumber } from 'pkg-components'

import type { Tone } from '../../product/import/shared'

export const suppliersText = (count: number) => `${formatNumber(count)} ${count === 1 ? 'proveedor' : 'proveedores'}`
const plural = (count: number, one: string, many: string) => count === 1 ? one : many

/** Qué falta para guardar cada fila. Los estados se reparten el archivo: cada fila está en uno solo. */
export const STATES: ReadonlyArray<{ id: SupplierImportRowState | 'ALL', label: string, tone: 'neutral' | 'success' | 'error' | 'warning', count: (summary: SupplierImportSummary) => number }> = [
  { id: 'ALL', label: 'En el archivo', tone: 'neutral', count: summary => summary.totalRows },
  { id: 'READY', label: 'Listos para guardar', tone: 'success', count: summary => summary.toCreate + summary.toUpdate },
  { id: 'BLOCKED', label: 'Con errores', tone: 'error', count: summary => summary.errorRows },
  { id: 'NEEDS_DECISION', label: 'Por decidir', tone: 'warning', count: summary => summary.decisionRows },
  { id: 'SKIPPED', label: 'Se omiten', tone: 'neutral', count: summary => summary.skippedRows }
]
/** De dónde viene cada fila: es otra pregunta. Uno que ya existe también puede tener errores, por eso se filtra aparte. */
export const KINDS: ReadonlyArray<{ id: SupplierImportRowKind, label: string, count: (summary: SupplierImportSummary) => number }> = [
  { id: 'NEW', label: 'Nuevos', count: summary => summary.newRows },
  { id: 'EXISTING', label: 'Ya son proveedores', count: summary => summary.existingRows },
  { id: 'ARCHIVED', label: 'Archivados', count: summary => summary.archivedRows },
  { id: 'CUSTOMER_ONLY', label: 'Ya son clientes', count: summary => summary.customerRows },
  { id: 'DUPLICATE_IN_FILE', label: 'Repetidos', count: summary => summary.duplicateRows }
]
export const ORIGIN: Readonly<Partial<Record<SupplierImportRowKind, { label: string, tone: Tone }>>> = {
  EXISTING: { label: 'Ya es proveedor', tone: 'submitted' },
  ARCHIVED: { label: 'Archivado', tone: 'expired' },
  CUSTOMER_ONLY: { label: 'Ya es cliente', tone: 'submitted' },
  DUPLICATE_IN_FILE: { label: 'Repetido', tone: 'review' }
}

const FIELD_LABEL = Object.fromEntries(SUPPLIER_IMPORT_FIELDS.map(({ key, label }) => [key, label])) as Partial<Record<string, string>>
export const fieldLabel = (field: string): string => field === 'municipalityCode' ? 'Municipio' : FIELD_LABEL[field] ?? field
/** Lo que el mensaje del servidor no dice: cómo se corrige. Nunca se corrige solo. */
const HOW_TO_FIX: Readonly<Record<string, string>> = {
  THIRD_PARTY_KIND_INVALID: 'Si es una persona, elige Natural. Si es una empresa, cambia el documento a NIT y escribe su número.',
  THIRD_PARTY_PROFILE_CONFLICT: 'Deja en «Sí» solo la que aparezca en su RUT.'
}
export const howToFix = (issue: SupplierImportIssue): string => HOW_TO_FIX[issue.code] ?? ''

/** Avisos que hablan de la decisión, no de un dato mal escrito. */
const DECISION_CODES: readonly string[] = ['DUPLICATE_IN_FILE', 'ARCHIVED', 'CUSTOMER_ONLY', 'MUNICIPALITY_PENDING', 'NO_CHANGES', 'TAX_PROFILE_KEPT']

export interface Validation { label: string, tone: Tone, errors: SupplierImportIssue[], warnings: SupplierImportIssue[], note: string }
/** Si los datos son válidos, sin mezclarlo con lo que se hará con la fila. */
export const validationOf = (row: SupplierImportRow): Validation => {
  const errors = row.issues.filter(({ level }) => level === 'ERROR')
  const skipped = row.state === 'SKIPPED'
  const warnings = skipped ? [] : row.issues.filter(({ level, code }) => level !== 'ERROR' && !DECISION_CODES.includes(code))
  if (errors.length === 0) {return { label: 'Sin errores', tone: skipped ? 'expired' : 'success', errors, warnings, note: '' }}
  return {
    label: `${formatNumber(errors.length)} ${plural(errors.length, 'error', 'errores')}`, tone: skipped ? 'expired' : 'failed', errors, warnings,
    note: skipped ? 'No impide continuar: se omite.' : ''
  }
}

const READY_LABEL: Readonly<Partial<Record<SupplierImportRowKind, string>>> = { ARCHIVED: 'Se restaurará', CUSTOMER_ONLY: 'Será también proveedor', EXISTING: 'Se actualizará' }
/** Qué hará el guardado con la fila. */
export const outcomeOf = (row: SupplierImportRow): { label: string, details: string[] } => {
  const details = row.issues.filter(({ level, code }) => level !== 'ERROR' && DECISION_CODES.includes(code)).map(({ message }) => message)
  const planned = row.action === 'CREATE' ? 'Se creará' : READY_LABEL[row.kind] ?? 'Se actualizará'
  if (row.state === 'BLOCKED') {return { label: 'No se guarda todavía', details: [`${planned} cuando lo corrijas.`, ...details] }}
  if (row.state === 'NEEDS_DECISION') {return { label: 'Por decidir', details }}
  if (row.state === 'SKIPPED') {return { label: 'Se omite', details: row.issues.filter(({ code }) => code === 'NO_CHANGES').map(({ message }) => message) }}
  return { label: planned, details }
}

/** Por qué no se puede continuar, o qué se queda fuera si se continúa. */
export const footerHint = (summary: SupplierImportSummary): string => {
  const { errorRows, decisionRows, skippedRows, totalRows } = summary
  const ready = summary.toCreate + summary.toUpdate
  if (ready > 0) {
    const left = errorRows + decisionRows
    return `${plural(ready, 'Se guardará', 'Se guardarán')} ${suppliersText(ready)}.${left > 0 ? ` ${formatNumber(left)} sin resolver ${plural(left, 'queda', 'quedan')} fuera.` : ''}`
  }
  if (totalRows === 0) {return 'El archivo no tiene proveedores para guardar.'}
  const errors = `corrige ${suppliersText(errorRows)} con errores`
  const decisions = `decide qué hacer con ${suppliersText(decisionRows)}`
  if (errorRows > 0 && decisionRows > 0) {return `Para continuar, ${errors} o ${decisions}.`}
  if (errorRows > 0) {return `Para continuar, ${errors}.`}
  if (decisionRows > 0) {return `Para continuar, ${decisions}.`}
  return skippedRows === 1 ? 'El único proveedor se omite: inclúyelo para continuar.' : 'Todos se omiten: incluye al menos uno para continuar.'
}

/** Resultado de una respuesta para muchas filas: lo que quedó con errores se dice, no se esconde. */
const active = ({ toCreate, toUpdate, errorRows, decisionRows }: SupplierImportSummary) => toCreate + toUpdate + errorRows + decisionRows
/** `skipped`: omitidas que se pidió actualizar; las que no traían cambios siguen omitidas y también se dicen. */
export const bulkFeedback = (before: SupplierImportSummary, after: SupplierImportSummary | null | undefined, skipped?: number): string => {
  if (!after) {return ''}
  const errors = after.errorRows - before.errorRows
  const unchanged = skipped === undefined ? 0 : skipped - Math.max(0, active(after) - active(before))
  const undecided = skipped === undefined ? 0 : after.decisionRows - before.decisionRows
  return [
    unchanged > 0 && `${formatNumber(unchanged)} no ${plural(unchanged, 'trae', 'traen')} nada distinto a lo guardado: se ${plural(unchanged, 'sigue', 'siguen')} omitiendo.`,
    undecided > 0 && `${formatNumber(undecided)} ${plural(undecided, 'quedó', 'quedaron')} por decidir.`,
    errors > 0 && `${suppliersText(errors)} más ${plural(errors, 'tiene', 'tienen')} errores: no se ${plural(errors, 'guardará', 'guardarán')} hasta corregir${plural(errors, 'lo', 'los')}.`
  ].filter(Boolean).join(' ')
}
