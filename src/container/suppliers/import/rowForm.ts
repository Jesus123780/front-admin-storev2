import {
 type SupplierImportFieldKey, type SupplierImportRow, THIRD_PARTY_DOC_TYPES, type ThirdPartyDocType
} from 'npm-pkg-hook'

import {
 docTypeAllowed, EMPTY_SUPPLIER, previewNitDv 
} from '../form'
import { type SupplierField, validateSupplier } from '../validation'

/** Celdas corregidas en el editor; las que no están conservan lo del archivo. */
export type RowDraft = Partial<Record<SupplierImportFieldKey, string>>
/** Correcciones sin guardar, por id de fila. */
export type RowDrafts = Map<string, { rowNumber: number, draft: RowDraft }>
export type RowErrors = Partial<Record<SupplierImportFieldKey, string>>
export interface Choice { [key: string]: unknown, value: string, label: string }

const YES_NO: Choice[] = ['Sí', 'No'].map(value => ({ value, label: value }))
/** Campos de respuesta cerrada: se eligen de una lista. El valor es el texto que entiende el servidor. */
export const CHOICES: Readonly<Partial<Record<SupplierImportFieldKey, Choice[]>>> = {
  docType: THIRD_PARTY_DOC_TYPES.map(({ value, label }) => ({ value, label })),
  kind: ['Natural', 'Jurídica'].map(value => ({ value, label: value })),
  vatResponsible: YES_NO, incResponsible: YES_NO, largeTaxpayer: YES_NO, selfWithholder: YES_NO, simpleRegime: YES_NO, invoicingObligation: YES_NO
}

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()
const matching = (key: SupplierImportFieldKey, text: string | null | undefined): string => CHOICES[key]?.find(({ value }) => fold(value) === fold(text ?? ''))?.value ?? ''

/** Opción que corresponde a la celda; vacía si no se entiende (el texto del archivo se muestra como guía). */
export const choiceOf = (row: SupplierImportRow, key: SupplierImportFieldKey): string => {
  // «cédula» o «empresa»: el servidor ya los interpretó.
  if (key === 'kind' && row.personKind) {return row.personKind === 'JURIDICA' ? 'Jurídica' : 'Natural'}
  // Con un tipo que no entendió, la fila sigue con error: mostrarlo ya resuelto impediría corregirlo.
  const understood = !row.issues.some(({ code }) => code === 'DOC_TYPE_INVALID')
  return matching(key, row.cells[key]) || (key === 'docType' && understood ? matching(key, row.document?.split(' ')[0]) : '')
}
/** NIT de empresa, con o sin su dígito: igual que lo reconoce el servidor. */
const COMPANY_NIT = /^[89]\d{8}(?:[-–—]?\d)?$/
/** Con guion y dígito solo se escribe un NIT, también el de una persona. */
const DASHED_NIT = /^\d{3,15}[-–—]\d$/
/** NIT con su dígito pegado: el servidor lo separa si corresponde. */
const splitJoinedNit = (number: string): { base: string, dv: string } | null => {
  const [base, dv] = [number.slice(0, -1), number.slice(-1)]
  return /^(?:[89]\d{9}|\d{11})$/.test(number) && previewNitDv(base) === dv ? { base, dv } : null
}
/**
 * Con otro documento y la celda vacía, el servidor deduce de nuevo el tipo de documento y de persona: se muestra esa
 * misma deducción. No se envía, porque nadie la eligió y un proveedor ya guardado conserva los suyos.
 */
const inferred = (row: SupplierImportRow, draft: RowDraft, key: SupplierImportFieldKey): string | null => {
  if (row.cells[key] || (draft.docNumber === undefined && draft.docType === undefined)) {return null}
  const number = valueOf(row, draft, 'docNumber').replace(/[\s.]/g, '')
  const company = COMPANY_NIT.test(number)
  if (key === 'docType') {return draft.docNumber === undefined ? null : company || DASHED_NIT.test(number) ? 'NIT' : /^\d{5,10}$/.test(number) ? 'CC' : ''}
  if (key !== 'kind') {return null}
  const docType = valueOf(row, draft, 'docType')
  return docType === 'NIT_EXT' || (docType === 'NIT' && company) ? 'Jurídica' : 'Natural'
}
export const valueOf = (row: SupplierImportRow, draft: RowDraft, key: SupplierImportFieldKey): string =>
  draft[key] ?? (CHOICES[key] ? inferred(row, draft, key) ?? choiceOf(row, key) : row.cells[key] ?? '')

/** Lo que cambió frente al archivo. Una opción elegida a mano se envía aunque coincida con la deducida: deja de ser una suposición. */
export const changedCells = (row: SupplierImportRow, draft: RowDraft) =>
  (Object.keys(draft) as SupplierImportFieldKey[]).flatMap(key => {
    const value = (draft[key] ?? '').trim()
    const chosen = CHOICES[key] !== undefined && !row.cells[key] && value !== ''
    return value === valueOf(row, {}, key) && !chosen ? [] : [{ field: key, value }]
  })

/** Campos cuyo error depende también de otros. */
const DEPENDS_ON: Readonly<Partial<Record<SupplierImportFieldKey, readonly SupplierImportFieldKey[]>>> = { kind: ['docType'], docNumber: ['docType'], dv: ['docType', 'docNumber'], simpleRegime: ['largeTaxpayer'] }
const CHECKED: readonly SupplierImportFieldKey[] = ['docNumber', 'dv', 'name', 'tradeName', 'contactName', 'phone', 'email', 'address', 'paymentTermDays', 'notes']

/**
 * Errores a la vista. Lo que no se ha tocado conserva el del servidor; lo que se corrige se valida al escribir con las
 * reglas del formulario de proveedor. Al guardar, el servidor vuelve a revisar todo.
 */
export const rowErrors = (row: SupplierImportRow, draft: RowDraft): { all: RowErrors, local: RowErrors } => {
  const changed = new Set(changedCells(row, draft).map(({ field }) => field))
  const touched = (key: SupplierImportFieldKey) => changed.has(key) || (DEPENDS_ON[key] ?? []).some(other => changed.has(other))
  const read = (key: SupplierImportFieldKey) => valueOf(row, draft, key).trim()
  const local: RowErrors = {}
  const docType = (read('docType') || 'CC') as ThirdPartyDocType
  const kind = read('kind') === 'Jurídica' ? 'JURIDICA' : 'NATURAL'
  // Como las acepta el servidor: «900123456-7», «Contado», «30 días».
  const term = read('paymentTermDays')
  const joined = docType === 'NIT' ? splitJoinedNit(read('docNumber').replace(/[\s.]/g, '')) : null
  const errors = validateSupplier({
    ...EMPTY_SUPPLIER,
    kind, docType,
    docNumber: joined ? joined.base : docType === 'NIT' ? read('docNumber').replace(/[-–—]\s*\d$/, '') : read('docNumber'),
    dv: joined?.dv ?? read('dv'), name: read('name'), tradeName: read('tradeName'), contactName: read('contactName'), phone: read('phone'), email: read('email'), address: read('address'), notes: read('notes'),
    paymentTermDays: term === '' || /^(?:de )?contado$/i.test(term) ? '0' : term.replace(/\s*d[ií]as?\.?$/i, '')
  }, null, undefined, false)

  for (const key of CHECKED) {
    const message = errors[key as SupplierField]
    // En un proveedor que ya existe, una celda vacía conserva lo guardado.
    if (message && touched(key) && !(key === 'name' && read('name') === '' && row.match)) {local[key] = message}
  }
  if (touched('kind') && !docTypeAllowed(kind, docType)) {local.kind = 'Una persona jurídica se identifica con NIT. Elige Natural o cambia el documento a NIT.'}

  const all: RowErrors = { ...local }
  for (const { field, level, code, message } of row.issues) {
    if (field && !touched(field) && !all[field] && (level === 'ERROR' || code === 'MUNICIPALITY_PENDING')) {all[field] = message}
  }
  return { all, local }
}

/** Campos con error al abrir y los que pueden resolverlo (tipo de persona ↔ tipo y número de documento). */
export const fieldsToFix = (row: SupplierImportRow): SupplierImportFieldKey[] => {
  const failing = row.issues.flatMap(({ field, level, code }) => field && (level === 'ERROR' || code === 'MUNICIPALITY_PENDING') ? [field] : [])
  const keys = new Set(failing.flatMap(field => [field, ...DEPENDS_ON[field] ?? []]))
  if (failing.includes('kind') || failing.includes('docType')) {for (const key of ['docType', 'docNumber', 'dv', 'kind'] as const) {keys.add(key)}}
  if (keys.has('department')) {keys.add('municipality')}
  return [...keys]
}
