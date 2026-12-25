import type { FiscalParty, FiscalPerson } from 'npm-pkg-hook'

import { previewNitDv } from '../suppliers/form'
import {
 CITIZEN_CARD_CODE, NIT_CODE, NO_RESPONSIBILITY 
} from './catalog'

/** Borrador: todo texto, para poder editar valores aún inválidos. */
export interface PartyFormValues {
  person: FiscalPerson
  documentCode: string
  documentNumber: string
  legalName: string
  tradeName: string
  responsibilities: string[]
  taxScheme: string
  economicActivity: string
  email: string
  phone: string
  municipalityCode: string
  addressLine: string
  postalCode: string
}
export type PartyField = keyof PartyFormValues
export type PartyErrors = Partial<Record<PartyField, string>>
export interface MunicipalityName { code: string, name: string, department: string }

export const EMPTY_PARTY: PartyFormValues = {
  person: 'NATURAL', documentCode: CITIZEN_CARD_CODE, documentNumber: '', legalName: '', tradeName: '', responsibilities: [NO_RESPONSIBILITY], taxScheme: 'ZZ',
  economicActivity: '', email: '', phone: '', municipalityCode: '', addressLine: '', postalCode: ''
}

export const valuesFromParty = (party: FiscalParty): PartyFormValues => ({
  person: party.person,
  documentCode: party.documentCode,
  documentNumber: party.documentNumber,
  legalName: party.legalName,
  tradeName: party.tradeName ?? '',
  responsibilities: [...party.responsibilities],
  taxScheme: party.taxScheme,
  economicActivity: party.economicActivity ?? '',
  email: party.email ?? '',
  phone: party.phone ?? '',
  municipalityCode: party.address?.municipalityCode ?? '',
  addressLine: party.address?.line ?? '',
  postalCode: party.address?.postalCode ?? ''
})

/** Marca o desmarca una responsabilidad. «No aplica» excluye a las demás y vuelve si no queda ninguna. */
export const toggleResponsibility = (current: readonly string[], code: string): string[] => {
  if (code === NO_RESPONSIBILITY) {return [NO_RESPONSIBILITY]}
  const others = current.filter(item => item !== NO_RESPONSIBILITY)
  const next = others.includes(code) ? others.filter(item => item !== code) : [...others, code]
  return next.length > 0 ? next : [NO_RESPONSIBILITY]
}

/** Separa el dígito de verificación pegado con guion: «900.373.076-4» → «900373076». */
export const cleanDocumentNumber = (value: string, documentCode: string): string => {
  const text = value.trim().toUpperCase()
  if (documentCode !== NIT_CODE) {return text.replace(/[^A-Z0-9]/g, '')}
  return text.replace(/-\d$/, '').replace(/\D/g, '')
}

/** Dígito pegado que no corresponde al NIT: casi siempre un número mal copiado. */
export const pastedDigitError = (value: string): string | null => {
  const match = /^([\d.\s]+)-(\d)$/.exec(value.trim())
  if (!match) {return null}
  const expected = previewNitDv(match[1])
  return expected === match[2] ? null : `El dígito de verificación de ese NIT debería ser ${expected}. Revisa el número.`
}

/** Lo que se conserva mientras se escribe: sin el guion, el dígito de verificación quedaría pegado y sería otro NIT. */
export const typedDocumentNumber = (value: string, documentCode: string): string =>
  documentCode === NIT_CODE ? value.replace(/[^\d-]/g, '') : cleanDocumentNumber(value, documentCode)

const nitError = (value: string): string | null => {
  if (value.includes('-') && !/^\d+-\d?$/.test(value)) {return 'Después del guion va un solo dígito, el de verificación.'}
  return pastedDigitError(value) ?? (/^\d{5,15}$/.test(cleanDocumentNumber(value, NIT_CODE)) ? null : 'Solo números, sin el dígito de verificación.')
}

/** Al salir del campo se separa el dígito de verificación; un NIT que no cuadra queda como se escribió para corregirlo. */
export const settledDocumentNumber = (value: string, documentCode: string): string =>
  documentCode === NIT_CODE && nitError(value) ? value : cleanDocumentNumber(value, documentCode)

/** Diez dígitos cuyo último coincide con el de verificación de los nueve anteriores. Puede ser un NIT válido: solo se avisa. */
export const embeddedDigitWarning = (value: string): string | null => {
  const match = /^(\d{9})(\d)$/.exec(value.trim())
  return match && previewNitDv(match[1]) === match[2]
    ? `El último dígito parece el de verificación. Si el NIT es ${match[1]}-${match[2]}, escribe solo ${match[1]}.`
    : null
}

export type PartyRole = 'ISSUER' | 'CUSTOMER'

/** Mismas reglas que el servidor (checkParty), más lo que exige cada papel. */
export const validateParty = (values: PartyFormValues, role: PartyRole): PartyErrors => {
  const errors: PartyErrors = {}
  const nit = values.documentCode === NIT_CODE
  const long = (field: PartyField, max: number) => { if (String(values[field]).trim().length > max) {errors[field] = `Máximo ${max} caracteres.`} }

  if (role === 'ISSUER' && !nit) {errors.documentCode = 'El comercio factura con NIT.'}
  if (!values.documentNumber) {errors.documentNumber = nit ? 'Escribe el NIT.' : 'Escribe el número del documento.'}
  else if (nit) {
    const problem = nitError(values.documentNumber)
    if (problem) {errors.documentNumber = problem}
  } else if (!/^[A-Za-z0-9]{3,20}$/.test(values.documentNumber)) {errors.documentNumber = 'Entre 3 y 20 letras o números.'}
  if (!values.legalName.trim()) {errors.legalName = values.person === 'JURIDICA' ? 'Escribe la razón social.' : 'Escribe el nombre completo.'}
  long('legalName', 450)
  long('tradeName', 200)
  if (values.economicActivity.trim() && !/^\d{4}(;\d{4}){0,3}$/.test(values.economicActivity.trim())) {errors.economicActivity = 'Código CIIU de 4 dígitos; hasta cuatro separados por punto y coma.'}
  if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {errors.email = 'Revisa el correo.'}
  // Sin correo la factura de un cliente identificado queda bloqueada (art. 1.5.1.5.5.1 Res. 000227/2025).
  if (role === 'CUSTOMER' && !values.email.trim()) {errors.email = 'La factura se entrega por correo: es obligatorio.'}
  long('email', 200)
  if (values.phone.trim() && !/^[\d+() -]{5,30}$/.test(values.phone.trim())) {errors.phone = 'Revisa el teléfono.'}
  const address = role === 'ISSUER' || Boolean(values.municipalityCode || values.addressLine.trim() || values.postalCode.trim())
  if (address && !/^\d{5}$/.test(values.municipalityCode)) {errors.municipalityCode = 'Elige el municipio de la lista.'}
  if (address && !values.addressLine.trim()) {errors.addressLine = 'Escribe la dirección.'}
  long('addressLine', 200)
  if (values.postalCode.trim() && !/^\d{6}$/.test(values.postalCode.trim())) {errors.postalCode = 'El código postal tiene 6 dígitos.'}
  return errors
}

/** Orden visual: dónde llevar el foco cuando hay errores. */
export const PARTY_FIELD_ORDER: readonly PartyField[] = [
  'person', 'documentCode', 'documentNumber', 'legalName', 'tradeName', 'email', 'phone', 'municipalityCode', 'addressLine', 'postalCode', 'taxScheme', 'responsibilities', 'economicActivity'
]

/** Datos para el servidor; el dígito de verificación lo calcula él. */
export const toParty = (values: PartyFormValues, municipality: MunicipalityName | null): FiscalParty => ({
  person: values.person,
  documentCode: values.documentCode,
  documentNumber: cleanDocumentNumber(values.documentNumber, values.documentCode),
  verificationDigit: null,
  legalName: values.legalName,
  tradeName: values.tradeName,
  responsibilities: values.responsibilities,
  taxScheme: values.taxScheme,
  economicActivity: values.economicActivity,
  email: values.email,
  phone: values.phone,
  address: municipality ? { municipalityCode: municipality.code, municipality: municipality.name, department: municipality.department, postalCode: values.postalCode, line: values.addressLine } : null
})

/** El cliente genérico de las ventas anónimas lleva el id del comercio: no es una persona a quien facturar. */
export const isGenericClient = (client: { cliId?: string | null, idStore?: string | null } | null | undefined): boolean =>
  Boolean(client?.cliId) && client?.cliId === client?.idStore
