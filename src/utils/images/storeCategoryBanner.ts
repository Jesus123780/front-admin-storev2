const BANNER_DIR = '/images/store-banners'

/** Banner for a store whose category has no artwork of its own. */
export const GENERIC_STORE_BANNER = `${BANNER_DIR}/variado.webp`

/**
 * Category name → banner file. The category id is a UUID generated on each
 * installation, so the name is the only stable key. Names are compared without
 * accents or case, on whole words («Bar» never matches «Barbería»).
 * The first match wins: specific rules go before broad ones.
 */
const BANNER_RULES: ReadonlyArray<readonly [pattern: RegExp, file: string]> = [
  [/\b(sushi|japones|japonesa)\b/, 'sushi'],
  [/\b(chino|china)\b/, 'comida-china'],
  [/\b(mexicano|mexicana|taqueria|tacos)\b/, 'taqueria'],
  [/\b(pizzeria|pizzas?)\b/, 'pizzeria'],
  [/\b(italiano|italiana|pastas)\b/, 'pastas'],
  [/\b(pescaderia|pescados?)\b/, 'pescaderia'],
  [/\b(mariscos|marisqueria)\b/, 'marisqueria'],
  [/\b(carniceria)\b/, 'carniceria'],
  [/\b(carnes|parrilla|asadero|asados)\b/, 'parrilla'],
  [/\b(vegetariano|vegetariana|vegano|vegana|ensaladas)\b/, 'ensaladas'],
  [/\b(pollo)\b/, 'pollo-frito'],
  [/\b(perros calientes|hot dogs?)\b/, 'perros-calientes'],
  [/\b(comida rapida|hamburgueseria|hamburguesas)\b/, 'hamburgueseria'],
  [/\b(sandwicheria|sandwich|sandwiches)\b/, 'sandwicheria'],
  [/\b(empanadas)\b/, 'empanadas'],
  [/\b(areperia|arepas)\b/, 'areperia'],
  [/\b(colombiano|colombiana)\b/, 'cocina-colombiana'],
  [/\b(charcuteria|tapas|espanol|espanola)\b/, 'charcuteria'],
  [/\b(desayunos)\b/, 'desayunos'],
  [/\b(chocolateria|chocolates)\b/, 'chocolateria'],
  [/\b(dulceria|dulces|confiteria)\b/, 'dulceria'],
  [/\b(pasteleria|reposteria)\b/, 'pasteleria'],
  [/\b(panaderia)\b/, 'panaderia'],
  [/\b(heladeria|helados)\b/, 'heladeria'],
  [/\b(jugueria|jugos)\b/, 'jugueria'],
  [/\b(fruteria|frutas)\b/, 'fruteria'],
  [/\b(verduleria|verduras)\b/, 'verduleria'],
  [/\b(granos|frutos secos)\b/, 'granos-y-frutos-secos'],
  [/\b(cafeteria)\b/, 'cafeteria'],
  [/\b(licorera|licoreria|bar|nightclub|discoteca|bebidas)\b/, 'bebidas'],
  [/\b(mercado|supermercado|minimarket|abarrotes)\b/, 'mercado']
]

const normalize = (value: string): string =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/**
 * Default banner of a store according to its category.
 * @param categoryName - `cateStore.cName` of the store.
 * @returns Public URL of the banner; the generic one when nothing matches.
 */
export const storeCategoryBanner = (categoryName?: string | null): string => {
  const name = normalize(categoryName ?? '')
  const rule = BANNER_RULES.find(([pattern]) => pattern.test(name))
  return rule ? `${BANNER_DIR}/${rule[1]}.webp` : GENERIC_STORE_BANNER
}

interface StoreBannerSource {
  /** Image held by useImageStore: placeholder, local preview or server file. */
  current: string
  /** Placeholder of useImageStore, i.e. "nothing chosen yet". */
  placeholder: string
  /** URL of the banner uploaded by the store, if any. */
  uploadedUrl?: string
  /** False until the store arrives: avoids flashing a banner of another category. */
  isStoreReady: boolean
  categoryName?: string | null
}

/**
 * Picks the banner to show: local preview or uploaded image first, then the
 * category artwork. Returns null while the store is unknown.
 */
export const resolveStoreBanner = ({
  current,
  placeholder,
  uploadedUrl,
  isStoreReady,
  categoryName
}: StoreBannerSource): string | null => {
  if (current !== placeholder) {return current}
  if (!isStoreReady) {return null}
  return uploadedUrl ?? storeCategoryBanner(categoryName)
}
