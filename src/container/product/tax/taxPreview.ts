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
  /** Categoría con la que el comercio venderá el producto (tras aplicar su responsabilidad fiscal). */
  category: TaxCategory | null
  /** Categoría elegida o heredada, antes de aplicar la responsabilidad del comercio. */
  chosenCategory: TaxCategory | null
  /** Motivo por el que `category` difiere de `chosenCategory`; null si son la misma. */
  conversion: TaxConversion | null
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

/** Perfil fiscal que usa la vista previa. Los campos de responsabilidad son opcionales: un paquete de hooks anterior no los trae. */
type Profile = (Pick<StoreTaxProfile, 'defaultTaxCode' | 'pricesIncludeTax'> & {
  regime?: string | null
  vatResponsible?: boolean | null
  exemptProducer?: boolean | null
}) | null | undefined

/** Motivo por el que el comercio vende el producto con otra categoría que la elegida. */
export type TaxConversion = 'NOT_VAT_RESPONSIBLE' | 'NOT_EXEMPT_PRODUCER'

/** Tributo DIAN del impuesto a la bolsa plástica. */
export const BAG_DIAN_CODE = '22'

/**
 * Misma regla que el cobro (`resolveLineTax` del back): quien no responde por IVA no cobra IVA ni el
 * impuesto a la bolsa (pasan a NO_GRAVADO); el no productor vende lo exento como excluido.
 * @param category categoría elegida o heredada.
 * @param profile perfil fiscal de la tienda.
 * @param categories catálogo.
 * @returns categoría con la que se venderá y el motivo del cambio (null si no cambia).
 */
export const applyStoreResponsibility = (
  category: TaxCategory | null,
  profile: Profile,
  categories: TaxCategory[]
): { category: TaxCategory | null, conversion: TaxConversion | null } => {
  if (!category || !profile) {return { category, conversion: null }}
  const find = (code: string) => categories.find(item => item.code === code) ?? null
  if (!isVatResponsible(profile.regime, profile.vatResponsible) && (category.family === 'IVA' || category.dianCode === BAG_DIAN_CODE)) {
    const target = find('NO_GRAVADO')
    return target ? { category: target, conversion: 'NOT_VAT_RESPONSIBLE' } : { category, conversion: null }
  }
  if (category.code === EXEMPT_TAX_CODE && profile.exemptProducer === false) {
    const target = find('IVA_EXCLUIDO')
    return target ? { category: target, conversion: 'NOT_EXEMPT_PRODUCER' } : { category, conversion: null }
  }
  return { category, conversion: null }
}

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
  if (!Number.isFinite(parsed) || parsed <= 0) {return 0}
  // El motor rechaza importes fuera del rango seguro (p. ej. un precio de 16 dígitos mientras se
  // escribe). La vista previa nunca debe romper el formulario: el límite lo informa la validación.
  try { return round2(parsed) } catch { return 0 }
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
  let amountPerUnit: number | null = null
  if (kind === 'PER_UNIT') {
    try { amountPerUnit = round2(Number(category.amountPerUnit ?? 0)) } catch { amountPerUnit = 0 }
  }
  const tax = {
    code: 'PREVIEW',
    kind,
    rate: kind === 'PER_UNIT' ? 0 : Number(category.rate ?? 0),
    amountPerUnit,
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
  const chosen = categories.find(item => item.code === code) ?? null
  const applied = applyStoreResponsibility(chosen, profile, categories)
  return {
    category: applied.category,
    chosenCategory: chosen,
    conversion: applied.conversion,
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

/** Código del catálogo para bienes exentos de IVA (art. 477 ET). */
export const EXEMPT_TAX_CODE = 'IVA_EXENTO'

/**
 * C3: una tienda que se declaró no productora de bienes exentos no los ofrece como categoría (el back
 * los vendería como excluidos). Se conserva la opción si es la que el producto ya tiene guardada, para
 * que el valor actual siga visible.
 * @param categories catálogo.
 * @param exemptProducer `storeTaxProfile.exemptProducer` (false = minorista; null = sin declarar).
 * @param currentCode código guardado en el producto.
 * @returns categorías que se pueden elegir.
 */
export const filterExemptForRetailer = (categories: TaxCategory[], exemptProducer?: boolean | null, currentCode?: string | null): TaxCategory[] =>
  exemptProducer === false
    ? categories.filter(item => item.code !== EXEMPT_TAX_CODE || item.code === currentCode)
    : categories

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

/** Aviso de la sección de impuesto del producto. */
export interface ProductTaxNotice {
  key: string
  type: 'info' | 'warning'
  message: string
}

export const BAG_LAW_NOTICE = 'Las bolsas plásticas de punto de pago están prohibidas desde julio de 2024 (Ley 2232 de 2022). Este impuesto aplica solo a bolsas permitidas; las reutilizables no lo causan.'

/**
 * Avisos en tiempo real del impuesto del producto: por qué se venderá con otra categoría, y lo que
 * conviene saber de la categoría elegida.
 * @param effective impuesto efectivo resuelto.
 * @returns avisos en orden de importancia; vacío si no hay nada que advertir.
 */
export const productTaxNotices = (effective: Pick<EffectiveTax, 'category' | 'chosenCategory' | 'conversion'>): ProductTaxNotice[] => {
  const notices: ProductTaxNotice[] = []
  const chosen = effective.chosenCategory
  const sold = effective.category?.label ?? 'No gravado'
  if (effective.conversion === 'NOT_VAT_RESPONSIBLE' && chosen) {
    notices.push({
      key: 'not-vat-responsible',
      type: 'info',
      message: chosen.dianCode === BAG_DIAN_CODE
        ? `Tu comercio no es responsable de IVA, así que no cobra el impuesto a la bolsa: este producto se venderá como «${sold}».`
        : `Tu comercio no es responsable de IVA: aunque elijas «${chosen.label}», este producto se venderá como «${sold}».`
    })
  }
  if (effective.conversion === 'NOT_EXEMPT_PRODUCER' && chosen) {
    notices.push({
      key: 'not-exempt-producer',
      type: 'info',
      message: `Tu comercio no es productor de bienes exentos: este producto se venderá como «${sold}». Puedes cambiarlo en Configuración → Perfil fiscal.`
    })
  }
  if (!effective.conversion && chosen?.dianCode === BAG_DIAN_CODE) {
    notices.push({ key: 'bag-law', type: 'info', message: BAG_LAW_NOTICE })
  }
  return notices
}
