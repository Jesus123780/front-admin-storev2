import { getNumberCurrency } from 'pkg-components'

import { glossary, glossaryEntry } from '../../../../../finance/financialGlossary'
import type {
 OrderTotalRow, SaleCalculatedExtra, SaleCalculatedLine, SaleFinancials, SummaryEffect, TotalUnit 
} from '../../types/order'
import {
 decimalParts,formatCOP, formatPercent, moneyMinor 
} from './order-format'
export interface DisplayRow { key: string; label: string; text: string; effect: SummaryEffect; unit: TotalUnit; hint?: string }
const normalizeLabel = (v: string) => v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9%]/g, '')
const legacyKeys: Record<string,string> = { subtotal:'subtotal', extras:'totalExtras', impuestos:'totalVat', descuentos:'totalDiscounts', total:'grandTotal', descuentoglobal:'globalDiscountValue', 'descuentoaplicado%':'globalDiscountPercent', descuentoaplicado:'globalDiscountPercent', totalcondescuento:'grandTotalAfterGlobalDiscount', totalapagar:'payableTotal' }
const discountKeys = new Set(['discountAmount','globalDiscountValue','totalDiscounts'])
const finalKeys = new Set(['payableTotal','grandTotalAfterGlobalDiscount'])
export const isVerified = (f?: SaleFinancials | null): boolean => f?.source === 'persisted' && f.valid === true && f.breakdownVerified === true
export function rowValue(row: OrderTotalRow): unknown { return row.exactValue ?? row.numericValue ?? row.value }
function makeRow(row: OrderTotalRow, key: string, effect: SummaryEffect, currency: string, label = row.name.replace(/:\s*$/, '')): DisplayRow {
  const unit = row.unit ?? (key === 'globalDiscountPercent' || key === 'discountPercent' ? 'PERCENT' : 'MONEY')
  const v = rowValue(row)
  let text = unit === 'PERCENT' ? formatPercent(v) : formatCOP(v, currency)
  if (effect === 'SUBTRACT' && unit === 'MONEY' && (moneyMinor(v) ?? BigInt(0)) > BigInt(0) && text !== '—') {text = `− ${text}`}
  const g = glossary(key)
  return { key, label: g?.label ?? label, text, unit, effect, ...(g?.hint ? { hint: g.hint } : {}) }
}
export function getSummary(f?: SaleFinancials | null, legacy?: (OrderTotalRow | null)[] | null) {
  const currency = getNumberCurrency()
  if (f) {
    const trusted = isVerified(f)
    const summary = (f.summary ?? []).filter((row): row is NonNullable<typeof row> => Boolean(row))
    const allowedUnverified = new Set(['gross','discountAmount','netTotal','delivery','tip','payableTotal'])
    const netEqualsPayable = moneyMinor(f.exact?.netTotal ?? f.netTotal) !== null && moneyMinor(f.exact?.netTotal ?? f.netTotal) === moneyMinor(f.exact?.payableTotal ?? f.payableTotal)
    const rows = summary.filter(r => trusted || allowedUnverified.has(r.key)).filter(r => r.key !== 'payableTotal' && !(netEqualsPayable && r.key === 'netTotal'))
      .map(r => makeRow(r,r.key,r.effect,currency))
    // TAX-3.4: impuesto real del snapshot. Incluido = informativo; excluido = suma (ya está en el total).
    const tax = (f as { tax?: { includedTotal?: unknown; addedTotal?: unknown } | null }).tax
    if (tax) {
      // El back también emite filas fiscales en `summary` (totalVat / taxIncluded): se sustituyen, no se duplican.
      const TAX_KEYS = new Set(['totalVat', 'taxIncluded', 'taxAdded'])
      const at = rows.findIndex((r: DisplayRow) => TAX_KEYS.has(r.key))
      const taxRows: DisplayRow[] = []
      if (isPositiveMoney(tax.addedTotal)) {taxRows.push({ key: 'taxAdded', label: glossaryEntry('taxAdded').label, hint: glossaryEntry('taxAdded').hint, text: formatCOP(tax.addedTotal, currency), effect: 'ADD', unit: 'MONEY' })}
      if (isPositiveMoney(tax.includedTotal)) {taxRows.push({ key: 'taxIncluded', label: glossaryEntry('taxIncluded').label, hint: glossaryEntry('taxIncluded').hint, text: formatCOP(tax.includedTotal, currency), effect: 'INFO', unit: 'MONEY' })}
      const kept = rows.filter((r: DisplayRow) => !TAX_KEYS.has(r.key))
      kept.splice(at < 0 ? kept.length : at, 0, ...taxRows)
      rows.splice(0, rows.length, ...kept)
    }
    // Never infer from legacy rows when a structured financial response exists.
    const final = formatCOP(f.exact?.payableTotal ?? f.payableTotal,currency)
    // THIRD_PARTY_DIRECT: the customer pays the provider straight; it is outside the POS collection (payableTotal).
    // The amounts come already settled by the server (summary rows): nothing is added or recomputed here.
    const externalRow = summary.find(r => r.key === 'externalDeliveryPayment')
    const customerRow = summary.find(r => r.key === 'customerTotal')
    const external = trusted && externalRow && isPositiveMoney(rowValue(externalRow))
      ? { amount: formatCOP(rowValue(externalRow), currency), customerTotal: customerRow ? formatCOP(rowValue(customerRow), currency) : null }
      : null
    const shownRows = external ? rows.filter(r => r.key !== 'externalDeliveryPayment' && r.key !== 'customerTotal') : rows
    // Collected for a provider: "Importe de terceros" is the same money as the delivery line, so it is one line
    // that says whose it is instead of two identical amounts.
    if (summary.some(r => r.key === 'thirdPartyPayable')) {
      const third = glossaryEntry('deliveryThird')
      for (let i = shownRows.length - 1; i >= 0; i--) {
        if (shownRows[i].key === 'thirdPartyPayable') {shownRows.splice(i, 1)}
        else if (shownRows[i].key === 'delivery') {shownRows[i] = { ...shownRows[i], label: third.label, hint: third.hint }}
      }
    }
    return { rows: shownRows, final, finalLabel: f.source === 'persisted' ? glossaryEntry('saleTotal').label : 'Total de referencia', finalHint: glossaryEntry('saleTotal').hint, mode: trusted ? 'verified' as const : 'review' as const, external }
  }
  const source = (legacy ?? []).filter((r): r is OrderTotalRow => Boolean(r))
  const keyed = source.map(r => ({ r,key:r.key || legacyKeys[normalizeLabel(r.name)] || '' }))
  const final = keyed.find(x => x.key === 'payableTotal') ?? keyed.find(x => x.key === 'grandTotalAfterGlobalDiscount') ?? keyed.find(x => x.key === 'grandTotal')
  const rows = keyed.filter(x => x !== final).map(({ r,key },index) => makeRow(r,key || `legacy-${index}`,discountKeys.has(key) ? 'SUBTRACT' : key==='totalExtras' || key==='globalDiscountPercent' ? 'INFO' : key==='subtotal'||key==='grandTotal'?'TOTAL':'ADD',currency,key==='subtotal'?'Subtotal (incluye extras)':key==='totalExtras'?'Complementos (incluidos)':undefined))
  return { rows, final:final ? makeRow(final.r,final.key,'TOTAL',currency).text : '—', finalLabel:'Total informado', finalHint: '', mode:'legacy' as const, external: null }
}
/** Join only by sale-line ID. Duplicate/missing identities are not guessable. */
export function indexUnique<T extends {id:string}>(items?: readonly (T | null)[] | null): Map<string,T> {
  const map=new Map<string,T>(), duplicates=new Set<string>()
  for(const item of items??[]) { if(!item?.id || duplicates.has(item.id)) {continue;} if(map.has(item.id)){map.delete(item.id);duplicates.add(item.id)}else {map.set(item.id,item)} }
  return map
}
export const getVerifiedLines = (f?: SaleFinancials | null): Map<string,SaleCalculatedLine> => isVerified(f) ? indexUnique(f?.calculated?.lines) : new Map()
export const getLineExtras = (line?: SaleCalculatedLine): Map<string,SaleCalculatedExtra> => indexUnique(line?.extras)
export function isCashPayment(name?: string | null): boolean { return /^(efectivo|cash|pago en efectivo|dinero en efectivo)$/.test((name??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ')) }
export function isPositiveMoney(value: unknown): boolean { return (moneyMinor(value)??BigInt(0))>BigInt(0) }
export function validQuantity(value: unknown): number | null {const d=decimalParts(value); if(!d||/[1-9]/.test(d.fraction)){return null;} const n=Number(d.whole);return Number.isSafeInteger(n)&&n>=0?n:null}
