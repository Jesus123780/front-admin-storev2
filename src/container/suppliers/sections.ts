import { type SupplierFormValues, TAX_FLAG_LABELS } from './form'

/**
 * Plazos de pago habituales. 0 = contado: la cuenta por pagar vence el mismo día de la factura
 * (`dueDateOf(issueDate, paymentTermDays)` en compras y gastos). El backend admite de 0 a 365.
 */
export const PAYMENT_TERM_PRESETS: ReadonlyArray<{ days: number, label: string }> = [
  { days: 0, label: 'Contado' },
  { days: 8, label: '8 días' },
  { days: 15, label: '15 días' },
  { days: 30, label: '30 días' },
  { days: 45, label: '45 días' },
  { days: 60, label: '60 días' }
]

export const isPresetTerm = (term: string): boolean => PAYMENT_TERM_PRESETS.some(preset => String(preset.days) === term.trim())

export const termLabel = (term: string): string => {
  const days = Number.parseInt(term, 10)
  if (!Number.isFinite(days)) {return 'Sin plazo'}
  if (days === 0) {return 'Contado'}
  return days === 1 ? '1 día' : `${days} días`
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

export const contactSummary = (values: SupplierFormValues, municipalityName?: string | null): string => {
  const filled = [values.contactName, values.phone, values.email, values.municipalityCode, values.address].filter(value => value.trim()).length
  if (!filled) {return 'Sin datos'}
  const place = municipalityName && values.municipalityCode ? ` · ${municipalityName}` : ''
  return `${count(filled, 'dato', 'datos')}${place}`
}

export const termsSummary = (values: SupplierFormValues): string =>
  `${termLabel(values.paymentTermDays)}${values.notes.trim() ? ' · con notas' : ''}`

export const taxSummary = (values: SupplierFormValues): string => {
  const selected = TAX_FLAG_LABELS.filter(flag => values[flag.key]).length
  return selected ? count(selected, 'marcada', 'marcadas') : 'Sin marcar'
}

export const SUPPLIER_STEPS = [
  { id: 'identity', label: 'Datos', title: 'Identificación' },
  { id: 'contact', label: 'Contacto', title: 'Contacto y ubicación' },
  { id: 'terms', label: 'Pago', title: 'Condiciones comerciales' },
  { id: 'tax', label: 'RUT', title: 'Responsabilidades del RUT' },
  { id: 'review', label: 'Revisión', title: 'Revisa los datos del proveedor' }
] as const

export type SupplierStep = typeof SUPPLIER_STEPS[number]['id']
