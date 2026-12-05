import type { TaxCategory } from 'npm-pkg-hook'

import { STORE_SETTINGS_DEFAULTS, STORE_SETTINGS_SECTIONS } from './schema'
import {
  buildTaxSection,
  fiscalChangeSummary,
  fiscalResetSummary,
  keysForPreferencesReset,
  merchantActivityOf,
  TAX_MISSING_CATEGORY_ERROR,
  TAX_PRICES_EXCLUDED_CONFIRM,
  TAX_SECTION_ID,
  taxActivationMessage,
  taxSettingChanges,
  taxSettingGuard,
  UNCLASSIFIED_PRODUCTS_HREF,
  unclassifiedProductsNotice
} from './taxSettings'

const cat = (code: string, family: string, label = code): TaxCategory =>
  ({ code, label, family, kind: 'PERCENT', rate: 0, deductible: true })
const CATALOG = [cat('IVA_19', 'IVA', 'IVA 19%'), cat('IVA_EXCLUIDO', 'IVA'), cat('INC_8', 'INC', 'INC 8%'), cat('NO_GRAVADO', 'NONE')]

describe('configuración fiscal de la tienda', () => {
  it('taxRate deprecado sale de la UI; los impuestos arrancan apagados', () => {
    const keys = STORE_SETTINGS_SECTIONS.flatMap(section => section.fields.map(field => field.key))
    expect(keys).not.toContain('taxRate')
    expect(keys).toEqual(expect.arrayContaining(['taxEnabled', 'taxActivity', 'taxDefaultCode', 'pricesIncludeTax', 'deliveryTaxable']))
    expect(STORE_SETTINGS_DEFAULTS).toMatchObject({ taxEnabled: false, pricesIncludeTax: true })
    expect(STORE_SETTINGS_DEFAULTS).not.toHaveProperty('taxRate')
  })

  it('filtra la categoría por actividad, sugiere default y muestra el régimen', () => {
    const section = buildTaxSection({ categories: CATALOG, activity: 'RESTAURANT_INC', regime: 'NO_RESPONSABLE_IVA' })
    expect(section.id).toBe(TAX_SECTION_ID)
    expect(section.description).toContain('no cobra IVA')
    const defaultField = section.fields.find(field => field.key === 'taxDefaultCode')
    expect(defaultField?.options?.map(option => option.value)).toEqual(['IVA_EXCLUIDO', 'INC_8', 'NO_GRAVADO'])
    expect(defaultField?.description).toContain('Sugerida: INC 8%')
    expect(section.fields.find(field => field.key === 'taxEnabled')?.description)
      .toContain('las ventas anteriores no cambian')
    // La actividad se elige antes de activar (activar la exige); la categoría depende de la actividad.
    expect(section.fields.find(field => field.key === 'taxActivity')?.disabledWhen?.({ taxEnabled: false }) ?? false).toBe(false)
    expect(defaultField?.disabledWhen?.({ taxEnabled: false, taxActivity: 'RESTAURANT_INC' })).toBe(true)
    expect(section.fields.find(field => field.key === 'deliveryTaxable')?.disabledWhen?.({ taxEnabled: false })).toBe(true)
  })

  it('selects sin valor guardado muestran placeholder, no la primera opción', () => {
    const empty = buildTaxSection({ categories: CATALOG })
    expect(empty.fields.find(field => field.key === 'taxActivity')?.placeholder).toBe('Elige una actividad…')
    expect(empty.fields.find(field => field.key === 'taxDefaultCode')?.placeholder).toBe('Elige primero una actividad')
    const restaurant = buildTaxSection({ categories: CATALOG, activity: 'RESTAURANT_INC' })
    expect(restaurant.fields.find(field => field.key === 'taxDefaultCode')?.placeholder).toBe('Usar la sugerida (INC 8%)')
  })

  it('al cambiar la actividad ajusta la categoría por defecto si ya no aplica', () => {
    expect(taxSettingChanges('taxActivity', 'RETAIL_IVA', { taxDefaultCode: 'INC_8' }, CATALOG))
      .toEqual([['taxActivity', 'RETAIL_IVA'], ['taxDefaultCode', 'IVA_19']])
    expect(taxSettingChanges('taxActivity', 'RETAIL_IVA', { taxDefaultCode: 'NO_GRAVADO' }, CATALOG))
      .toEqual([['taxActivity', 'RETAIL_IVA']])
    expect(taxSettingChanges('deliveryTaxable', false, {}, CATALOG)).toEqual([['deliveryTaxable', false]])
  })

  it('NO_RESPONSABLE_IVA: comercio sugiere NO_GRAVADO; restaurante conserva INC_8', () => {
    expect(taxSettingChanges('taxActivity', 'RETAIL_IVA', { taxActivity: 'RESTAURANT_INC', taxDefaultCode: 'INC_8' }, CATALOG, 'NO_RESPONSABLE_IVA'))
      .toEqual([['taxActivity', 'RETAIL_IVA'], ['taxDefaultCode', 'NO_GRAVADO']])
    expect(taxSettingChanges('taxActivity', 'RESTAURANT_INC', { taxActivity: 'RETAIL_IVA', taxDefaultCode: 'IVA_19' }, CATALOG, 'NO_RESPONSABLE_IVA'))
      .toEqual([['taxActivity', 'RESTAURANT_INC'], ['taxDefaultCode', 'INC_8']])
    expect(taxSettingChanges('taxActivity', 'RETAIL_IVA', { taxDefaultCode: 'INC_8' }, CATALOG, 'RESPONSABLE_IVA'))
      .toEqual([['taxActivity', 'RETAIL_IVA'], ['taxDefaultCode', 'IVA_19']])
    const retail = buildTaxSection({ categories: CATALOG, activity: 'RETAIL_IVA', regime: 'NO_RESPONSABLE_IVA' })
    expect(retail.fields.find(field => field.key === 'taxDefaultCode')?.description).toContain('Sugerida: NO_GRAVADO.')
    const restaurant = buildTaxSection({ categories: CATALOG, activity: 'RESTAURANT_INC', regime: 'NO_RESPONSABLE_IVA' })
    expect(restaurant.fields.find(field => field.key === 'taxDefaultCode')?.description).toContain('Sugerida: INC 8%.')
  })

  it('no guarda nada si el valor no cambia (change re-emitido al recargar)', () => {
    expect(taxSettingChanges('taxActivity', 'RESTAURANT_INC', { taxActivity: 'RESTAURANT_INC', taxDefaultCode: 'INC_8' }, CATALOG)).toEqual([])
    expect(taxSettingChanges('taxActivity', '', {}, CATALOG)).toEqual([])
    expect(taxSettingChanges('taxEnabled', true, { taxEnabled: true }, CATALOG)).toEqual([])
  })

  it('activar impuestos exige actividad o categoría por defecto', () => {
    expect(taxSettingGuard('taxEnabled', true, { taxEnabled: false, taxActivity: null, taxDefaultCode: null }))
      .toEqual({ error: TAX_MISSING_CATEGORY_ERROR })
    expect(taxSettingGuard('taxEnabled', true, { taxEnabled: false, taxActivity: '', taxDefaultCode: '' }))
      .toEqual({ error: TAX_MISSING_CATEGORY_ERROR })
    expect(taxSettingGuard('taxEnabled', true, { taxEnabled: false, taxActivity: 'RESTAURANT_INC', pricesIncludeTax: true })).toBeNull()
    expect(taxSettingGuard('taxEnabled', true, { taxEnabled: false, taxDefaultCode: 'IVA_19', pricesIncludeTax: true })).toBeNull()
    expect(taxSettingGuard('taxEnabled', false, { taxEnabled: true })).toBeNull()
  })

  it('pide confirmar cuando el impuesto se sumará al precio', () => {
    // Activar con pricesIncludeTax=false (heredado del taxRate legacy).
    expect(taxSettingGuard('taxEnabled', true, { taxEnabled: false, taxActivity: 'RETAIL_IVA', pricesIncludeTax: false }))
      .toEqual({ confirm: TAX_PRICES_EXCLUDED_CONFIRM })
    // Apagar pricesIncludeTax con impuestos ya activos.
    expect(taxSettingGuard('pricesIncludeTax', false, { taxEnabled: true, taxActivity: 'RETAIL_IVA', pricesIncludeTax: true }))
      .toEqual({ confirm: TAX_PRICES_EXCLUDED_CONFIRM })
    expect(taxSettingGuard('pricesIncludeTax', false, { taxEnabled: false })).toBeNull()
    expect(taxSettingGuard('pricesIncludeTax', true, { taxEnabled: true })).toBeNull()
    // Re-activar (ya activo) no vuelve a preguntar.
    expect(taxSettingGuard('taxEnabled', true, { taxEnabled: true, pricesIncludeTax: false })).toBeNull()
    expect(TAX_PRICES_EXCLUDED_CONFIRM).toBe('Los precios se cobrarán con el impuesto sumado (el cliente pagará más). ¿Continuar?')
  })

  it('H10: la actividad se deriva del CIIU del perfil legal y se puede sobrescribir', () => {
    const profile = { activity: 'RESTAURANT_INC', activitySource: 'MERCHANT', primaryActivityCode: '5611', primaryActivityName: 'Expendio a la mesa de comidas preparadas' }
    const merchant = merchantActivityOf(profile)
    expect(merchant).toEqual({ activity: 'RESTAURANT_INC', code: '5611', name: 'Expendio a la mesa de comidas preparadas' })
    // Back sin los campos nuevos: null, sin romper.
    expect(merchantActivityOf({ activity: 'RETAIL_IVA' })).toBeNull()
    expect(merchantActivityOf(null)).toBeNull()
    // CONFIG: la del CIIU se deriva igual que el back (div. 56 → INC; otra → IVA).
    expect(merchantActivityOf({ ...profile, activity: 'RETAIL_IVA', activitySource: 'CONFIG' })?.activity).toBe('RESTAURANT_INC')

    const section = buildTaxSection({ categories: CATALOG, activity: null, regime: 'RESPONSABLE_IVA', merchant })
    expect(section.descriptionLink).toEqual({ href: '/configuration/legal', label: 'Cambiar en el perfil legal' })
    const activityField = section.fields.find(field => field.key === 'taxActivity')
    expect(activityField?.description).toBe('Según tu actividad económica: 5611 – Expendio a la mesa de comidas preparadas. Elige otra solo para sobrescribirla.')
    expect(activityField?.descriptionLink?.href).toBe('/configuration/legal')
    expect(activityField?.placeholder).toBeUndefined()
    expect(activityField?.options?.[0]).toEqual({ label: 'Usar la del perfil legal (Restaurante/bar — INC 8%)', value: '' })
    // La categoría por defecto usa la actividad derivada.
    const defaultField = section.fields.find(field => field.key === 'taxDefaultCode')
    expect(defaultField?.options?.map(option => option.value)).toEqual(['IVA_EXCLUIDO', 'INC_8', 'NO_GRAVADO'])
    expect(defaultField?.placeholder).toBe('Usar la sugerida (INC 8%)')
    expect(defaultField?.disabledWhen?.({ taxEnabled: true, taxActivity: null })).toBe(false)
    // "Usar la del perfil legal" guarda null.
    expect(taxSettingChanges('taxActivity', '', { taxActivity: 'RETAIL_IVA' }, CATALOG)).toEqual([['taxActivity', null]])
    // Activar no exige elegir actividad si el perfil ya trae una efectiva.
    expect(taxSettingGuard('taxEnabled', true, { taxEnabled: false, taxActivity: null, taxDefaultCode: null }, 'RESTAURANT_INC')).toBeNull()
    expect(taxSettingGuard('taxEnabled', true, { taxEnabled: false, taxActivity: null, taxDefaultCode: null }, null))
      .toEqual({ error: TAX_MISSING_CATEGORY_ERROR })
  })

  it('H10: CIIU 1082 con RESTAURANT_INC configurado avisa que el perfil legal pasaría a IVA', () => {
    const merchant = merchantActivityOf({ activity: 'RESTAURANT_INC', activitySource: 'CONFIG', primaryActivityCode: '1082', primaryActivityName: 'Elaboración de cacao' })
    expect(merchant?.activity).toBe('RETAIL_IVA')
    const field = buildTaxSection({ categories: CATALOG, activity: 'RESTAURANT_INC', merchant }).fields.find(item => item.key === 'taxActivity')
    expect(field?.options?.[0]).toEqual({ label: 'Usar la del perfil legal (Comercio — IVA)', value: '' })
    expect(field?.description).toBe('Según tu actividad económica (1082 – Elaboración de cacao) correspondería Comercio — IVA; está sobrescrita. Elegir "Usar la del perfil legal" cambia el impuesto a Comercio — IVA.')
  })
})

describe('R4.01: productos sin categoría fiscal', () => {
  const categories = [{ code: 'INC_8', label: 'INC 8%' }]
  it('arma el aviso con el conteo y la categoría heredada', () => {
    expect(unclassifiedProductsNotice(3, 'INC_8', categories)).toBe('3 productos usan la categoría por defecto (INC 8%). Revísalos.')
    expect(unclassifiedProductsNotice(1, 'IVA_19', categories)).toBe('1 producto usa la categoría por defecto (IVA_19). Revísalos.')
    expect(unclassifiedProductsNotice(2, null)).toBe('2 productos usan la categoría por defecto (sin impuesto). Revísalos.')
  })
  it('sin productos no hay aviso y la activación usa el texto de siempre', () => {
    expect(unclassifiedProductsNotice(0, 'INC_8')).toBeNull()
    expect(unclassifiedProductsNotice(undefined, 'INC_8')).toBeNull()
    expect(taxActivationMessage(null)).toBe('Las ventas nuevas discriminarán impuestos; las ventas anteriores no cambian.')
  })
  it('al activar con N > 0 el mensaje incluye el conteo; el enlace filtra la lista', () => {
    expect(taxActivationMessage(unclassifiedProductsNotice(3, 'INC_8', categories))).toContain('3 productos usan la categoría por defecto (INC 8%)')
    expect(UNCLASSIFIED_PRODUCTS_HREF).toContain('taxUnclassified=1')
  })
})


describe('R4.07 fiscalChangeSummary (antes/después)', () => {
  const categories = [{ code: 'IVA_19', label: 'IVA 19%' }, { code: 'INC_8', label: 'Impuesto al consumo 8%' }] as Array<Pick<TaxCategory, 'code' | 'label'>>
  it('resume antes y después de taxEnabled, taxActivity y taxDefaultCode', () => {
    expect(fiscalChangeSummary('taxEnabled', true, { taxEnabled: false }, categories)).toBe('Antes: Impuestos desactivados. Después: Impuestos activados. Las ventas ya registradas no cambian.')
    expect(fiscalChangeSummary('taxDefaultCode', 'INC_8', { taxDefaultCode: 'IVA_19' }, categories)).toContain('Antes: IVA 19%. Después: Impuesto al consumo 8%.')
    expect(fiscalChangeSummary('taxActivity', '', { taxActivity: 'RETAIL_IVA' }, categories)).toContain('Después: La del perfil legal.')
  })
  it('null si la clave no es fiscal o el valor no cambia', () => {
    expect(fiscalChangeSummary('receiptCopies', 2, { receiptCopies: 1 }, categories)).toBeNull()
    expect(fiscalChangeSummary('taxDefaultCode', 'IVA_19', { taxDefaultCode: 'IVA_19' }, categories)).toBeNull()
  })
})

describe('R4.09 keysForPreferencesReset', () => {
  const taxKeys = ['taxEnabled', 'taxActivity', 'taxDefaultCode', 'pricesIncludeTax', 'deliveryTaxable']
  it('"Restablecer todo" excluye taxEnabled/taxActivity/taxDefaultCode', () => {
    expect(keysForPreferencesReset(['currency', 'taxEnabled', 'taxActivity', 'taxDefaultCode', 'pricesIncludeTax'], taxKeys))
      .toEqual(['currency', 'pricesIncludeTax'])
  })
  it('el restablecer de la sección de impuestos sí los incluye', () => {
    expect(keysForPreferencesReset(['taxEnabled', 'taxDefaultCode'], taxKeys)).toEqual(['taxEnabled', 'taxDefaultCode'])
  })
})

describe('H6 fiscalResetSummary (restablecer = cambio fiscal a los valores por defecto)', () => {
  const categories = [{ code: 'IVA_19', label: 'IVA 19%' }]
  it('resume antes → después de cada clave fiscal que cambia al restablecer', () => {
    expect(fiscalResetSummary(['taxEnabled', 'taxDefaultCode', 'receiptCopies'], { taxEnabled: true, taxDefaultCode: 'IVA_19' }, STORE_SETTINGS_DEFAULTS, categories))
      .toBe('Antes: Impuestos activados. Después: Impuestos desactivados. Las ventas ya registradas no cambian. Antes: IVA 19%. Después: Sin definir. Las ventas ya registradas no cambian.')
  })
  it('null si el reset no toca claves fiscales o ya están en su valor por defecto', () => {
    expect(fiscalResetSummary(['receiptCopies'], { taxEnabled: true }, STORE_SETTINGS_DEFAULTS)).toBeNull()
    expect(fiscalResetSummary(['taxEnabled', 'taxActivity'], { taxEnabled: false, taxActivity: null }, STORE_SETTINGS_DEFAULTS)).toBeNull()
  })
})
