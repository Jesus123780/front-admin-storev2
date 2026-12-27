/** En qué se mide cada unidad del producto. Solo describe: cantidades, precio y existencias no cambian. */
export interface MeasureUnitOption {
  [key: string]: unknown
  value: string
  label: string
  /** «1 en inventario = 1 kilogramo». */
  one: string
}

/** Valor de la lista para «sin indicar»; nunca se envía al servidor. */
export const NO_MEASURE_UNIT = 'NONE'
export const NO_MEASURE_UNIT_LABEL = 'Sin indicar'

/** Mismos códigos que el servidor (products/domain/measure-unit). */
export const MEASURE_UNIT_OPTIONS: readonly MeasureUnitOption[] = [
  { value: 'UNIT', label: 'Unidad (und)', one: '1 unidad' },
  { value: 'GRAM', label: 'Gramo (g)', one: '1 gramo' },
  { value: 'KILOGRAM', label: 'Kilogramo (kg)', one: '1 kilogramo' },
  { value: 'POUND', label: 'Libra (lb) · 500 g', one: '1 libra' },
  { value: 'OUNCE', label: 'Onza (oz)', one: '1 onza' },
  { value: 'ARROBA', label: 'Arroba (@)', one: '1 arroba' },
  { value: 'TON', label: 'Tonelada (t)', one: '1 tonelada' },
  { value: 'MILLILITER', label: 'Mililitro (ml)', one: '1 mililitro' },
  { value: 'LITER', label: 'Litro (L)', one: '1 litro' },
  { value: 'GALLON', label: 'Galón (gal)', one: '1 galón' },
  { value: 'CENTIMETER', label: 'Centímetro (cm)', one: '1 centímetro' },
  { value: 'METER', label: 'Metro (m)', one: '1 metro' },
  { value: 'PAIR', label: 'Par', one: '1 par' },
  { value: 'DOZEN', label: 'Docena', one: '1 docena' },
  { value: 'PACK', label: 'Paquete', one: '1 paquete' },
  { value: 'BOX', label: 'Caja', one: '1 caja' }
]

export const measureUnitOption = (value: unknown): MeasureUnitOption | null =>
  MEASURE_UNIT_OPTIONS.find(option => option.value === value) ?? null

/** El campo es opcional: sin elegir (o con un valor desconocido) es null. */
export const toMeasureUnit = (value: unknown): string | null => measureUnitOption(value)?.value ?? null

/** Categoría del comercio → unidades que más usa, en orden. La primera regla que coincide gana. */
const USUAL_UNITS: ReadonlyArray<readonly [pattern: RegExp, units: readonly string[]]> = [
  [/\b(carniceria|pescaderia|charcuteria)\b/, ['POUND', 'KILOGRAM', 'GRAM', 'UNIT']],
  [/\b(fruteria|verduleria|mercado|supermercado|abarrotes|granos)\b/, ['UNIT', 'POUND', 'KILOGRAM', 'GRAM', 'ARROBA', 'DOZEN', 'PACK']],
  [/\b(licorera|minimarket|bar|bebidas)\b/, ['UNIT', 'BOX', 'PACK', 'MILLILITER', 'LITER']],
  [/\b(ferreteria)\b/, ['UNIT', 'METER', 'CENTIMETER', 'KILOGRAM', 'GALLON', 'BOX']],
  [/\b(joyeria)\b/, ['UNIT', 'GRAM', 'PAIR']],
  [/\b(zapateria|zapatos)\b/, ['PAIR', 'UNIT']],
  [/\b(mascotas|veterinario)\b/, ['UNIT', 'KILOGRAM', 'POUND', 'GRAM']],
  [/\b(panaderia|pasteleria)\b/, ['UNIT', 'DOZEN', 'POUND', 'PACK']]
]

/** Todas las unidades, con las habituales del tipo de comercio primero. Ninguna se oculta. */
export const measureUnitsFor = (storeCategory?: string | null): MeasureUnitOption[] => {
  const name = (storeCategory ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const usual = USUAL_UNITS.find(([pattern]) => pattern.test(name))?.[1] ?? []
  const rank = (option: MeasureUnitOption): number => {
    const index = usual.indexOf(option.value)
    return index === -1 ? usual.length : index
  }
  return [...MEASURE_UNIT_OPTIONS].sort((left, right) => rank(left) - rank(right))
}
