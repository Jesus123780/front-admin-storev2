import {
 DOCUMENTS_BY_PERSON, MAX_SECONDARY_ACTIVITIES, type PersonTypeId, SIMPLE_REGIME 
} from './constants'

export interface MerchantForm {
  storeOwner?: string
  storeName?: string
  uPhoNum?: string
  personType?: PersonTypeId | ''
  documentType?: string
  documentNumber?: string
  businessName?: string
  legalRepresentative?: string
  legalRepresentativeDocument?: string
  taxRegime?: string
  /** C1: '' = según el régimen; 'true' | 'false' solo en Régimen Simple. */
  vatResponsible?: string
  /** D-11: '' = sin declarar; 'true' | 'false' (persona jurídica no puede 'false'). */
  incResponsible?: string
  catStore?: string
  primaryActivity?: string
  secondaryActivities?: string[]
  addressStore?: string
  neighborhoodStore?: string
  viaPrincipal?: string
  secVia?: string
  uLocation?: string
  acceptTerms?: boolean
  acceptPrivacy?: boolean
  acceptFundsOrigin?: boolean
}

export interface MerchantLocation {
  countryId?: string
  code_dId?: string
  ctId?: string
  rId?: string
}

export type StepErrors = Record<string, string>

export const MERCHANT_STEPS = {
  BASIC: 0,
  LEGAL: 1,
  ACTIVITY: 2,
  LOCATION: 3,
  CONFIRM: 4
} as const

const text = (v?: string) => String(v ?? '').trim()
export const onlyDigits = (v?: string) => String(v ?? '').replaceAll(/\D/g, '')
const DIGITS_ONLY = /^\d{5,15}$/
const ALPHANUMERIC = /^[A-Za-z0-9]{5,15}$/

const required = (errors: StepErrors, field: string, value: unknown, message: string) => {
  if (!text(value as string)) {errors[field] = message}
}

/**
 * Valida los campos de un paso del registro. Devuelve `{ campo: mensaje }`;
 * vacío si el paso es válido. Mismas reglas que el backend.
 */
export const validateMerchantStep = (
  step: number,
  form: MerchantForm,
  location: MerchantLocation = {}
): StepErrors => {
  const errors: StepErrors = {}

  if (step === MERCHANT_STEPS.BASIC) {
    required(errors, 'storeOwner', form.storeOwner, 'Ingresa el nombre del dueño')
    if (text(form.storeName).length < 3) {errors.storeName = 'El nombre de la tienda debe tener al menos 3 caracteres'}
    if (onlyDigits(form.uPhoNum).length < 10) {errors.uPhoNum = 'Ingresa un número de teléfono válido'}
  }

  if (step === MERCHANT_STEPS.LEGAL) {
    const person = form.personType
    if (!person) {errors.personType = 'Selecciona el tipo de persona'}
    if (!form.documentType) {
      errors.documentType = 'Selecciona el tipo de documento'
    } else if (person && !DOCUMENTS_BY_PERSON[person].includes(form.documentType)) {
      errors.documentType = 'Una persona jurídica debe registrarse con NIT'
    }
    const doc = String(form.documentNumber ?? '').replaceAll(/[\s.-]/g, '')
    const pattern = form.documentType === 'PA' ? ALPHANUMERIC : DIGITS_ONLY
    if (!pattern.test(doc)) {errors.documentNumber = 'Documento inválido (5 a 15 caracteres)'}
    const name = text(form.businessName)
    if (name.length < 3 || name.length > 150) {
      errors.businessName = person === 'JURIDICA' ? 'Ingresa la razón social' : 'Ingresa tu nombre completo como aparece en el RUT'
    }
    if (person === 'JURIDICA') {
      if (text(form.legalRepresentative).length < 3) {errors.legalRepresentative = 'Ingresa el representante legal'}
      if (!DIGITS_ONLY.test(onlyDigits(form.legalRepresentativeDocument))) {
        errors.legalRepresentativeDocument = 'Documento del representante inválido'
      }
    }
    required(errors, 'taxRegime', form.taxRegime, 'Selecciona el régimen tributario')
    if (form.personType === 'JURIDICA' && form.taxRegime === 'NO_RESPONSABLE_IVA') {
      errors.taxRegime = 'Una persona jurídica no puede ser no responsable de IVA'
    }
    // Mismas reglas que el back (C2): la no responsabilidad de impuesto al consumo es solo de personas naturales.
    if (form.personType === 'JURIDICA' && form.incResponsible === 'false') {
      errors.incResponsible = 'Una persona jurídica siempre es responsable del impuesto al consumo'
    }
  }

  if (step === MERCHANT_STEPS.ACTIVITY) {
    required(errors, 'catStore', form.catStore, 'Selecciona la categoría de la tienda')
    if (!form.primaryActivity) {errors.primaryActivity = 'Selecciona la actividad económica principal'}
    const secondary = form.secondaryActivities ?? []
    if (secondary.length > MAX_SECONDARY_ACTIVITIES) {
      errors.secondaryActivities = `Máximo ${MAX_SECONDARY_ACTIVITIES} actividades secundarias`
    }
  }

  if (step === MERCHANT_STEPS.LOCATION) {
    required(errors, 'countryId', location.countryId, 'Selecciona el país')
    required(errors, 'code_dId', location.code_dId, 'Selecciona el departamento')
    required(errors, 'ctId', location.ctId, 'Selecciona la ciudad')
    required(errors, 'rId', location.rId, 'Selecciona el tipo de vía')
    required(errors, 'viaPrincipal', form.viaPrincipal, 'Ingresa la vía principal')
    required(errors, 'secVia', form.secVia, 'Ingresa el número')
    required(errors, 'neighborhoodStore', form.neighborhoodStore, 'Ingresa el barrio')
  }

  if (step === MERCHANT_STEPS.CONFIRM) {
    if (!form.acceptTerms) {errors.acceptTerms = 'Debes aceptar los términos y condiciones'}
    if (!form.acceptPrivacy) {errors.acceptPrivacy = 'Debes autorizar el tratamiento de datos'}
    if (!form.acceptFundsOrigin) {errors.acceptFundsOrigin = 'Debes declarar el origen de los fondos'}
  }

  return errors
}

/** Dirección legible a partir de las partes (p. ej. "Calle 10 # 5-20, Apto 301"). */
export const formatAddress = (roadName: string | undefined, form: MerchantForm): string => {
  const main = [roadName, text(form.viaPrincipal)].filter(Boolean).join(' ')
  const number = text(form.secVia) ? `# ${text(form.secVia)}` : ''
  const complement = text(form.uLocation)
  return [[main, number].filter(Boolean).join(' '), complement].filter(Boolean).join(', ')
}

/** Construye el `IStore` (incluye `legal`) para `newRegisterStore`. */
const triState = (value?: string): boolean | null => value === 'true' ? true : value === 'false' ? false : null

/**
 * Responsabilidades declaradas en el alta. La de IVA solo se envía en Régimen Simple (en los demás la
 * fija el régimen); la de impuesto al consumo, tal como se eligió. Sin elección → null (sin declarar).
 * @param form formulario del alta.
 * @returns campos `vatResponsible` e `incResponsible` de la entrada legal.
 */
export const declaredResponsibilities = (form: MerchantForm): { vatResponsible: boolean | null, incResponsible: boolean | null } => ({
  vatResponsible: form.taxRegime === SIMPLE_REGIME ? triState(form.vatResponsible) : null,
  incResponsible: triState(form.incResponsible)
})

export const buildRegisterInput = (params: {
  form: MerchantForm
  location: MerchantLocation
  roadName?: string
  userId?: string
  email?: string
}) => {
  const { form, location, roadName, userId, email } = params
  const isJuridica = form.personType === 'JURIDICA'
  const documentNumber = String(form.documentNumber ?? '').replaceAll(/[\s.-]/g, '').toUpperCase()
  return {
    id: userId,
    cId: location.countryId,
    dId: location.code_dId,
    ctId: location.ctId,
    catStore: form.catStore,
    storeOwner: text(form.storeOwner),
    storeName: text(form.storeName),
    emailStore: email,
    storePhone: onlyDigits(form.uPhoNum),
    uPhoNum: onlyDigits(form.uPhoNum),
    socialRaz: text(form.businessName),
    documentIdentifier: documentNumber,
    NitStore: form.documentType === 'NIT' ? documentNumber : null,
    typeRegiments: form.taxRegime,
    neighborhoodStore: text(form.neighborhoodStore),
    Viaprincipal: text(form.viaPrincipal),
    secVia: text(form.secVia),
    ULocation: text(form.uLocation),
    addressStore: formatAddress(roadName, form),
    legal: {
      personType: form.personType,
      documentType: form.documentType,
      documentNumber,
      businessName: text(form.businessName),
      legalRepresentative: isJuridica ? text(form.legalRepresentative) : null,
      legalRepresentativeDocument: isJuridica ? onlyDigits(form.legalRepresentativeDocument) : null,
      taxRegime: form.taxRegime,
      ...declaredResponsibilities(form),
      primaryActivity: form.primaryActivity,
      secondaryActivities: form.secondaryActivities ?? [],
      acceptTerms: Boolean(form.acceptTerms),
      acceptPrivacy: Boolean(form.acceptPrivacy),
      acceptFundsOrigin: Boolean(form.acceptFundsOrigin)
    }
  }
}
