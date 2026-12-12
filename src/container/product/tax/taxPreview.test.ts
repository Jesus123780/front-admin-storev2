import type { TaxCategory } from 'npm-pkg-hook'
import { setNumberLocale } from 'pkg-components'

import {
  computeTaxPreview,
  describeRegime,
  filterCategoriesByActivity,
  filterExemptForRetailer,
  formatTaxPreviewLine,
  isValidTaxCode,
  isVatResponsible,
  resolveEffectiveTax,
  suggestedTaxCodeFor,
  TAX_INHERIT,
  toPrice
} from './taxPreview'

const cat = (code: string, family: string, rate: number | null, kind = 'PERCENT', amountPerUnit: number | null = null): TaxCategory =>
  ({ code, label: code, family, kind, rate, amountPerUnit, deductible: true, dianCode: null })
const CATALOG = [
  cat('IVA_19', 'IVA', 19), cat('IVA_5', 'IVA', 5), cat('IVA_EXCLUIDO', 'IVA', 0),
  cat('INC_8', 'INC', 8), cat('NO_GRAVADO', 'NONE', 0), cat('INC_BOLSA', 'INC', null, 'PER_UNIT', 73)
]

describe('computeTaxPreview', () => {
  it('precio incluido: base = round(neto/(1+t)), el total no cambia', () => {
    expect(computeTaxPreview(11900, CATALOG[0], true)).toEqual({ base: 10000, tax: 1900, total: 11900 })
    expect(computeTaxPreview('10800', CATALOG[3], true)).toEqual({ base: 10000, tax: 800, total: 10800 })
    // Redondeo half-up a 2 decimales.
    expect(computeTaxPreview(1000, CATALOG[0], true)).toEqual({ base: 840.34, tax: 159.66, total: 1000 })
  })

  it('precio excluido: el impuesto se suma', () => {
    expect(computeTaxPreview(10000, CATALOG[0], false)).toEqual({ base: 10000, tax: 1900, total: 11900 })
  })

  it('por unidad y sin categoría', () => {
    expect(computeTaxPreview(73, CATALOG[5], false)).toEqual({ base: 73, tax: 73, total: 146 })
    expect(computeTaxPreview('', null, true)).toEqual({ base: 0, tax: 0, total: 0 })
  })

  it('formatea la línea', () => {
    expect(formatTaxPreviewLine({ base: 1, tax: 2, total: 3 }, 'IVA 19%', v => `COP ${v}`))
      .toBe('Base COP 1 · IVA 19% COP 2 · Total COP 3')
  })
})

describe('MON-3: precio con formato del locale (numberFormat)', () => {
  afterEach(() => { setNumberLocale('es-CO') })
  it('es-CO "1.190.000" IVA 19 incluido = 1.000.000 / 190.000 (antes parseFloat → 1,19)', () => {
    setNumberLocale('es-CO')
    expect(toPrice('1.190.000')).toBe(1190000)
    expect(computeTaxPreview('1.190.000', CATALOG[0], true)).toEqual({ base: 1000000, tax: 190000, total: 1190000 })
  })
  it('en-US "1,190,000.50" = 1.190.000,50', () => {
    setNumberLocale('en-US')
    expect(toPrice('1,190,000.50')).toBe(1190000.5)
  })
  it('"119000" crudo y excluido: total exacto 141.610', () => {
    expect(toPrice('119000')).toBe(119000)
    expect(computeTaxPreview('119000', CATALOG[0], false)).toEqual({ base: 119000, tax: 22610, total: 141610 })
  })
  it('0,1 + 0,2 por unidad no arrastra error binario', () => {
    expect(computeTaxPreview('0,1', { kind: 'PER_UNIT', rate: null, amountPerUnit: 0.2 } as TaxCategory, false).total).toBe(0.3)
  })
})

describe('resolveEffectiveTax (herencia)', () => {
  const profile = { defaultTaxCode: 'INC_8', pricesIncludeTax: true }
  it('sin código propio usa el taxPreview del back (categoría INC_8 sobre tienda IVA_19), como el cobro', () => {
    const store = { defaultTaxCode: 'IVA_19', pricesIncludeTax: false }
    const tax = resolveEffectiveTax({ taxCode: '', profile: store, categories: CATALOG, inherited: { code: 'INC_8', included: false } })
    expect([tax.category?.code, tax.included, tax.categoryMayOverride]).toEqual(['INC_8', false, false])
    // 10.000 excluido → INC 800 (lo que cobra el back; antes el formulario mostraba IVA 1.900).
    expect(computeTaxPreview(10000, tax.category!, tax.included)).toMatchObject({ base: 10000, tax: 800, total: 10800 })
    // El código propio manda sobre el del back; sin dato del back cae a la tienda y avisa.
    expect(resolveEffectiveTax({ taxCode: 'IVA_5', profile: store, categories: CATALOG, inherited: { code: 'INC_8' } }).category?.code).toBe('IVA_5')
    const noData = resolveEffectiveTax({ taxCode: '', profile: store, categories: CATALOG, inherited: null })
    expect([noData.category?.code, noData.categoryMayOverride]).toEqual(['IVA_19', true])
  })
  it('null hereda de la tienda', () => {
    const tax = resolveEffectiveTax({ taxCode: '', priceIncludesTax: null, profile, categories: CATALOG })
    expect(tax).toMatchObject({ codeInherited: true, includedInherited: true, included: true })
    expect(tax.category?.code).toBe('INC_8')
  })
  it('espacios heredan como el back (blankToNull)', () => {
    const tax = resolveEffectiveTax({ taxCode: '   ', profile: { defaultTaxCode: 'IVA_19', pricesIncludeTax: true }, categories: CATALOG })
    expect(tax.codeInherited).toBe(true)
    expect(tax.category?.code).toBe('IVA_19')
  })
  it('explícito gana', () => {
    const tax = resolveEffectiveTax({ taxCode: 'IVA_5', priceIncludesTax: false, profile, categories: CATALOG })
    expect(tax).toMatchObject({ codeInherited: false, includedInherited: false, included: false })
    expect(tax.category?.code).toBe('IVA_5')
  })
  it('sin perfil: el precio incluye (Ley 1480)', () => {
    expect(resolveEffectiveTax({ profile: null, categories: CATALOG }).included).toBe(true)
  })
})

describe('validación y filtros', () => {
  it('taxCode pertenece al catálogo', () => {
    expect(isValidTaxCode('IVA_19', CATALOG)).toBe(true)
    expect(isValidTaxCode('', CATALOG)).toBe(true)
    expect(isValidTaxCode(TAX_INHERIT, CATALOG)).toBe(true)
    expect(isValidTaxCode('IVA_21', CATALOG)).toBe(false)
    expect(isValidTaxCode('IVA_21', [])).toBe(true)
  })
  it('filtra por actividad', () => {
    expect(filterCategoriesByActivity(CATALOG, 'RESTAURANT_INC').map(c => c.code))
      .toEqual(['IVA_EXCLUIDO', 'INC_8', 'NO_GRAVADO', 'INC_BOLSA'])
    expect(filterCategoriesByActivity(CATALOG, 'RETAIL_IVA').map(c => c.code))
      .toEqual(['IVA_19', 'IVA_5', 'IVA_EXCLUIDO', 'NO_GRAVADO', 'INC_BOLSA'])
  })
  it('C3: el no productor no puede elegir exento, salvo que el producto ya lo tenga', () => {
    const withExempt = [...CATALOG, { code: 'IVA_EXENTO', label: 'IVA exento (0%)', family: 'IVA', kind: 'PERCENT' } as TaxCategory]
    const codes = (exemptProducer?: boolean | null, current?: string | null) => filterExemptForRetailer(withExempt, exemptProducer, current).map(c => c.code)
    expect(codes(false)).not.toContain('IVA_EXENTO')
    expect(codes(false, 'IVA_EXENTO')).toContain('IVA_EXENTO')
    expect(codes(null)).toContain('IVA_EXENTO')
    expect(codes(true)).toContain('IVA_EXENTO')
    expect(codes(undefined)).toContain('IVA_EXENTO')
  })
  it('describe el régimen', () => {
    expect(describeRegime('NO_RESPONSABLE_IVA')).toContain('no cobra IVA')
  })
  it('C1: SIMPLE no responsable de IVA se describe y sugiere como no gravado en comercio', () => {
    expect(describeRegime('REGIMEN_SIMPLE', false)).toContain('no responsable de IVA')
    expect(describeRegime('REGIMEN_SIMPLE', true)).toBe(describeRegime('REGIMEN_SIMPLE'))
    expect(suggestedTaxCodeFor('RETAIL_IVA', 'REGIMEN_SIMPLE', false)).toBe('NO_GRAVADO')
    expect(suggestedTaxCodeFor('RESTAURANT_INC', 'REGIMEN_SIMPLE', false)).toBe('INC_8')
    expect(suggestedTaxCodeFor('RETAIL_IVA', 'REGIMEN_SIMPLE')).toBe('IVA_19')
    expect(suggestedTaxCodeFor('RETAIL_IVA', 'NO_RESPONSABLE_IVA')).toBe('NO_GRAVADO')
    expect(isVatResponsible('REGIMEN_SIMPLE', null)).toBe(true)
    expect(isVatResponsible('NO_RESPONSABLE_IVA', undefined)).toBe(false)
  })
})

describe('vista previa con importes fuera de rango', () => {
  it('toPrice no lanza con precios que el motor rechaza', () => {
    expect(toPrice(1e30)).toBe(0)
    expect(toPrice('9999999999999999999')).toBe(0)
    expect(toPrice(Number.MAX_SAFE_INTEGER)).toBe(0)
    expect(toPrice(999999999999.99)).toBe(999999999999.99)
  })

  it('computeTaxPreview no lanza y devuelve una vista previa neutra', () => {
    const iva = { kind: 'PERCENT', rate: 19, amountPerUnit: null } as const
    expect(() => computeTaxPreview(1e30, iva, false)).not.toThrow()
    expect(() => computeTaxPreview('99999999999999999999', iva, true)).not.toThrow()
    expect(computeTaxPreview(1e30, iva, false)).toEqual({ base: 0, tax: 0, total: 0 })
    // Tope del backend con impuesto sumado: el total supera el rango y tampoco rompe.
    expect(() => computeTaxPreview(90_000_000_000_000, iva, false)).not.toThrow()
  })
})
