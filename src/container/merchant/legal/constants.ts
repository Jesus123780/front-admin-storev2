/**
 * Catálogos legales para la vinculación del comercio (alineados con el
 * backend `merchant_legal` y con lo que piden pasarelas como Wompi).
 */
export const PERSON_TYPES = [
  { id: 'NATURAL', name: 'Persona natural', hint: 'Comerciante a nombre propio (cédula o NIT personal)' },
  { id: 'JURIDICA', name: 'Persona jurídica', hint: 'Empresa constituida (SAS, LTDA…) con NIT' }
] as const

export type PersonTypeId = (typeof PERSON_TYPES)[number]['id']

export const DOCUMENT_TYPES = [
  { id: 'CC', name: 'Cédula de ciudadanía' },
  { id: 'CE', name: 'Cédula de extranjería' },
  { id: 'PPT', name: 'Permiso por protección temporal' },
  { id: 'PA', name: 'Pasaporte' },
  { id: 'NIT', name: 'NIT' }
] as const

export const DOCUMENTS_BY_PERSON: Record<PersonTypeId, string[]> = {
  NATURAL: ['CC', 'CE', 'PPT', 'PA', 'NIT'],
  JURIDICA: ['NIT']
}

export const TAX_REGIMES = [
  { id: 'NO_RESPONSABLE_IVA', name: 'No responsable de IVA' },
  { id: 'RESPONSABLE_IVA', name: 'Responsable de IVA' },
  { id: 'REGIMEN_SIMPLE', name: 'Régimen Simple de Tributación (RST)' }
] as const

/** ONB-14: una persona jurídica no puede ser no responsable de IVA (art. 437 par. 3 ET). */
export const taxRegimesFor = (personType?: string) =>
  TAX_REGIMES.filter(regime => !(personType === 'JURIDICA' && regime.id === 'NO_RESPONSABLE_IVA'))

/** RUT: 1 principal + 1 secundaria + 2 "otras" => 3 adicionales. */
export const MAX_SECONDARY_ACTIVITIES = 3
