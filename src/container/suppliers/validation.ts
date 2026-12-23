import {
 docTypeAllowed, previewNitDv, type SupplierFormValues 
} from './form'
import type { SupplierStep } from './sections'

/**
 * Validación en línea del formulario de proveedor. Replica las reglas de `validateThirdParty` del backend
 * (front-back-server/src/modules/third_parties/domain/third-party.ts) para avisar antes de enviar; la autoridad
 * sigue siendo el servidor, cuyos errores se ubican en su campo con `fieldOfServerError`.
 */
export type SupplierField =
  | 'kind' | 'docType' | 'docNumber' | 'dv' | 'name' | 'tradeName' | 'contactName' | 'phone' | 'email'
  | 'municipalityCode' | 'address' | 'paymentTermDays' | 'notes' | 'simpleRegime' | 'validFrom' | 'reason'

export type SupplierErrors = Partial<Record<SupplierField, string>>

export type SupplierSection = Exclude<SupplierStep, 'review'>

export const SECTION_OF_FIELD: Readonly<Record<SupplierField, SupplierSection>> = {
  kind: 'identity',
  docType: 'identity',
  docNumber: 'identity',
  dv: 'identity',
  name: 'identity',
  tradeName: 'identity',
  contactName: 'contact',
  phone: 'contact',
  email: 'contact',
  municipalityCode: 'contact',
  address: 'contact',
  paymentTermDays: 'terms',
  notes: 'terms',
  simpleRegime: 'tax',
  validFrom: 'tax',
  reason: 'tax'
}

/** Orden visual: el primer campo con error de esta lista recibe el foco. */
export const FIELD_ORDER = Object.keys(SECTION_OF_FIELD) as SupplierField[]

const NUMERIC_DOCUMENTS = new Set(['NIT', 'CC', 'TI'])

const tooLong = (value: string, max: number, label: string): string | undefined =>
  (value.trim().length > max ? `${label}: máximo ${max} caracteres.` : undefined)

/** `correct`: corrige la última vigencia (nadie ha facturado con ella) en lugar de programar otra. */
export interface ProfileChange { validFrom: string, reason: string, correct?: boolean }

/** La más reciente entre la versión con que se abrió el proveedor y la que guardó esta misma pantalla. */
export const latestVersion = (opened: string | undefined, own: string | undefined): string | undefined =>
  own && (!opened || own > opened) ? own : opened

export const validateSupplier = (
  values: SupplierFormValues,
  profileChange: ProfileChange | null = null,
  latestValidFrom?: string,
  validateFlags = true
): SupplierErrors => {
  const errors: SupplierErrors = {}
  const docNumber = values.docNumber.replace(/[\s.]/g, '').toUpperCase()
  if (!docNumber) {
    errors.docNumber = 'Escribe el número de documento.'
  } else if (NUMERIC_DOCUMENTS.has(values.docType) ? !/^\d{3,15}$/.test(docNumber) : !/^[A-Z0-9-]{3,20}$/.test(docNumber)) {
    errors.docNumber = NUMERIC_DOCUMENTS.has(values.docType)
      ? 'Usa solo números, entre 3 y 15 dígitos, sin el dígito de verificación.'
      : 'Usa entre 3 y 20 letras, números o guiones.'
  }
  if (!docTypeAllowed(values.kind, values.docType)) {
    errors.docType = 'Una persona jurídica se identifica con NIT.'
  }
  if (values.docType === 'NIT' && values.dv.trim() && !errors.docNumber) {
    const expected = previewNitDv(docNumber)
    if (expected && values.dv.trim() !== expected) {errors.dv = `No corresponde a este NIT: debería ser ${expected}.`}
  }
  const name = values.name.trim()
  if (name.length < 2) {
    errors.name = `${values.kind === 'JURIDICA' ? 'Escribe la razón social' : 'Escribe el nombre completo'} (mínimo 2 caracteres).`
  } else if (name.length > 200) {
    errors.name = 'Máximo 200 caracteres.'
  }
  const tradeName = tooLong(values.tradeName, 200, 'Nombre comercial')
  if (tradeName) {errors.tradeName = tradeName}
  const contact = tooLong(values.contactName, 120, 'Contacto')
  if (contact) {errors.contactName = contact}
  const email = values.email.trim()
  if (email && (email.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    errors.email = 'Revisa el correo: debe verse como nombre@dominio.com.'
  }
  const phone = values.phone.trim()
  if (phone && !/^\+?[\d\s()-]{5,30}$/.test(phone)) {
    errors.phone = 'Usa solo números, espacios, paréntesis o guiones (mínimo 5).'
  }
  if (values.municipalityCode && !/^\d{5}$/.test(values.municipalityCode)) {
    errors.municipalityCode = 'Elige el municipio de la lista.'
  }
  const address = tooLong(values.address, 200, 'Dirección')
  if (address) {errors.address = address}
  const term = values.paymentTermDays.trim()
  if (!/^\d{1,3}$/.test(term) || Number(term) > 365) {
    errors.paymentTermDays = 'El plazo va de 0 (contado) a 365 días.'
  }
  const notes = tooLong(values.notes, 500, 'Notas')
  if (notes) {errors.notes = notes}
  if (validateFlags && values.simpleRegime && values.largeTaxpayer) {
    errors.simpleRegime = 'Gran contribuyente y Régimen SIMPLE son incompatibles. Revisa las opciones marcadas.'
  }
  if (profileChange) {
    if (!profileChange.validFrom) {errors.validFrom = 'Indica desde qué fecha aplica el cambio.'}
    else if (latestValidFrom && profileChange.validFrom <= latestValidFrom) {
      errors.validFrom = `Elige una fecha posterior al ${latestValidFrom}.`
    } else if (Number(profileChange.validFrom.slice(0, 4)) > new Date().getFullYear() + 1) {
      errors.validFrom = 'Revisa el año: la vigencia puede empezar como máximo el año siguiente.'
    }
    if (!profileChange.reason.trim()) {errors.reason = 'Explica brevemente el cambio; queda en el historial.'}
    else if (profileChange.reason.trim().length > 300) {errors.reason = 'El motivo admite hasta 300 caracteres.'}
  }
  return errors
}

const SERVER_FIELD: Readonly<Record<string, SupplierField>> = {
  THIRD_PARTY_KIND_INVALID: 'docType',
  THIRD_PARTY_DOCUMENT_TYPE_INVALID: 'docType',
  THIRD_PARTY_DOCUMENT_INVALID: 'docNumber',
  THIRD_PARTY_DUPLICATE: 'docNumber',
  THIRD_PARTY_DV_INVALID: 'dv',
  THIRD_PARTY_NAME_INVALID: 'name',
  THIRD_PARTY_EMAIL_INVALID: 'email',
  THIRD_PARTY_PHONE_INVALID: 'phone',
  THIRD_PARTY_MUNICIPALITY_INVALID: 'municipalityCode',
  THIRD_PARTY_TERM_INVALID: 'paymentTermDays',
  THIRD_PARTY_PROFILE_DATE_INVALID: 'validFrom',
  THIRD_PARTY_PROFILE_REASON_REQUIRED: 'reason',
  THIRD_PARTY_PROFILE_CONFLICT: 'simpleRegime',
  THIRD_PARTY_PROFILE_NOT_AFTER: 'validFrom',
  THIRD_PARTY_PROFILE_DATE_TOO_FAR: 'validFrom'
}

/** `THIRD_PARTY_FIELD_TOO_LONG` trae el campo como prefijo del mensaje ("Correo: máximo 160 caracteres"). */
const TOO_LONG_FIELD: Readonly<Record<string, SupplierField>> = {
  'Nombre comercial': 'tradeName',
  Correo: 'email',
  Teléfono: 'phone',
  Municipio: 'municipalityCode',
  Dirección: 'address',
  Contacto: 'contactName',
  Notas: 'notes'
}

/** Campo al que corresponde un error del backend, o null si es general (permisos, red, inesperado). */
export const fieldOfServerError = (code: string | null | undefined, message: string | null | undefined): SupplierField | null => {
  if (!code) {return null}
  if (code === 'THIRD_PARTY_FIELD_TOO_LONG') {
    const label = String(message ?? '').split(':')[0].trim()
    return TOO_LONG_FIELD[label] ?? null
  }
  return SERVER_FIELD[code] ?? null
}

/** Texto para el campo cuando el backend rechaza el documento por duplicado: indica cómo resolverlo. */
export const DUPLICATE_HELP = 'Ya tienes un tercero con este documento. Búscalo en la lista de proveedores (también en Archivados) y edítalo.'

export const firstErrorField = (errors: SupplierErrors): SupplierField | null =>
  FIELD_ORDER.find(field => errors[field]) ?? null
