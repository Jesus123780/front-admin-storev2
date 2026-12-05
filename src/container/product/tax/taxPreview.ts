import {
  computeLineTax, minor, moneyNumber, productMinor
} from 'exact-cart-totals'
import type { StoreTaxProfile, TaxCategory } from 'npm-pkg-hook'
import { parseLocaleNumber } from 'pkg-components'

/** Valor de la UI para "heredar de la tienda" (NewSelect no maneja bien ''). */
export const TAX_INHERIT = 'STORE_DEFAULT'

/**
 * Valor del producto (boolean | 'true' | 'false' | null) → opción del selector.
 * Espejo local de `toPriceIncludesTaxChoice` (npm-pkg-hook está mockeado en jest).
 * @param value valor del formulario o del producto.
 * @returns '' (hereda), 'true' o 'false'.
 */
export const toIncludedChoice = (value: unknown): '' | 'true' | 'false' => {
  if (value === true || value === 'true') {return 'true'}
  if (value === false || value === 'false') {return 'false'}
  return ''
}

export interface TaxPreviewAmounts {
  base: number
  tax: number
  total: number
}

export interface EffectiveTax {
  category: TaxCategory | null
  included: boolean
  /** El producto no tiene taxCode propio. */
  codeInherited: boolean
  /** El producto no tiene priceIncludesTax propio. */
  includedInherited: boolean
  /**
   * Hereda el código sin dato del back (`taxPreview`): el cobro resuelve categoría → actividad de la
   * categoría → tienda, así que el impuesto final puede venir de la categoría del producto.
   */
  categoryMayOverride: boolean
}

/** Impuesto efectivo que resolvió el back para el producto guardado (`ProductFood.taxPreview`). */
export interface InheritedTax {
  code?: string | null
  included?: boolean | null
}

type Profile = Pick<StoreTaxProfile, 'defaultTaxCode' | 'pricesIncludeTax'> | null | undefined

/** Redondeo half-up exacto a 2 decimales con el motor (sin float × 100). */
const round2 = (value: number): number => moneyNumber(productMinor(value, 1, 'half-up', 'taxPreview'))

/**
 * MON-3: el precio llega con el formato del locale activo de numberFormat ("1.190.000" en es-CO,
 * "1,190,000.50" en en-US); parseFloat lo truncaba a 1,19.
 * @param value precio del formulario.
 * @returns precio positivo con 2 decimales o 0.
 */
export const toPrice = (value: unknown): number => {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? parseLocaleNumber(value) : Number.NaN
  return Number.isFinite(parsed) && parsed > 0 ? round2(parsed) : 0
}

/**
 * Base/impuesto/total de una unidad con `computeLineTax` de exact-cart-totals 16
 * (misma regla que el back y el POS).
 * @param price precio exhibido del producto.
 * @param category categoría fiscal efectiva.
 * @param included el precio ya incluye el impuesto.
 * @returns montos de la vista previa.
 */
export const computeTaxPreview = (
  price: unknown,
  category: Pick<TaxCategory, 'kind' | 'rate' | 'amountPerUnit'> | null | undefined,
  included: boolean
): TaxPreviewAmounts => {
  const net = toPrice(price)
  if (!category) {return { base: net, tax: 0, total: net }}
  const kind = category.kind === 'PER_UNIT' ? 'PER_UNIT' : 'PERCENT'
  const tax = {
    code: 'PREVIEW',
    kind,
    rate: kind === 'PER_UNIT' ? 0 : Number(category.rate ?? 0),
    amountPerUnit: kind === 'PER_UNIT' ? round2(Number(category.amountPerUnit ?? 0)) : null,
    included
  } as const
  try {
    const line = computeLineTax(net, tax, 1)
    return { base: line.base, tax: line.amount, total: included ? net : moneyNumber(minor(net) + minor(line.amount)) }
  } catch {
    // Incluido por unidad mayor que el precio: el motor lo rechaza; la vista previa no bloquea.
    const perUnit = tax.amountPerUnit ?? 0
    return { base: 0, tax: perUnit, total: net }
  }
}

/**
 * Resuelve la categoría y el "incluye" efectivos (null en el producto = hereda).
 * @param input valores del producto, perfil de la tienda y catálogo.
 * @returns impuesto efectivo y si cada parte es heredada.
 */
export const resolveEffectiveTax = ({
  taxCode,
  priceIncludesTax,
  profile,
  categories,
  inherited
}: {
  taxCode?: string | null
  priceIncludesTax?: boolean | null
  profile: Profile
  categories: TaxCategory[]
  /** `taxPreview` del back (misma resolución que el cobro); null = sin dato (producto nuevo o categoría cambiada). */
  inherited?: InheritedTax | null
}): EffectiveTax => {
  // '' o espacios = heredar (igual que blankToNull del back).
  const ownCode = taxCode?.trim()
  const codeInherited = !ownCode
  const backCode = inherited?.code?.trim()
  const code = codeInherited ? backCode || profile?.defaultTaxCode?.trim() : ownCode
  const includedInherited = priceIncludesTax === null || priceIncludesTax === undefined
  const backIncluded = inherited?.included
  return {
    category: categories.find(item => item.code === code) ?? null,
    // Ley 1480 art. 26: por defecto el precio exhibido incluye impuestos.
    included: includedInherited
      ? (typeof backIncluded === 'boolean' ? backIncluded : profile?.pricesIncludeTax !== false)
      : Boolean(priceIncludesTax),
    codeInherited,
    includedInherited,
    categoryMayOverride: codeInherited && !backCode
  }
}

/**
 * Línea "Base $X · IVA 19% $Y · Total $Z".
 * @param amounts montos calculados.
 * @param label etiqueta de la categoría.
 * @param money formateador de moneda.
 * @returns texto de la vista previa.
 */
export const formatTaxPreviewLine = (
  amounts: TaxPreviewAmounts,
  label: string,
  money: (value: number) => string
): string => `Base ${money(amounts.base)} · ${label} ${money(amounts.tax)} · Total ${money(amounts.total)}`

/**
 * Valida el código contra el catálogo ('' / null = hereda, válido).
 * @param code código elegido.
 * @param categories catálogo cargado (vacío = aún no cargó: no bloquea).
 * @returns true si es válido.
 */
export const isValidTaxCode = (code: unknown, categories: Array<Pick<TaxCategory, 'code'>>): boolean => {
  const value = `${code ?? ''}`.trim()
  if (value === '' || value === TAX_INHERIT || categories.length === 0) {return true}
  return categories.some(item => item.code === value)
}

/** Actividad fiscal de la tienda. */
export const TAX_ACTIVITY = { RESTAURANT: 'RESTAURANT_INC', RETAIL: 'RETAIL_IVA' } as const

/** Categoría sugerida por actividad. */
export const SUGGESTED_TAX_CODE: Record<string, string> = {
  [TAX_ACTIVITY.RESTAURANT]: 'INC_8',
  [TAX_ACTIVITY.RETAIL]: 'IVA_19'
}

/**
 * C1: responsable de IVA efectivo (misma regla que el back): el valor del perfil fiscal o, si no
 * llega, derivado del régimen (solo NO_RESPONSABLE_IVA → no responsable).
 * @param regime régimen del perfil legal.
 * @param vatResponsible `storeTaxProfile.vatResponsible`.
 * @returns true si la tienda recauda IVA.
 */
export const isVatResponsible = (regime?: string | null, vatResponsible?: boolean | null): boolean =>
  typeof vatResponsible === 'boolean' ? vatResponsible : regime !== 'NO_RESPONSABLE_IVA'

/**
 * Categoría sugerida según actividad y régimen. Quien no responde por IVA no lo cobra (el back baja la
 * familia IVA a NO_GRAVADO): comercio → NO_GRAVADO; restaurante conserva INC_8.
 * @param activity actividad efectiva.
 * @param regime régimen del perfil legal.
 * @param vatResponsible responsable de IVA efectivo del perfil fiscal (C1).
 * @returns código sugerido o undefined.
 */
export const suggestedTaxCodeFor = (activity?: string | null, regime?: string | null, vatResponsible?: boolean | null): string | undefined => {
  if (!activity) {return undefined}
  if (!isVatResponsible(regime, vatResponsible) && activity === TAX_ACTIVITY.RETAIL) {return 'NO_GRAVADO'}
  return SUGGESTED_TAX_CODE[activity]
}

/**
 * Categorías aplicables a la actividad: restaurante (excluido de IVA) no ofrece
 * tarifas de IVA salvo "excluido"; comercio no ofrece el INC de consumo.
 * @param categories catálogo.
 * @param activity RESTAURANT_INC | RETAIL_IVA.
 * @returns categorías filtradas (todas si no hay actividad).
 */
export const filterCategoriesByActivity = (categories: TaxCategory[], activity?: string | null): TaxCategory[] => {
  if (activity === TAX_ACTIVITY.RESTAURANT) {
    return categories.filter(item => item.family !== 'IVA' || item.code === 'IVA_EXCLUIDO')
  }
  if (activity === TAX_ACTIVITY.RETAIL) {
    return categories.filter(item => item.family !== 'INC' || item.kind === 'PER_UNIT')
  }
  return categories
}

/**
 * Efecto del régimen del perfil legal (solo lectura).
 * @param regime RESPONSABLE_IVA | NO_RESPONSABLE_IVA | REGIMEN_SIMPLE.
 * @param vatResponsible responsable de IVA efectivo del perfil fiscal (C1).
 * @returns texto para el usuario.
 */
export const describeRegime = (regime?: string | null, vatResponsible?: boolean | null): string => {
  if (regime === 'REGIMEN_SIMPLE' && vatResponsible === false) {
    return 'Régimen Simple, no responsable de IVA: no cobra IVA (los productos con IVA se venden como no gravados); restaurantes y bares cobran INC 8%'
  }
  switch (regime) {
    case 'NO_RESPONSABLE_IVA': return 'No responsable de IVA: no cobra IVA (los productos con IVA se venden como no gravados).'
    case 'RESPONSABLE_IVA': return 'Responsable de IVA: cobra el IVA de cada categoría.'
    case 'REGIMEN_SIMPLE': return 'Régimen Simple: restaurantes y bares cobran INC 8%.'
    default: return 'Sin régimen en el perfil legal. Complétalo en los datos del negocio.'
  }
}
