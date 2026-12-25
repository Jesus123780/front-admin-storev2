import type {
 FiscalDocumentType, FiscalRange, FiscalRangeInput, FiscalReadinessCheck, FiscalSettings, FiscalSettingsInput 
} from 'npm-pkg-hook'

import { needsResolution } from '../../fiscal/catalog'

export type SetupSection = 'issuer' | 'software' | 'documents' | 'ranges' | 'credentials'

const SECTION_OF_CHECK: Readonly<Record<string, SetupSection>> = {
  VAULT: 'credentials', ISSUER: 'issuer', SOFTWARE: 'software', PIN: 'credentials', CERTIFICATE: 'credentials', RANGE: 'ranges', INVOICE_RANGE: 'ranges', TECHNICAL_KEY: 'credentials',
  NOTES_RANGE: 'ranges', ENVIRONMENT: 'documents'
}
/** Sección donde se resuelve cada requisito que informa el servidor. */
export const sectionOfCheck = (code: string): SetupSection | null => SECTION_OF_CHECK[code] ?? null

/** Requisitos pendientes de una sección, para marcarla en su encabezado. */
export const pendingIn = (section: SetupSection, checks: readonly FiscalReadinessCheck[]): number =>
  checks.filter(check => !check.done && sectionOfCheck(check.code) === section).length

/* ---------- Software ---------- */

export interface SoftwareValues { softwareId: string, softwareName: string, manufacturerId: string, manufacturerName: string, testSetId: string }
export type SoftwareErrors = Partial<Record<keyof SoftwareValues, string>>

export const softwareValues = (settings: FiscalSettings): SoftwareValues => ({
  softwareId: settings.softwareId ?? '', softwareName: settings.softwareName ?? '', manufacturerId: settings.manufacturerId ?? '', manufacturerName: settings.manufacturerName ?? '', testSetId: settings.testSetId ?? ''
})

export const validateSoftware = (values: SoftwareValues): SoftwareErrors => {
  const errors: SoftwareErrors = {}
  const required: Array<[keyof SoftwareValues, string]> = [
    ['softwareId', 'Escribe el identificador que asignó la DIAN.'], ['softwareName', 'Escribe el nombre con que lo registraste.'],
    ['manufacturerId', 'Escribe el NIT del fabricante.'], ['manufacturerName', 'Escribe la razón social del fabricante.']
  ]
  for (const [field, message] of required) {if (!values[field].trim()) {errors[field] = message}}
  if (values.manufacturerId.trim() && !/^\d{5,15}$/.test(values.manufacturerId.trim())) {errors.manufacturerId = 'Solo números, sin el dígito de verificación.'}
  for (const field of Object.keys(values) as Array<keyof SoftwareValues>) {if (values[field].trim().length > 200) {errors[field] = 'Máximo 200 caracteres.'}}
  return errors
}

export const softwareInput = (values: SoftwareValues): FiscalSettingsInput => ({
  softwareId: values.softwareId.trim(), softwareName: values.softwareName.trim(), manufacturerId: values.manufacturerId.trim(), manufacturerName: values.manufacturerName.trim(),
  testSetId: values.testSetId.trim() || null
})

/* ---------- Numeración ---------- */

/** Fin de las numeraciones internas (notas): la DIAN no les fija vigencia. */
const OPEN_END = '2099-12-31'
const OPEN_LAST = '999999999'

export interface RangeValues { docType: FiscalDocumentType, resolution: string, prefix: string, fromNumber: string, toNumber: string, validFrom: string, validTo: string }
export type RangeErrors = Partial<Record<keyof RangeValues, string>>

export const EMPTY_RANGE: RangeValues = { docType: 'POS', resolution: '', prefix: '', fromNumber: '', toNumber: '', validFrom: '', validTo: '' }

const NUMBER = /^[1-9]\d{0,9}$/

export const validateRange = (values: RangeValues): RangeErrors => {
  const errors: RangeErrors = {}
  const authorized = needsResolution(values.docType)

  if (!/^[A-Z0-9]{0,4}$/.test(values.prefix)) {errors.prefix = 'Hasta 4 letras o números.'}
  else if (!authorized && !values.prefix) {errors.prefix = 'Las notas necesitan un prefijo propio, por ejemplo NC.'}
  if (!NUMBER.test(values.fromNumber)) {errors.fromNumber = 'Escribe un número mayor que cero.'}
  if (!authorized) {return errors}
  if (!/^\d{10,14}$/.test(values.resolution)) {errors.resolution = 'Entre 10 y 14 dígitos, como aparece en la autorización.'}
  if (!NUMBER.test(values.toNumber)) {errors.toNumber = 'Escribe un número mayor que cero.'}
  else if (!errors.fromNumber && BigInt(values.toNumber) < BigInt(values.fromNumber)) {errors.toNumber = 'Debe ser mayor o igual que el inicial.'}
  if (!values.validFrom) {errors.validFrom = 'Elige la fecha inicial.'}
  if (!values.validTo) {errors.validTo = 'Elige la fecha final.'}
  else if (values.validFrom && values.validTo < values.validFrom) {errors.validTo = 'Debe ser posterior a la inicial.'}
  return errors
}

export const rangeInput = (values: RangeValues, today: string): FiscalRangeInput => needsResolution(values.docType)
  ? { ...values }
  : { ...values, resolution: '', toNumber: OPEN_LAST, validFrom: today, validTo: OPEN_END }

/** Siguiente número al conciliar: dentro del rango y nunca hacia atrás. El servidor además lo compara con la marca del equipo. */
export const reconcileError = (range: FiscalRange, next: string): string | null => {
  if (!NUMBER.test(next)) {return 'Escribe un número mayor que cero.'}
  const value = BigInt(next)
  if (value < BigInt(range.nextNumber)) {return `Debe ser ${range.nextNumber} o mayor: la numeración no retrocede.`}
  return value > BigInt(range.toNumber) + BigInt(1) ? `El rango termina en ${range.toNumber}.` : null
}

/* ---------- Credenciales ---------- */

/** Aplicación de escritorio: carga la credencial con diálogos del sistema; la página solo recibe el resultado. */
export interface DesktopCredentials {
  isAvailable: () => Promise<boolean>
  loadCredential: (request: { kind: CredentialKind, storeId: string, rangeId?: string, grant: string }) => Promise<{ ok: boolean, message: string, cancelled?: boolean }>
}
export type CredentialKind = 'certificate' | 'pin' | 'technical-key'
export interface CredentialCommand { id: string, kind: CredentialKind, rangeId?: string, check: string, title: string, detail: string, /** Qué pide, sin instrucciones de terminal. */ summary: string, command: string }

/**
 * Órdenes para cargar los secretos en el equipo servidor. La interfaz nunca los recibe: no hay campo para ellos ni
 * operación en la API que los acepte o los devuelva.
 */
export const credentialCommands = (storeId: string, ranges: readonly FiscalRange[], environment: FiscalSettings['environment']): CredentialCommand[] => {
  const run = (rest: string) => `npm run fiscal:credentials -- ${rest}`
  return [
    { id: 'certificate', kind: 'certificate', check: 'CERTIFICATE', title: 'Certificado de firma', detail: 'Clave y cadena en formato PEM. Si la clave tiene contraseña, escríbela cuando la orden la espere y termina con Ctrl+D.', summary: 'La clave privada y el certificado con su cadena, en formato PEM, y la contraseña de la clave si tiene.', command: run(`certificate ${storeId} clave.pem cadena.pem`) },
    { id: 'pin', kind: 'pin', check: 'PIN', title: 'PIN del software', detail: 'El que definiste al registrar el software. Escríbelo cuando la orden lo espere y termina con Ctrl+D.', summary: 'El que definiste al registrar el software en la DIAN.', command: run(`pin ${storeId}`) },
    ...ranges.filter(range => range.active && range.docType === 'INVOICE' && range.environment === environment).map(range => ({
      id: `technical-key-${range.id}`, kind: 'technical-key' as const, rangeId: range.id, check: 'TECHNICAL_KEY', title: `Clave técnica del rango ${range.prefix || 'sin prefijo'} ${range.fromNumber}–${range.toNumber}`,
      detail: 'La entrega la DIAN con la numeración de factura. Escríbela cuando la orden la espere y termina con Ctrl+D.', summary: 'La entrega la DIAN con la numeración de factura.', command: run(`technical-key ${storeId} ${range.id}`)
    }))
  ]
}
