import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

import { expect, test } from '@playwright/test'

import { gql, login } from './support/api'
import { readSeed } from './support/seed'
import { saveSignedInState } from './support/ui'

/**
 * Galería de imágenes del producto (hasta 8) de punta a punta:
 * varias imágenes a la vez → optimizadas en el navegador (≤1600px, WebP, sin
 * metadatos) → addCatalogImages → archivos + filas en catalog_images → portada
 * reflejada en ProImage. Luego ordenar, cambiar portada, límite y quitar.
 */
const seed = readSeed()
const IMAGE_DIR = process.env.E2E_DB_DIR ?? path.join(os.tmpdir(), 'venty-e2e-flows-db')

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) {c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1}
  return c >>> 0
})
const crc32 = (buffer: Buffer): number => {
  let crc = 0xffffffff
  for (const byte of buffer) {crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)}
  return (crc ^ 0xffffffff) >>> 0
}
const chunk = (type: string, data: Buffer): Buffer => {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}
/** Noisy RGB PNG (compresses badly, like a photo) of width × height. */
const noisyPng = (width: number, height: number, seedValue: number): Buffer => {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  // Gradient + 32-bit LCG noise (Math.imul keeps integer precision): photo-like, poorly compressible.
  let state = seedValue >>> 0
  const rows: Buffer[] = []
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3)
    for (let x = 0; x < width; x++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      const noise = (state >>> 24) & 0x3f
      row[1 + x * 3] = ((x * 255) / width + noise) & 0xff
      row[2 + x * 3] = ((y * 255) / height + noise) & 0xff
      row[3 + x * 3] = (128 + noise) & 0xff
    }
    rows.push(row)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(rows), { level: 1 })),
    chunk('IEND', Buffer.alloc(0))
  ])
}

interface GalleryRow { imageId: string, fileName: string, position: number, isCover: boolean }

test.describe.serial('Galería de imágenes del producto', () => {
  const authFile = path.join(os.tmpdir(), `venty-e2e-auth-${seed.run}-${path.basename(__filename)}.json`)
  test.use({ storageState: authFile })

  const productName = `Pizza galería ${seed.run}`
  let token: string
  let pId: string

  const gallery = async (): Promise<GalleryRow[]> => {
    const { catalogImages } = await gql<{ catalogImages: GalleryRow[] }>(
      'query($id: ID!){ catalogImages(entityType: PRODUCT, entityId: $id){ imageId fileName position isCover } }',
      { id: pId }, token, seed.ownerA.store)
    return catalogImages
  }

  const productImage = async (): Promise<string | null> => {
    const { productFoodsOne } = await gql<{ productFoodsOne: { ProImage: string | null } | null }>(
      'query($pId: ID){ productFoodsOne(pId: $pId){ ProImage } }', { pId }, token, seed.ownerA.store)
    return productFoodsOne?.ProImage ?? null
  }

  test.beforeAll(async ({ browser }, testInfo) => {
    token = await login(seed.ownerA.email)
    const product = await gql<{ updateProductFoods: { success: boolean, message: string, data: { pId: string } | null } }>(
      'mutation($input: InputProductFood){ updateProductFoods(input: $input){ success message data { pId } } }',
      { input: { idStore: seed.ownerA.store, pName: productName, ProPrice: 30000, ProDescuento: 0, ValueDelivery: 0, ProDescription: 'E2E galería', manageStock: false, pState: 1, sTateLogistic: 1, ProStar: 0, ProHeight: 0, ProWeight: '0', ProOutstanding: 0, ProDelivery: 0 } },
      token, seed.ownerA.store)
    if (!product.updateProductFoods.data?.pId) {throw new Error(`product: ${product.updateProductFoods.message}`)}
    pId = product.updateProductFoods.data.pId
    await saveSignedInState(browser, testInfo, seed.ownerA.email, seed.password, authFile)
  })

  test('sube varias imágenes optimizadas, ordena, cambia la portada y respeta el límite', async ({ page }) => {
    await page.goto(`/products/edit?pId=${pId}`)
    const section = page.getByRole('region', { name: 'Imágenes del producto' })
    await expect(section.getByText('0/8')).toBeVisible()

    // ---- 3 imágenes grandes a la vez (sin recorte) ----
    const originals = [noisyPng(2400, 1800, 1), noisyPng(2000, 2000, 2), noisyPng(1800, 2400, 3)]
    await page.locator(`input[aria-label="Seleccionar imágenes de ${productName}"]`).setInputFiles(
      originals.map((buffer, index) => ({ name: `foto-${index}.png`, mimeType: 'image/png', buffer }))
    )
    await expect(section.getByText('3/8')).toBeVisible({ timeout: 60_000 })

    const rows = await gallery()
    expect(rows).toHaveLength(3)
    expect(rows.map(row => row.position)).toEqual([0, 1, 2])
    expect(rows.filter(row => row.isCover)).toHaveLength(1)
    expect(rows[0].isCover).toBe(true)
    expect(await productImage()).toBe(rows[0].fileName)

    // Optimizadas antes de subir: WebP, mucho más livianas y ≤ 1600px de lado.
    for (const [index, row] of rows.entries()) {
      expect(row.fileName).toMatch(new RegExp(`^img-product-${pId}-\\d+-[0-9a-f]{8}\\.webp$`))
      const stored = fs.statSync(path.join(IMAGE_DIR, row.fileName)).size
      expect(stored).toBeLessThanOrEqual(900 * 1024)
      expect(stored).toBeLessThan(originals[index].length)
    }
    const sizes = await page.evaluate(async (names: string[]) => await Promise.all(names.map(async name => {
      const image = new Image()
      image.src = `/api/images/${encodeURIComponent(name)}`
      await image.decode()
      return [image.naturalWidth, image.naturalHeight]
    })), rows.map(row => row.fileName))
    for (const [width, height] of sizes) {expect(Math.max(width, height)).toBeLessThanOrEqual(1600)}
    // Proporciones originales: 4:3, 1:1 y 3:4.
    expect(sizes[0][0] / sizes[0][1]).toBeCloseTo(4 / 3, 1)
    expect(sizes[1][0]).toBe(sizes[1][1])
    expect(sizes[2][0] / sizes[2][1]).toBeCloseTo(3 / 4, 1)

    // ---- Ordenar: la tercera pasa al centro; la portada no cambia ----
    await section.getByRole('button', { name: `Mover Imagen 3 de ${productName} a la izquierda` }).click()
    await expect.poll(async () => (await gallery()).map(row => row.imageId)).toEqual([rows[0].imageId, rows[2].imageId, rows[1].imageId])
    expect(await productImage()).toBe(rows[0].fileName)

    // ---- Portada explícita ----
    await section.getByRole('button', { name: `Usar Imagen 3 de ${productName} como portada` }).click()
    await expect.poll(productImage).toBe(rows[1].fileName)
    await expect(page.locator('img[src*="' + encodeURIComponent(rows[1].fileName) + '"]').first()).toBeVisible()

    // ---- Límite: con 3 cargadas, de 6 nuevas solo entran 5 ----
    await page.locator(`input[aria-label="Seleccionar imágenes de ${productName}"]`).setInputFiles(
      Array.from({ length: 6 }, (_, index) => ({ name: `extra-${index}.png`, mimeType: 'image/png', buffer: noisyPng(400, 400, 10 + index) }))
    )
    await expect(section.getByText('8/8')).toBeVisible({ timeout: 60_000 })
    await expect(section.getByText(/Solo se agregaron 5 de 6/)).toBeVisible()
    await expect(section.getByRole('button', { name: /Agregar imágenes/ })).toHaveCount(0)
    expect(await gallery()).toHaveLength(8)

    // ---- Quitar la portada: la siguiente pasa a ser portada y se borra el archivo ----
    const before = await gallery()
    const coverRow = before.find(row => row.isCover)!
    const coverIndex = before.findIndex(row => row.isCover) + 1
    await section.getByRole('button', { name: `Quitar Imagen ${coverIndex} de ${productName}` }).click()
    await expect(section.getByText('7/8')).toBeVisible()
    const after = await gallery()
    expect(after.filter(row => row.isCover)).toHaveLength(1)
    expect(await productImage()).toBe(after.find(row => row.isCover)?.fileName)
    expect(fs.existsSync(path.join(IMAGE_DIR, coverRow.fileName))).toBe(false)
  })

  test('crear un producto con varias imágenes elegidas antes de que exista', async ({ page }) => {
    const newName = `Lasaña galería ${seed.run}`
    await page.goto('/products/create')
    await page.locator('input[name="names"]').fill(newName)

    const section = page.getByRole('region', { name: 'Imágenes del producto' })
    await expect(section.getByText('0/8')).toBeVisible()
    await page.locator(`input[aria-label="Seleccionar imágenes de ${newName}"]`).setInputFiles(
      [noisyPng(1200, 900, 21), noisyPng(900, 900, 22), noisyPng(900, 1200, 23)]
        .map((buffer, index) => ({ name: `nuevo-${index}.png`, mimeType: 'image/png', buffer }))
    )
    await expect(section.getByText('3/8')).toBeVisible({ timeout: 60_000 })
    await expect(section.getByText(/se suben al guardar/)).toBeVisible()
    // Portada elegida antes de crear; la vista previa del producto la muestra.
    await section.getByRole('button', { name: `Usar Imagen 3 de ${newName} como portada` }).click()
    const coverPreview = await section.getByRole('img', { name: `Imagen 3 de ${newName}` }).getAttribute('src')
    expect(coverPreview).toMatch(/^blob:/)
    await expect(page.locator(`img[src="${coverPreview}"]`)).toHaveCount(2)

    await page.getByRole('button', { name: 'Crear y continuar' }).click()
    await page.waitForURL(url => url.searchParams.has('food'), { timeout: 60_000 })
    const createdId = new URL(page.url()).searchParams.get('food') as string

    // Subidas en orden, con la portada elegida reflejada en el producto.
    await expect.poll(async () => {
      const { catalogImages } = await gql<{ catalogImages: GalleryRow[] }>(
        'query($id: ID!){ catalogImages(entityType: PRODUCT, entityId: $id){ imageId fileName position isCover } }',
        { id: createdId }, token, seed.ownerA.store)
      return catalogImages.length
    }, { timeout: 30_000 }).toBe(3)
    const { catalogImages } = await gql<{ catalogImages: GalleryRow[] }>(
      'query($id: ID!){ catalogImages(entityType: PRODUCT, entityId: $id){ imageId fileName position isCover } }',
      { id: createdId }, token, seed.ownerA.store)
    expect(catalogImages.map(row => row.position)).toEqual([0, 1, 2])
    expect(catalogImages.findIndex(row => row.isCover)).toBe(2)
    const { productFoodsOne } = await gql<{ productFoodsOne: { ProImage: string | null } | null }>(
      'query($pId: ID){ productFoodsOne(pId: $pId){ ProImage } }', { pId: createdId }, token, seed.ownerA.store)
    expect(productFoodsOne?.ProImage).toBe(catalogImages[2].fileName)
    for (const row of catalogImages) {expect(fs.existsSync(path.join(IMAGE_DIR, row.fileName))).toBe(true)}
  })
})
