import {
 CLIENT_FORM_LIMITS, type ClientFormValues, normalizeClientText 
} from './validation'

export type ClientPrefill = Partial<Pick<ClientFormValues, 'clientName' | 'clientLastName' | 'clientNumber' | 'ccClient'>>

const PHONE_CHARS = /^\+?[0-9()\-\s]+$/
const DOCUMENT_CHARS = /^[0-9A-Za-z.-]+$/
const NAME_CHARS = /^[\p{L}][\p{L}'.\s-]*$/u
/** Celular colombiano: 10 dígitos que empiezan por 3. */
const MOBILE_CO = /^3\d{9}$/

/**
 * Traduce el término buscado a campos del formulario de alta.
 * Teléfono (con + o celular de 10 dígitos), documento (dígitos o alfanumérico sin espacios)
 * o nombre (letras; con 4+ palabras, dos nombres y el resto apellidos). Correos y mezclas ambiguas no prellenan.
 */
export const clientPrefillFromSearch = (term: string): ClientPrefill | null => {
  const value = normalizeClientText(term)
  if (!value || value.includes('@')) {return null}

  if (PHONE_CHARS.test(value)) {
    const digits = value.replace(/\D/g, '')
    if (!digits) {return null}
    if (value.startsWith('+') || MOBILE_CO.test(digits)) {
      return value.length <= CLIENT_FORM_LIMITS.phone ? { clientNumber: value } : null
    }
    return digits.length <= CLIENT_FORM_LIMITS.document ? { ccClient: digits } : null
  }

  if (!value.includes(' ') && /\d/.test(value) && DOCUMENT_CHARS.test(value)) {
    return value.length <= CLIENT_FORM_LIMITS.document ? { ccClient: value } : null
  }

  if (!NAME_CHARS.test(value)) {return null}
  const words = value.split(' ')
  const nameWords = words.length >= 4 ? 2 : 1
  const clientName = words.slice(0, nameWords).join(' ').slice(0, CLIENT_FORM_LIMITS.name)
  const clientLastName = words.slice(nameWords).join(' ').slice(0, CLIENT_FORM_LIMITS.name)
  return clientLastName ? { clientName, clientLastName } : { clientName }
}
