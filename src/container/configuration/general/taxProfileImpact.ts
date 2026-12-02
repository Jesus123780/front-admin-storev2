import { gql } from '@apollo/client'

/** R10.03 (PRF-12): simulación del back (resolveLineTax) de cuántos productos quedan en cada código. */
export const TAX_PROFILE_IMPACT = gql`
  query taxProfileImpact($change: TaxProfileChangeInput!) {
    taxProfileImpact(change: $change) {
      total
      changed
      before { code count }
      after { code count }
    }
  }
`

export interface TaxCodeCount { code: string, count: number }
export interface TaxProfileImpact { total: number, changed: number, before: TaxCodeCount[], after: TaxCodeCount[] }

/** Llaves fiscales que el back sabe simular (TaxProfileChangeInput). */
export const IMPACT_KEYS: readonly string[] = ['taxEnabled', 'taxActivity', 'taxDefaultCode', 'pricesIncludeTax']

const SPECIAL_LABELS: Record<string, string> = { SIN_IMPUESTO: 'Sin impuesto', INVALID: 'Código inválido' }

/** Cambio a simular con las llaves fiscales de `values`; null si no toca ninguna. */
export const impactChangeOf = (values: Record<string, unknown>): Record<string, unknown> | null => {
  const change = Object.fromEntries(Object.entries(values).filter(([key]) => IMPACT_KEYS.includes(key)))
  return Object.keys(change).length > 0 ? change : null
}

/** Texto del modal antes/después; null sin datos. */
export const taxProfileImpactSummary = (
  impact: TaxProfileImpact | null | undefined,
  categories: ReadonlyArray<{ code: string, label: string }> = []
): string | null => {
  if (!impact) {return null}
  const label = (code: string) => SPECIAL_LABELS[code] ?? categories.find(c => c.code === code)?.label ?? code
  const list = (rows: TaxCodeCount[]) => rows.length > 0 ? rows.map(r => `${label(r.code)}: ${r.count}`).join(', ') : 'ninguno'
  return `Productos por impuesto — Antes: ${list(impact.before)}. Después: ${list(impact.after)}. Cambian ${impact.changed} de ${impact.total}.`
}
