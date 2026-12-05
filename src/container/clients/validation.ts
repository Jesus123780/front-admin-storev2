/** Valores editables del formulario de cliente. Espeja las reglas de validación del backend. */
export interface ClientFormValues {
  clientName: string
  clientLastName: string
  ClientAddress: string
  clientNumber: string
  ccClient: string
  gender: number
}

export type ClientFormErrors = Partial<Record<keyof ClientFormValues, string>>

export const CLIENT_FORM_LIMITS = {
  name: 100,
  address: 500,
  phone: 30,
  document: 30
} as const

const PHONE_PATTERN = /^[0-9+()\-\s]*$/
const DOCUMENT_PATTERN = /^[0-9A-Za-z.-]*$/
/** Caracteres de control (U+0000–U+001F y U+007F) sin usar regex con escapes de control. */
const hasControlChars = (value: string): boolean =>
  [...value].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)

/** Recorta y colapsa espacios (misma normalización que el backend). */
export const normalizeClientText = (value: string | null | undefined): string =>
  (value ?? '').replace(/\s+/g, ' ').trim()

export const validateClientForm = (values: ClientFormValues): ClientFormErrors => {
  const errors: ClientFormErrors = {}
  const name = normalizeClientText(values.clientName)
  const last = normalizeClientText(values.clientLastName)
  const address = normalizeClientText(values.ClientAddress)
  const phone = normalizeClientText(values.clientNumber)
  const document = normalizeClientText(values.ccClient)

  if (!name) {errors.clientName = 'El nombre es obligatorio'}
  else if (name.length > CLIENT_FORM_LIMITS.name) {errors.clientName = `Máximo ${CLIENT_FORM_LIMITS.name} caracteres`}
  else if (hasControlChars(name)) {errors.clientName = 'Caracteres no permitidos'}

  if (last.length > CLIENT_FORM_LIMITS.name) {errors.clientLastName = `Máximo ${CLIENT_FORM_LIMITS.name} caracteres`}
  else if (hasControlChars(last)) {errors.clientLastName = 'Caracteres no permitidos'}

  if (address.length > CLIENT_FORM_LIMITS.address) {errors.ClientAddress = `Máximo ${CLIENT_FORM_LIMITS.address} caracteres`}
  else if (hasControlChars(address)) {errors.ClientAddress = 'Caracteres no permitidos'}

  if (phone && (phone.length > CLIENT_FORM_LIMITS.phone || !PHONE_PATTERN.test(phone))) {
    errors.clientNumber = 'Solo dígitos, +, paréntesis, guiones y espacios'
  }

  if (document && (document.length > CLIENT_FORM_LIMITS.document || !DOCUMENT_PATTERN.test(document))) {
    errors.ccClient = 'Solo letras, dígitos, puntos y guiones'
  }

  return errors
}

/** Hay cambios reales frente al valor original (después de normalizar). */
export const hasClientChanges = (initial: ClientFormValues, current: ClientFormValues): boolean =>
  normalizeClientText(initial.clientName) !== normalizeClientText(current.clientName) ||
  normalizeClientText(initial.clientLastName) !== normalizeClientText(current.clientLastName) ||
  normalizeClientText(initial.ClientAddress) !== normalizeClientText(current.ClientAddress) ||
  normalizeClientText(initial.clientNumber) !== normalizeClientText(current.clientNumber) ||
  normalizeClientText(initial.ccClient) !== normalizeClientText(current.ccClient) ||
  Number(initial.gender) !== Number(current.gender)
