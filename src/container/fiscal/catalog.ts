import type { FiscalDocumentType } from 'npm-pkg-hook'

/** Tipos de identificación de la DIAN (anexo técnico, tabla 13.2.1). */
export const IDENTIFICATION_TYPES: ReadonlyArray<{ value: string, label: string }> = [
  { value: '13', label: 'Cédula de ciudadanía' },
  { value: '31', label: 'NIT' },
  { value: '22', label: 'Cédula de extranjería' },
  { value: '41', label: 'Pasaporte' },
  { value: '48', label: 'Permiso por protección temporal (PPT)' },
  { value: '47', label: 'Permiso especial de permanencia (PEP)' },
  { value: '12', label: 'Tarjeta de identidad' },
  { value: '11', label: 'Registro civil' },
  { value: '21', label: 'Tarjeta de extranjería' },
  { value: '42', label: 'Documento de identificación extranjero' },
  { value: '50', label: 'NIT de otro país' },
  { value: '91', label: 'NUIP' }
]
export const NIT_CODE = '31'
export const CITIZEN_CARD_CODE = '13'

/** Sin ninguna de las demás responsabilidades: excluye a las otras. */
export const NO_RESPONSIBILITY = 'R-99-PN'
export const RESPONSIBILITIES: ReadonlyArray<{ value: string, label: string }> = [
  { value: NO_RESPONSIBILITY, label: 'No aplica – Otros (R-99-PN)' },
  { value: 'O-13', label: 'Gran contribuyente (O-13)' },
  { value: 'O-15', label: 'Autorretenedor (O-15)' },
  { value: 'O-23', label: 'Agente de retención de IVA (O-23)' },
  { value: 'O-47', label: 'Régimen simple de tributación (O-47)' }
]

export const TAX_SCHEMES: ReadonlyArray<{ value: string, label: string }> = [
  { value: 'ZZ', label: 'No responsable de IVA ni de consumo' },
  { value: '01', label: 'IVA' },
  { value: '04', label: 'Impuesto al consumo (INC)' },
  { value: 'ZA', label: 'IVA e impuesto al consumo' }
]

export const DOCUMENT_TYPE_LABEL: Readonly<Record<FiscalDocumentType, string>> = {
  INVOICE: 'Factura electrónica',
  POS: 'Documento equivalente POS',
  CREDIT_NOTE: 'Nota crédito',
  POS_ADJUSTMENT: 'Nota de ajuste POS',
  SUPPORT: 'Documento soporte',
  SUPPORT_ADJUSTMENT: 'Nota de ajuste de documento soporte'
}

/** Las notas usan un consecutivo propio del comercio: la DIAN no autoriza un rango para ellas. */
export const needsResolution = (type: FiscalDocumentType): boolean => type === 'INVOICE' || type === 'POS' || type === 'SUPPORT'

export const FISCAL_SETTINGS_PATH = '/configuration/electronic-invoicing'
export const FISCAL_DOCUMENTS_PATH = '/finance/electronic-invoicing'
