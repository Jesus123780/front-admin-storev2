import type {
 ThirdParty, ThirdPartyDocType, ThirdPartyInput, ThirdPartyKind, ThirdPartyTaxFlags
} from 'npm-pkg-hook'

export interface SupplierFormValues extends ThirdPartyTaxFlags {
  kind: ThirdPartyKind
  docType: ThirdPartyDocType
  docNumber: string
  dv: string
  name: string
  tradeName: string
  email: string
  phone: string
  address: string
  municipalityCode: string
  contactName: string
  paymentTermDays: string
  isCustomer: boolean
  notes: string
}

export const EMPTY_SUPPLIER: SupplierFormValues = {
  kind: 'JURIDICA', docType: 'NIT', docNumber: '', dv: '', name: '', tradeName: '', email: '', phone: '', address: '',
  municipalityCode: '', contactName: '', paymentTermDays: '0', isCustomer: false, notes: '',
  vatResponsible: false, incResponsible: false, largeTaxpayer: false, selfWithholder: false, simpleRegime: false, invoicingObligation: false
}

export const valuesFromSupplier = (party: ThirdParty): SupplierFormValues => ({
  kind: party.kind,
  docType: party.docType,
  docNumber: party.docNumber,
  dv: party.dv ?? '',
  name: party.name,
  tradeName: party.tradeName ?? '',
  email: party.email ?? '',
  phone: party.phone ?? '',
  address: party.address ?? '',
  municipalityCode: party.municipalityCode ?? '',
  contactName: party.contactName ?? '',
  paymentTermDays: String(party.paymentTermDays ?? 0),
  isCustomer: party.isCustomer,
  notes: party.notes ?? '',
  vatResponsible: Boolean(party.currentProfile?.vatResponsible),
  incResponsible: Boolean(party.currentProfile?.incResponsible),
  largeTaxpayer: Boolean(party.currentProfile?.largeTaxpayer),
  selfWithholder: Boolean(party.currentProfile?.selfWithholder),
  simpleRegime: Boolean(party.currentProfile?.simpleRegime),
  invoicingObligation: Boolean(party.currentProfile?.invoicingObligation)
})

export const toInput = (values: SupplierFormValues): ThirdPartyInput => ({
  kind: values.kind,
  docType: values.docType,
  docNumber: values.docNumber.trim(),
  dv: values.docType === 'NIT' ? values.dv.trim() || null : null,
  name: values.name,
  tradeName: values.tradeName || null,
  email: values.email || null,
  phone: values.phone || null,
  address: values.address || null,
  municipalityCode: values.municipalityCode || null,
  contactName: values.contactName || null,
  paymentTermDays: Number.parseInt(values.paymentTermDays || '0', 10),
  isSupplier: true,
  isCustomer: values.isCustomer,
  notes: values.notes || null
})

export const toFlags = (values: SupplierFormValues): ThirdPartyTaxFlags => ({
  vatResponsible: values.vatResponsible,
  incResponsible: values.incResponsible,
  largeTaxpayer: values.largeTaxpayer,
  selfWithholder: values.selfWithholder,
  simpleRegime: values.simpleRegime,
  invoicingObligation: values.invoicingObligation
})

/** Vista previa del DV (la autoridad es el backend): módulo 11 de la DIAN. */
export const previewNitDv = (nit: string): string => {
  const digits = nit.replace(/\D/g, '')
  if (!digits) {return ''}
  const weights = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71]
  let sum = 0
  for (let i = 0; i < digits.length && i < weights.length; i++) {sum += Number(digits[digits.length - 1 - i]) * weights[i]}
  const residue = sum % 11
  return String(residue > 1 ? 11 - residue : residue)
}

export type TaxFlagKey = keyof ThirdPartyTaxFlags

export interface TaxFlagInfo {
  key: TaxFlagKey
  label: string
  /** Resumen de una línea, visible bajo la etiqueta. */
  hint: string
  /** Cuándo marcarla y qué efecto tiene en las compras (docs/audits/research/01-legal.md, roadmap 07 §46). */
  help: string
  icon: string
}

/**
 * Responsabilidades del RUT del proveedor. Nunca se infieren: el comerciante las copia del RUT vigente.
 * Sus efectos contables siguen marcados [VALIDAR CONTADOR] en el dominio.
 */
export const TAX_FLAG_LABELS: readonly TaxFlagInfo[] = [
  {
    key: 'vatResponsible',
    label: 'Responsable de IVA',
    hint: 'Cobra IVA en sus facturas',
    help: 'Márcala si su RUT dice «Responsable de IVA». El IVA que te cobra puede ser descontable si la compra tiene factura electrónica.',
    icon: 'IconInvoice'
  },
  {
    key: 'incResponsible',
    label: 'Responsable de INC',
    hint: 'Cobra impuesto al consumo',
    help: 'Impuesto nacional al consumo: lo cobran, por ejemplo, restaurantes y bares. El INC que pagas en una compra es costo, no se descuenta.',
    icon: 'IconLunch'
  },
  {
    key: 'invoicingObligation',
    label: 'Obligado a facturar',
    hint: 'Debe entregarte factura electrónica',
    help: 'Debe expedir factura electrónica. Sin ella, el IVA de la compra no es descontable.',
    icon: 'IconTicket'
  },
  {
    key: 'largeTaxpayer',
    label: 'Gran contribuyente',
    hint: 'Calificado así por la DIAN',
    help: 'La DIAN lo designa por resolución y figura en su RUT. Cambia las retenciones que aplican entre ustedes.',
    icon: 'IconShield'
  },
  {
    key: 'selfWithholder',
    label: 'Autorretenedor',
    hint: 'No se le practica retención en la fuente',
    help: 'Se practica la retención a sí mismo: cuando le pagas no le descuentas retención en la fuente.',
    icon: 'IconRestore'
  },
  {
    key: 'simpleRegime',
    label: 'Régimen SIMPLE',
    hint: 'Régimen Simple de Tributación',
    help: 'Paga sus impuestos en el Régimen Simple de Tributación (RST). Figura en su RUT como «SIMPLE».',
    icon: 'IconLedgerEntry'
  }
]

/** Una persona jurídica se identifica con NIT o NIT extranjero (regla del backend `THIRD_PARTY_KIND_INVALID`). */
export const JURIDICA_DOC_TYPES: readonly ThirdPartyDocType[] = ['NIT', 'NIT_EXT']

export const docTypeAllowed = (kind: ThirdPartyKind, docType: ThirdPartyDocType): boolean =>
  kind === 'NATURAL' || JURIDICA_DOC_TYPES.includes(docType)

/** Cambia el tipo de persona y ajusta el documento a uno admitido, sin tocar el número ya escrito. */
export const withKind = (values: SupplierFormValues, kind: ThirdPartyKind): SupplierFormValues => {
  if (values.kind === kind) {return values}
  if (docTypeAllowed(kind, values.docType)) {
    // Natural con NIT sin número escrito: la cédula es el documento habitual.
    return kind === 'NATURAL' && values.docType === 'NIT' && !values.docNumber.trim() ? { ...values, kind, docType: 'CC' } : { ...values, kind }
  }
  return { ...values, kind, docType: 'NIT' }
}

export const nameLabelOf = (kind: ThirdPartyKind): string => (kind === 'JURIDICA' ? 'Razón social' : 'Nombre completo')

/**
 * Separa un NIT pegado con dígito ("900.123.456-7") en número y DV. Si no trae guion, devuelve el texto sin
 * puntos ni espacios. El backend recalcula y valida el DV de todos modos.
 */
export const splitNit = (text: string): { docNumber: string, dv: string | null } => {
  const clean = text.replace(/[\s.]/g, '')
  const match = /^(\d{3,15})-(\d)$/.exec(clean)
  return match ? { docNumber: match[1], dv: match[2] } : { docNumber: clean, dv: null }
}
