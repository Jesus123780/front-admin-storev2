import type {
 FiscalDocumentStatus, FiscalDocumentType, FiscalEnvironment, FiscalPeriodTotal 
} from 'npm-pkg-hook'

/** Suma exacta de importes en texto decimal con dos cifras, sin pasar por coma flotante. */
export const addMoney = (values: readonly string[]): string => {
  const cents = values.reduce((total, value) => {
    const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value)
    if (!match) {throw new Error(`Importe no válido: ${value}`)}
    const amount = BigInt(match[2]) * BigInt(100) + BigInt((match[3] ?? '').padEnd(2, '0'))
    return match[1] ? total - amount : total + amount
  }, BigInt(0))
  const text = (cents < BigInt(0) ? -cents : cents).toString().padStart(3, '0')
  return `${cents < BigInt(0) ? '-' : ''}${text.slice(0, -2)}.${text.slice(-2)}`
}

export interface SummaryRow { docType: FiscalDocumentType, documents: number, payable: string, taxes: string }
export interface PeriodView { accepted: SummaryRow[], waiting: SummaryRow[], rejected: SummaryRow[] }

const WAITING: ReadonlySet<FiscalDocumentStatus> = new Set(['READY', 'SENDING', 'UNCERTAIN'])

/**
 * Agrupa el período de un solo ambiente: lo validado, lo que espera respuesta y lo rechazado nunca se suman entre sí,
 * porque un rechazado puede tener reemplazo y contaría dos veces.
 */
export const periodView = (totals: readonly FiscalPeriodTotal[], environment: FiscalEnvironment): PeriodView => {
  const group = (matches: (status: FiscalDocumentStatus) => boolean): SummaryRow[] => {
    const rows = new Map<FiscalDocumentType, SummaryRow>()
    for (const total of totals) {
      if (total.environment !== environment || !matches(total.status)) {continue}
      const row = rows.get(total.docType)
      rows.set(total.docType, {
        docType: total.docType, documents: (row?.documents ?? 0) + total.documents, payable: addMoney([row?.payable ?? '0', total.payable]), taxes: addMoney([row?.taxes ?? '0', total.taxes])
      })
    }
    return [...rows.values()]
  }
  return { accepted: group(status => status === 'ACCEPTED'), waiting: group(status => WAITING.has(status)), rejected: group(status => status === 'REJECTED') }
}
