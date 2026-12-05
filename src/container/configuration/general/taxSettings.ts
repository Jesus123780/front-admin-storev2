import type { TaxCategory } from 'npm-pkg-hook'
import type {
 SettingsSectionSchema, SettingsValue, SettingsValues 
} from 'pkg-components'

import {
  describeRegime,
  filterCategoriesByActivity,
  suggestedTaxCodeFor,
  TAX_ACTIVITY
} from '../../product/tax/taxPreview'

export const TAX_SECTION_ID = 'taxes'

export const TAX_ACTIVATION_WARNING = 'Las ventas nuevas discriminarán impuestos; las ventas anteriores no cambian.'

export const TAX_PRICES_EXCLUDED_CONFIRM = 'Los precios se cobrarán con el impuesto sumado (el cliente pagará más). ¿Continuar?'

/** R4.01: lista de productos filtrada por "Sin categoría fiscal" (ver product/list TAX_UNCLASSIFIED_PARAM). */
export const UNCLASSIFIED_PRODUCTS_HREF = '/products/view?all=true&taxUnclassified=1'

/**
 * R4.01 (PRD-19): "N productos usan la categoría por defecto (X). Revísalos." o null si no hay.
 * X es la etiqueta de la categoría heredada (o su código; "sin impuesto" si la tienda no tiene).
 */
export const unclassifiedProductsNotice = (
  total: number | null | undefined,
  inheritedTaxCode: string | null | undefined,
  categories: Array<Pick<TaxCategory, 'code' | 'label'>> = []
): string | null => {
  const count = Math.max(0, Math.trunc(Number(total) || 0))
  if (count === 0) {return null}
  const label = inheritedTaxCode
    ? categories.find(category => category.code === inheritedTaxCode)?.label ?? inheritedTaxCode
    : 'sin impuesto'
  return `${count} ${count === 1 ? 'producto usa' : 'productos usan'} la categoría por defecto (${label}). Revísalos.`
}

/** Aviso al activar impuestos; incluye el conteo de productos sin clasificar si los hay. */
export const taxActivationMessage = (notice: string | null): string =>
  notice ? `${TAX_ACTIVATION_WARNING} ${notice}` : TAX_ACTIVATION_WARNING

export const TAX_MISSING_CATEGORY_ERROR = 'Elige la actividad o la categoría por defecto antes de activar los impuestos.'

const isOff = (values: SettingsValues) => values.taxEnabled !== true

const isFilled = (value: SettingsValue | undefined) => typeof value === 'string' && value !== ''

/**
 * Validación previa a guardar un ajuste fiscal.
 * - Activar impuestos exige actividad (ajuste o derivada del CIIU) o `taxDefaultCode` (el back lo exige).
 * - Activarlos con `pricesIncludeTax === false`, o apagar `pricesIncludeTax` con
 *   impuestos activos, sube el precio cobrado: requiere confirmación.
 * @param key clave editada.
 * @param value nuevo valor.
 * @param values valores actuales.
 * @param profileActivity actividad efectiva del perfil fiscal (CIIU), si existe.
 * @returns `error` (no se guarda), `confirm` (guardar solo tras confirmar) o null.
 */
export const taxSettingGuard = (
  key: string,
  value: SettingsValue,
  values: SettingsValues,
  /** Actividad efectiva del perfil (p. ej. derivada del CIIU del perfil legal). */
  profileActivity?: string | null
): { error: string } | { confirm: string } | null => {
  if (key === 'taxEnabled' && value === true && values.taxEnabled !== true) {
    const hasActivity = isFilled(values.taxActivity) || isFilled(profileActivity ?? undefined)
    if (!hasActivity && !isFilled(values.taxDefaultCode)) {return { error: TAX_MISSING_CATEGORY_ERROR }}
    return values.pricesIncludeTax === false ? { confirm: TAX_PRICES_EXCLUDED_CONFIRM } : null
  }
  if (key === 'pricesIncludeTax' && value === false && values.taxEnabled === true) {
    return { confirm: TAX_PRICES_EXCLUDED_CONFIRM }
  }
  return null
}

/** CIIU principal del perfil legal (de `storeTaxProfile`). */
export interface MerchantActivity {
  /** Actividad derivada del CIIU (RESTAURANT_INC | RETAIL_IVA). */
  activity: string | null
  code: string | null
  name: string | null
}

export const MERCHANT_PROFILE_HREF = '/configuration/legal'

const ACTIVITY_LABELS: Record<string, string> = {
  [TAX_ACTIVITY.RESTAURANT]: 'Restaurante/bar — INC 8%',
  [TAX_ACTIVITY.RETAIL]: 'Comercio — IVA'
}

/**
 * CIIU del perfil legal a partir de `storeTaxProfile`; null si no hay CIIU.
 * Tolera que el back aún no exponga los campos (todos null).
 * @param profile perfil fiscal efectivo.
 * @returns actividad del perfil legal o null.
 */
export const merchantActivityOf = (profile?: {
  activity?: string | null
  activitySource?: string | null
  primaryActivityCode?: string | null
  primaryActivityName?: string | null
} | null): MerchantActivity | null => {
  const code = profile?.primaryActivityCode ?? null
  if (!code) {return null}
  return {
    // Fuente MERCHANT: la del back. Con taxActivity configurado (CONFIG) se deriva igual que el back:
    // división CIIU 56 (restaurantes/bares) → INC; cualquier otra → IVA.
    activity: profile?.activitySource === 'MERCHANT' && profile?.activity
      ? profile.activity
      : code.trim().startsWith('56') ? TAX_ACTIVITY.RESTAURANT : TAX_ACTIVITY.RETAIL,
    code,
    name: profile?.primaryActivityName ?? null
  }
}

/**
 * Sección "Impuestos" de la configuración general.
 * @param input catálogo, actividad elegida, régimen y CIIU del perfil legal.
 * @returns sección del SettingsPanel.
 */
export const buildTaxSection = ({
  categories = [],
  activity = null,
  regime = null,
  vatResponsible = null,
  merchant = null
}: {
  categories?: TaxCategory[]
  /** `taxActivity` configurado (null = usa la del perfil legal). */
  activity?: string | null
  regime?: string | null
  /** C1: responsable de IVA efectivo del perfil fiscal. */
  vatResponsible?: boolean | null
  merchant?: MerchantActivity | null
} = {}): SettingsSectionSchema => {
  // Actividad efectiva: la elegida aquí o la derivada del CIIU.
  const effective = activity ?? merchant?.activity ?? null
  const suggested = suggestedTaxCodeFor(effective, regime, vatResponsible)
  const suggestedLabel = categories.find(item => item.code === suggested)?.label ?? suggested
  const ciiu = merchant ? [merchant.code, merchant.name].filter(Boolean).join(' – ') : ''
  const merchantLabel = merchant?.activity ? ACTIVITY_LABELS[merchant.activity] ?? merchant.activity : ''
  // Ajuste explícito distinto al del CIIU: avisar que "Usar la del perfil legal" cambia el impuesto.
  const overridden = Boolean(merchant && activity && merchant.activity && activity !== merchant.activity)
  return {
    id: TAX_SECTION_ID,
    title: 'Impuestos',
    // Régimen del perfil legal: solo lectura (se edita en los datos del negocio).
    description: `Régimen: ${describeRegime(regime, vatResponsible)}.`,
    descriptionLink: { href: MERCHANT_PROFILE_HREF, label: 'Cambiar en el perfil legal' },
    icon: 'IconSales',
    fields: [
      {
        key: 'taxEnabled',
        label: 'Activar impuestos',
        description: `Al activar: ${TAX_ACTIVATION_WARNING}`,
        type: 'toggle'
      },
      {
        key: 'taxActivity',
        label: 'Actividad',
        type: 'select',
        // Con CIIU: opción '' (→ null) = usa la del perfil legal, seleccionable para volver a ella.
        // Sin CIIU: placeholder no seleccionable; hay que elegirla.
        ...(merchant ? {} : { placeholder: 'Elige una actividad…' }),
        ...(merchant
          ? {
            description: overridden
              ? `Según tu actividad económica (${ciiu}) correspondería ${merchantLabel}; está sobrescrita. Elegir "Usar la del perfil legal" cambia el impuesto a ${merchantLabel}.`
              : `Según tu actividad económica: ${ciiu}. Elige otra solo para sobrescribirla.`,
            descriptionLink: { href: MERCHANT_PROFILE_HREF, label: 'Ver perfil legal' }
          }
          : {}),
        options: [
          ...(merchant ? [{ label: merchantLabel ? `Usar la del perfil legal (${merchantLabel})` : 'Usar la del perfil legal', value: '' }] : []),
          { label: ACTIVITY_LABELS[TAX_ACTIVITY.RESTAURANT], value: TAX_ACTIVITY.RESTAURANT },
          { label: ACTIVITY_LABELS[TAX_ACTIVITY.RETAIL], value: TAX_ACTIVITY.RETAIL }
        ]
        // Editable con impuestos apagados: activarlos exige actividad o categoría.
      },
      {
        key: 'taxDefaultCode',
        label: 'Categoría por defecto',
        description: suggestedLabel
          ? `La heredan los productos sin categoría propia. Sugerida: ${suggestedLabel}.`
          : 'La heredan los productos sin categoría propia.',
        type: 'select',
        // Sin valor guardado: placeholder en vez de la primera categoría (no está guardada).
        placeholder: suggestedLabel ? `Usar la sugerida (${suggestedLabel})` : 'Elige primero una actividad',
        options: filterCategoriesByActivity(categories, effective).map(item => ({ label: item.label, value: item.code })),
        disabledWhen: values => isOff(values) || !(values.taxActivity || effective)
      },
      {
        key: 'pricesIncludeTax',
        label: 'Los precios incluyen impuesto',
        description: 'Recomendado. La Ley 1480 de 2011 (art. 26) exige exhibir el precio final con impuestos incluidos.',
        type: 'toggle'
      },
      {
        key: 'deliveryTaxable',
        label: 'Domicilio gravado',
        description: 'El valor del domicilio forma parte de la base del impuesto.',
        type: 'toggle',
        disabledWhen: isOff
      }
    ]
  }
}

/**
 * Cambios derivados de editar un ajuste fiscal: al cambiar la actividad, si la
 * categoría por defecto no aplica a la nueva actividad se usa la sugerida.
 * @param key clave editada.
 * @param value nuevo valor.
 * @param values valores actuales.
 * @param categories catálogo fiscal.
 * @param regime régimen del perfil legal (la sugerida depende de él).
 * @param vatResponsible responsable de IVA efectivo del perfil fiscal (C1).
 * @returns pares [clave, valor] a guardar, en orden; vacío si nada cambia.
 */
export const taxSettingChanges = (
  key: string,
  value: SettingsValue,
  values: SettingsValues,
  categories: TaxCategory[],
  regime?: string | null,
  vatResponsible?: boolean | null
): Array<[string, SettingsValue]> => {
  // Sin cambio real (p. ej. evento `change` re-emitido al hidratar): no se guarda nada.
  const normalized = key === 'taxActivity' && value === '' ? null : value
  if (normalized === (values[key] ?? null)) {return []}
  // '' en la actividad = "Usar la del perfil legal": se guarda null.
  if (key === 'taxActivity' && value === '') {return [[key, null]]}
  const changes: Array<[string, SettingsValue]> = [[key, value]]
  if (key !== 'taxActivity' || typeof value !== 'string') {return changes}
  const allowed = filterCategoriesByActivity(categories, value).map(item => item.code)
  const current = values.taxDefaultCode
  const suggested = suggestedTaxCodeFor(value, regime, vatResponsible)
  if ((typeof current !== 'string' || !allowed.includes(current)) && suggested) {
    changes.push(['taxDefaultCode', suggested])
  }
  return changes
}

/** Ajustes que cambian el impuesto cobrado: requieren confirmación con antes/después (R4.07). */
export const FISCAL_SETTING_KEYS: readonly string[] = ['taxEnabled', 'taxActivity', 'taxDefaultCode']

const describeFiscalValue = (
  key: string,
  value: SettingsValue | undefined,
  categories: Array<Pick<TaxCategory, 'code' | 'label'>>
): string => {
  if (key === 'taxEnabled') {return value === true ? 'Impuestos activados' : 'Impuestos desactivados'}
  if (typeof value !== 'string' || value === '') {return key === 'taxActivity' ? 'La del perfil legal' : 'Sin definir'}
  if (key === 'taxActivity') {return ACTIVITY_LABELS[value as keyof typeof ACTIVITY_LABELS] ?? value}
  return categories.find(category => category.code === value)?.label ?? value
}

/**
 * R4.07 (PRF-3/UX-2): resumen antes → después de un ajuste fiscal; null si la clave no es fiscal o no cambia.
 */
export const fiscalChangeSummary = (
  key: string,
  value: SettingsValue,
  values: SettingsValues,
  categories: Array<Pick<TaxCategory, 'code' | 'label'>> = []
): string | null => {
  if (!FISCAL_SETTING_KEYS.includes(key)) {return null}
  const before = describeFiscalValue(key, values[key], categories)
  const after = describeFiscalValue(key, value, categories)
  if (before === after) {return null}
  return `Antes: ${before}. Después: ${after}. Las ventas ya registradas no cambian.`
}

/**
 * H6 (R4.07): resumen antes → después de restablecer claves fiscales a su valor por defecto;
 * null si ninguna clave fiscal cambia (el reset se aplica sin confirmar).
 */
export const fiscalResetSummary = (
  keys: readonly string[],
  values: SettingsValues,
  defaults: SettingsValues,
  categories: Array<Pick<TaxCategory, 'code' | 'label'>> = []
): string | null => {
  const summaries = keys
    .map(key => fiscalChangeSummary(key, defaults[key] ?? null, values, categories))
    .filter((summary): summary is string => summary !== null)
  return summaries.length > 0 ? summaries.join(' ') : null
}

/**
 * R4.09 (PRF-1): "Restablecer todo" no toca los ajustes fiscales (apagaría los impuestos);
 * el botón de la propia sección de impuestos sí puede restablecerlos.
 */
export const keysForPreferencesReset = (keys: string[], taxSectionKeys: readonly string[]): string[] =>
  keys.every(key => taxSectionKeys.includes(key))
    ? keys
    : keys.filter(key => !FISCAL_SETTING_KEYS.includes(key))
