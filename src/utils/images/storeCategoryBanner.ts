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
  // Restaurantes y comida
  [/\b(sushi)\b/, 'sushi'],
  [/\b(japones|japonesa)\b/, 'restaurante-japones'],
  [/\b(coreano|coreana)\b/, 'restaurante-coreano'],
  [/\b(chino|china)\b/, 'comida-china'],
  [/\b(taqueria|tacos)\b/, 'taqueria'],
  [/\b(mexicano|mexicana)\b/, 'restaurante-mexicano'],
  [/\b(pizzeria|pizzas?)\b/, 'pizzeria'],
  [/\b(pastas)\b/, 'pastas'],
  [/\b(italiano|italiana)\b/, 'restaurante-italiano'],
  [/\b(pescaderia|pescados?)\b/, 'pescaderia'],
  [/\b(mariscos|marisqueria)\b/, 'marisqueria'],
  [/\b(carniceria)\b/, 'carniceria'],
  [/\b(carnes|parrilla|asadero|asados)\b/, 'parrilla'],
  [/\b(ensaladas)\b/, 'ensaladas'],
  [/\b(vegetariano|vegetariana|vegano|vegana)\b/, 'restaurante-vegetariano'],
  [/\b(fusion)\b/, 'restaurante-fusion'],
  [/\b(pollo)\b/, 'pollo-frito'],
  [/\b(perros calientes|hot dogs?)\b/, 'perros-calientes'],
  [/\b(hamburgueseria|hamburguesas)\b/, 'hamburgueseria'],
  [/\b(comida rapida|comidas rapidas)\b/, 'comida-rapida'],
  [/\b(sandwicheria|sandwich|sandwiches)\b/, 'sandwicheria'],
  [/\b(empanadas)\b/, 'empanadas'],
  [/\b(areperia|arepas)\b/, 'areperia'],
  [/\b(colombiano|colombiana)\b/, 'cocina-colombiana'],
  [/\b(charcuteria)\b/, 'charcuteria'],
  [/\b(tapas)\b/, 'bar-tapas'],
  [/\b(espanol|espanola)\b/, 'restaurante-espanol'],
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
  // Bebidas y vida nocturna
  [/\b(licorera|licoreria)\b/, 'licorera'],
  [/\b(nightclub|discoteca)\b/, 'nightclub'],
  [/\b(bar)\b/, 'bar'],
  [/\b(bebidas)\b/, 'bebidas'],
  // Antes que belleza y moda: «Peluquería canina», «Ropa para mascotas», «Estética automotriz»
  [/\b(veterinario|veterinaria)\b/, 'veterinaria'],
  [/\b(mascotas?|canin[oa]s?|felin[oa]s?)\b/, 'mascotas'],
  [/\b(automotriz|taller mecanico|taller de motos|taller de carros)\b/, 'taller-automotriz'],
  // Moda y accesorios
  [/\b(ropa de segunda|ropa usada|reventa)\b/, 'ropa-segunda'],
  [/\b(vintage|empenos)\b/, 'vintage'],
  [/\b(zapateria)\b/, 'zapateria'],
  [/\b(zapatos|calzado)\b/, 'tienda-zapatos'],
  [/\b(joyeria|joyas)\b/, 'joyeria'],
  [/\b(ropa|boutique)\b/, 'almacen-ropa'],
  // Belleza, salud y bienestar
  [/\b(barberia)\b/, 'barberia'],
  [/\b(peluqueria)\b/, 'peluqueria'],
  [/\b(estetica)\b/, 'estetica'],
  [/\b(spa)\b/, 'spa'],
  [/\b(tatuajes?)\b/, 'tatuajes'],
  [/\b(gimnasio)\b/, 'gimnasio'],
  [/\b(drogueria|farmacia)\b/, 'farmacia'],
  // Tecnología
  [/\b(cafe internet)\b/, 'internet-cafe'],
  [/\b(servicio tecnico|soporte)\b/, 'soporte-tecnico'],
  [/\b(electronica)\b/, 'electronica'],
  [/\b(tienda tecnologica)\b/, 'tienda-tecnologica'],
  [/\b(tecnologia)\b/, 'tecnologia'],
  // Hogar, servicios y comercio general
  [/\b(ferreteria)\b/, 'ferreteria'],
  [/\b(floristeria|flores)\b/, 'floristeria'],
  [/\b(muebleria|muebles)\b/, 'muebleria'],
  [/\b(jugueteria|juguetes)\b/, 'jugueteria'],
  [/\b(libreria|papeleria)\b/, 'libreria'],
  [/\b(lavanderia)\b/, 'lavanderia'],
  [/\b(estacion de lavado|lavadero|autolavado)\b/, 'lavadero'],
  [/\b(domicilios)\b/, 'domicilios'],
  [/\b(viajes)\b/, 'agencia-viajes'],
  [/\b(cine)\b/, 'cine'],
  [/\b(por departamentos)\b/, 'por-departamentos'],
  [/\b(supermercado|minimarket)\b/, 'supermercado'],
  [/\b(abarrotes|tienda general)\b/, 'abarrotes'],
  [/\b(mercado)\b/, 'mercado']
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
