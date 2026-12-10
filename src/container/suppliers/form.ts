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
  docNumber: values.docNumber,
  dv: values.dv.trim() || null,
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

export const TAX_FLAG_LABELS: ReadonlyArray<{ key: keyof ThirdPartyTaxFlags, label: string, hint: string }> = [
  { key: 'vatResponsible', label: 'Responsable de IVA', hint: 'Cobra IVA en sus facturas' },
  { key: 'incResponsible', label: 'Responsable de INC', hint: 'Impuesto nacional al consumo' },
  { key: 'invoicingObligation', label: 'Obligado a facturar', hint: 'Emite factura electrónica' },
  { key: 'largeTaxpayer', label: 'Gran contribuyente', hint: 'Calificado por la DIAN' },
  { key: 'selfWithholder', label: 'Autorretenedor', hint: 'No se le practica retención en la fuente' },
  { key: 'simpleRegime', label: 'Régimen SIMPLE', hint: 'Régimen simple de tributación' }
]
