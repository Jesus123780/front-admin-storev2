import type { FinancialLedgerRow } from 'pkg-components'

import { taxRateLabel } from '../orders/tax/taxDisplay'
import { glossaryEntry } from './financialGlossary'
import { minorDecimal } from './refunds/refundMoney'

/** Base e impuesto de un importe devuelto, por código y tarifa (lo calcula el servidor con el snapshot de la venta). */
export interface TaxPortion { taxCode: string, rate: string, baseMinor: string, taxMinor: string }

/**
 * Filas «Base gravable · IVA 19%» e «Impuesto · IVA 19%» por tarifa. No calcula nada: solo presenta lo que
 * devolvió el servidor; sin snapshot fiscal (venta antigua) no hay filas.
 * @param portions - Desglose del servidor.
 * @param scope - Prefijo de las claves (evita duplicados entre grupos).
 * @returns Filas del ledger.
 */
export function taxPortionRows (portions: readonly TaxPortion[] | null | undefined, scope: string): FinancialLedgerRow[] {
  const base = glossaryEntry('taxBaseReturned')
  const tax = glossaryEntry('taxReturned')
  return (portions ?? []).flatMap(portion => {
    const name = taxRateLabel(portion.taxCode, 'PERCENT', portion.rate)
    return [
      { key: `${scope}-base-${portion.taxCode}-${portion.rate}`, label: `${base.label} · ${name}`, value: minorDecimal(portion.baseMinor), unit: 'MONEY', effect: 'INFO', emphasis: 'muted', hint: base.hint },
      { key: `${scope}-tax-${portion.taxCode}-${portion.rate}`, label: `${tax.label} · ${name}`, value: minorDecimal(portion.taxMinor), unit: 'MONEY', effect: 'INFO', emphasis: 'muted', hint: tax.hint }
    ] as FinancialLedgerRow[]
  })
}
