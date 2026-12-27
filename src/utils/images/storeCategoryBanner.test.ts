import fs from 'fs'
import path from 'path'

import {
 GENERIC_STORE_BANNER, resolveStoreBanner, storeCategoryBanner 
} from './storeCategoryBanner'

const url = (file: string) => `/images/store-banners/${file}.webp`

describe('storeCategoryBanner', () => {
  // Names as seeded by the backend catalog (insert-category_store.migration.ts).
  it.each([
    ['Restaurante de Mariscos', 'marisqueria'],
    ['Restaurante de Carnes', 'parrilla'],
    ['Restaurante de Vegetariano/Vegano', 'restaurante-vegetariano'],
    ['Cafetería', 'cafeteria'],
    ['Pastelería', 'pasteleria'],
    ['Bar de Tapas', 'bar-tapas'],
    ['Sushi', 'sushi'],
    ['Comida Fusion', 'restaurante-fusion'],
    ['Restaurante Chino', 'comida-china'],
    ['Restaurante Mexicano', 'restaurante-mexicano'],
    ['Restaurante Italiano', 'restaurante-italiano'],
    ['Restaurante Japonés', 'restaurante-japones'],
    ['Restaurante Coreano', 'restaurante-coreano'],
    ['Comida Rápida', 'comida-rapida'],
    ['Pizzería', 'pizzeria'],
    ['Restaurante Español', 'restaurante-espanol'],
    ['Agencia de viajes', 'agencia-viajes'],
    ['Almacén de ropa', 'almacen-ropa'],
    ['Automotriz / Taller', 'taller-automotriz'],
    ['Bar', 'bar'],
    ['Barbería', 'barberia'],
    ['Carnicería', 'carniceria'],
    ['Centro de estética', 'estetica'],
    ['Centro de tecnología', 'tecnologia'],
    ['Cine', 'cine'],
    ['Café Internet', 'internet-cafe'],
    ['Consultorio veterinario', 'veterinaria'],
    ['Droguería / Farmacia', 'farmacia'],
    ['Entrega / Domicilios', 'domicilios'],
    ['Estación de lavado', 'lavadero'],
    ['Ferretería', 'ferreteria'],
    ['Floristería', 'floristeria'],
    ['Frutería / Tienda saludable', 'fruteria'],
    ['Gimnasio', 'gimnasio'],
    ['Heladería', 'heladeria'],
    ['Joyería', 'joyeria'],
    ['Librería / Papelería', 'libreria'],
    ['Licorera / Minimarket', 'licorera'],
    ['Mercado / Supermercado', 'supermercado'],
    ['Mueblería', 'muebleria'],
    ['Nightclub / Discoteca', 'nightclub'],
    ['Panadería', 'panaderia'],
    ['Peluquería', 'peluqueria'],
    ['Ropa de segunda / Reventa', 'ropa-segunda'],
    ['Salón de tatuajes', 'tatuajes'],
    ['Servicio técnico / Soporte', 'soporte-tecnico'],
    ['Spa', 'spa'],
    ['Tienda de electrónica', 'electronica'],
    ['Tienda de mascotas', 'mascotas'],
    ['Tienda de zapatos', 'tienda-zapatos'],
    ['Tienda general / Abarrotes', 'abarrotes'],
    ['Tienda por departamentos', 'por-departamentos'],
    ['Tienda tecnológica', 'tienda-tecnologica'],
    ['Tienda vintage / Empeños', 'vintage'],
    ['Tienda de juguetes', 'jugueteria'],
    ['Zapatería', 'zapateria'],
    ['Lavandería', 'lavanderia']
  ])('%s → %s', (name, file) => {
    expect(storeCategoryBanner(name)).toBe(url(file))
  })

  it.each([
    ['Taquería', 'taqueria'],
    ['Hamburguesería', 'hamburgueseria'],
    ['Charcutería', 'charcuteria'],
    ['Plaza de mercado', 'mercado'],
    ['Ropa', 'almacen-ropa'],
    ['Peluquería canina', 'mascotas'],
    ['Spa para mascotas', 'mascotas'],
    ['Ropa para mascotas', 'mascotas'],
    ['Estética automotriz', 'taller-automotriz'],
    ['Taller mecánico', 'taller-automotriz']
  ])('keeps the specific artwork of %s', (name, file) => {
    expect(storeCategoryBanner(name)).toBe(url(file))
  })

  it.each(['Notaría', 'Taller de costura', 'Barrio', '', null, undefined])(
    'uses the generic banner for %s',
    (name) => { expect(storeCategoryBanner(name)).toBe(GENERIC_STORE_BANNER) }
  )

  it('ships exactly the files the rules point to', () => {
    const source = fs.readFileSync(path.join(__dirname, 'storeCategoryBanner.ts'), 'utf8')
    const files = [...source.matchAll(/\/, '([a-z-]+)'\]/g)].map(match => `${match[1]}.webp`)
    const shipped = fs.readdirSync(path.join(process.cwd(), 'public/images/store-banners'))
      .filter(file => file.endsWith('.webp'))
    expect([...files, 'variado.webp'].sort()).toEqual(shipped.sort())
  })
})

describe('resolveStoreBanner', () => {
  const placeholder = '/images/DEFAULTBANNER.png'
  const base = { categoryName: 'Pizzería', current: placeholder, isStoreReady: true, placeholder }

  it('shows the category banner when the store has none', () => {
    expect(resolveStoreBanner(base)).toBe(url('pizzeria'))
  })
  it('gives priority to the uploaded banner', () => {
    expect(resolveStoreBanner({ ...base, uploadedUrl: '/api/images/a.png' })).toBe('/api/images/a.png')
  })
  it('gives priority to the local preview', () => {
    expect(resolveStoreBanner({ ...base, current: 'blob:x', uploadedUrl: '/api/images/a.png' })).toBe('blob:x')
  })
  it('shows nothing until the store is known', () => {
    expect(resolveStoreBanner({ ...base, isStoreReady: false })).toBeNull()
  })
})
