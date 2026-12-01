import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

import {
 expect, type Locator, type Page, test 
} from '@playwright/test'

import { gql, login } from './support/api'
import { readSeed } from './support/seed'
import { saveSignedInState } from './support/ui'

/**
 * Imagen de categoría de punta a punta en el stack aislado:
 * navegador → elegir archivo → recortar (react-easy-crop) → guardar →
 * setImageCategoryProduct (multipart) → archivo en disco + ProImage en BD →
 * miniatura servida por /api/images en el listado. Luego se reemplaza desde
 * «Editar» (el archivo anterior se borra) y una categoría sin imagen conserva
 * el icono por defecto.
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

/** Solid-color RGB PNG, big enough for the cropper's minimum size. */
const solidPng = (width: number, height: number, [r, g, b]: [number, number, number]): Buffer => {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [r, g, b]).flat())])
  const pixels = Buffer.concat(Array.from({ length: height }, () => row))
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0))
  ])
}

interface CategoryRow { carProId: string, pName: string, ProImage: string | null }

const findCategory = async (token: string, name: string): Promise<CategoryRow | undefined> => {
  const { catProductsPaginated } = await gql<{ catProductsPaginated: { data: CategoryRow[] } }>(
    'query($search: String){ catProductsPaginated(search: $search, max: 50){ data { carProId pName ProImage } } }',
    { search: name }, token, seed.ownerA.store)
  return catProductsPaginated.data.find(category => category.pName === name)
}

/** Adds images through the gallery; a single image goes through the cropper. */
const addToGallery = async (page: Page, itemName: string, buffers: Buffer[]): Promise<void> => {
  await page.locator(`input[aria-label="Seleccionar imágenes de ${itemName}"]`).setInputFiles(
    buffers.map((buffer, index) => ({ name: `img-${index}.png`, mimeType: 'image/png', buffer }))
  )
  if (buffers.length === 1) {
    const cropper = page.getByRole('dialog', { name: 'Recorta la imagen' })
    await expect(cropper).toBeVisible()
    await cropper.getByRole('button', { name: 'Confirmar' }).click()
    await expect(cropper).toBeHidden()
  }
}

const categoryGallery = async (token: string, carProId: string): Promise<Array<{ fileName: string, position: number, isCover: boolean }>> => {
  const { catalogImages } = await gql<{ catalogImages: Array<{ fileName: string, position: number, isCover: boolean }> }>(
    'query($id: ID!){ catalogImages(entityType: CATEGORY, entityId: $id){ fileName position isCover } }',
    { id: carProId }, token, seed.ownerA.store)
  return catalogImages
}

const categoryRow = (page: Page, name: string): Locator =>
  page.getByRole('row').filter({ hasText: name })

test.describe.serial('Imagen de categoría', () => {
  // Una sola sesión por archivo (el backend limita los logins por correo).
  const authFile = path.join(os.tmpdir(), `venty-e2e-auth-${seed.run}-${path.basename(__filename)}.json`)
  test.use({ storageState: authFile })

  const withImage = `Bebidas IMG ${seed.run}`
  const withoutImage = `Sin foto IMG ${seed.run}`
  let token: string

  test.beforeAll(async ({ browser }, testInfo) => {
    token = await login(seed.ownerA.email)
    const created = await gql<{ updatedProducts: { success: boolean, message: string, data: { carProId: string } | null } }>(
      'mutation($input: InputCatProducts){ updatedProducts(input: $input){ success message data { carProId } } }',
      { input: { pName: withoutImage, ProDescription: '' } }, token, seed.ownerA.store)
    // La mutación de creación ahora devuelve la categoría creada.
    expect(created.updatedProducts.success).toBe(true)
    expect(created.updatedProducts.data?.carProId).toBeTruthy()
    await saveSignedInState(browser, testInfo, seed.ownerA.email, seed.password, authFile)
  })

  test('crear con varias imágenes, verlas en el listado y gestionar la galería al editar', async ({ page }) => {
    await page.goto('/categories')

    // ---- Crear con varias imágenes (se eligen y ordenan antes de que exista) ----
    await page.getByRole('button', { name: /Nueva categoría/ }).first().click()
    const form = page.getByRole('dialog', { name: 'Nueva categoría' })
    await form.getByLabel(/Nombre de la categoría/).fill(withImage)
    await expect(form.getByText('0/4')).toBeVisible()

    await addToGallery(page, withImage, [
      solidPng(640, 480, [220, 30, 30]),
      solidPng(500, 500, [30, 160, 60]),
      solidPng(480, 640, [30, 60, 220])
    ])
    await expect(form.getByText('3/4')).toBeVisible()
    await expect(form.getByText(/se suben al guardar/)).toBeVisible()
    // Vistas previas locales; la portada se puede elegir antes de crear.
    await expect(form.getByRole('img', { name: `Imagen 1 de ${withImage}` })).toHaveAttribute('src', /^blob:/)
    await form.getByRole('button', { name: `Usar Imagen 2 de ${withImage} como portada` }).click()

    await form.getByRole('button', { name: 'Crear categoría' }).click()
    await expect(form).toBeHidden()

    const created = await findCategory(token, withImage)
    const createdGallery = await categoryGallery(token, String(created?.carProId))
    expect(createdGallery).toHaveLength(3)
    expect(createdGallery.map(image => image.position)).toEqual([0, 1, 2])
    expect(createdGallery.findIndex(image => image.isCover)).toBe(1)
    expect(created?.ProImage).toBe(createdGallery[1].fileName)
    expect(created?.ProImage).toMatch(new RegExp(`^img-category-${created?.carProId}-\\d+-[0-9a-f]{8}\\.webp$`))
    const firstFile = String(created?.ProImage)
    for (const image of createdGallery) {expect(fs.existsSync(path.join(IMAGE_DIR, image.fileName))).toBe(true)}

    // Miniatura en el listado, servida por el front desde la misma carpeta.
    await page.getByPlaceholder('Buscar por nombre o descripción...').fill(withImage)
    const row = categoryRow(page, withImage)
    const thumbnail = row.locator('img')
    await expect(thumbnail).toHaveAttribute('src', `/api/images/${encodeURIComponent(firstFile)}`)
    // Optimizada: ≤ 1024px de lado (categorías) y proporción original (500×500).
    await expect.poll(async () => await thumbnail.evaluate(img => {
      const { naturalWidth, naturalHeight } = img as HTMLImageElement
      return naturalWidth > 0 && naturalWidth === naturalHeight && naturalWidth <= 1024
    })).toBe(true)

    const served = await page.request.get(`/api/images/${encodeURIComponent(firstFile)}`)
    expect(served.ok()).toBe(true)
    expect(served.headers()['content-type']).toContain('image/webp')

    // ---- Editar: galería (hasta 4). Agregar otra imagen no cambia la portada ----
    await row.getByRole('button', { name: `Editar ${withImage}` }).click()
    const editForm = page.getByRole('dialog', { name: 'Editar categoría' })
    await expect(editForm.getByRole('img', { name: `Imagen 2 de ${withImage}` })).toHaveAttribute('src', `/api/images/${encodeURIComponent(firstFile)}`)
    await expect(editForm.getByText('3/4')).toBeVisible()

    // Una más (con recorte) llega al límite: desaparece «Agregar».
    await addToGallery(page, withImage, [solidPng(300, 300, [200, 200, 30])])
    await expect(editForm.getByText('4/4')).toBeVisible()
    await expect(editForm.getByRole('button', { name: /Agregar imágenes/ })).toHaveCount(0)
    expect((await findCategory(token, withImage))?.ProImage).toBe(firstFile)

    // ---- Cambiar la portada: el listado muestra la nueva ----
    await editForm.getByRole('button', { name: `Usar Imagen 4 de ${withImage} como portada` }).click()
    await expect.poll(async () => (await findCategory(token, withImage))?.ProImage).not.toBe(firstFile)
    const cover = String((await findCategory(token, withImage))?.ProImage)
    expect(cover).toMatch(/^img-category-/)
    expect(fs.existsSync(path.join(IMAGE_DIR, firstFile))).toBe(true)

    await editForm.getByRole('button', { name: 'Cancelar' }).click()
    await expect(editForm).toBeHidden()
    await expect(thumbnail).toHaveAttribute('src', `/api/images/${encodeURIComponent(cover)}`)
  })

  test('una categoría sin imagen conserva el icono por defecto', async ({ page }) => {
    await page.goto('/categories')
    await page.getByPlaceholder('Buscar por nombre o descripción...').fill(withoutImage)

    const row = categoryRow(page, withoutImage)
    await expect(row).toBeVisible()
    await expect(row.locator('img')).toHaveCount(0)
    await expect(row.locator('svg').first()).toBeVisible()
  })

  test('cancelar el recorte no deja una imagen pendiente', async ({ page }) => {
    await page.goto('/categories')
    await page.getByRole('button', { name: /Nueva categoría/ }).first().click()
    const form = page.getByRole('dialog', { name: 'Nueva categoría' })

    await form.getByLabel(/Nombre de la categoría/).fill('Recorte cancelado')
    await form.locator('input[aria-label="Seleccionar imágenes de Recorte cancelado"]').setInputFiles({ name: 'verde.png', mimeType: 'image/png', buffer: solidPng(300, 300, [30, 200, 60]) })
    const cropper = page.getByRole('dialog', { name: 'Recorta la imagen' })
    await expect(cropper).toBeVisible()
    await cropper.getByRole('button', { name: 'Cancelar' }).click()
    await expect(cropper).toBeHidden()

    // Sin recorte confirmado la galería sigue vacía: no se agrega el original sin recortar.
    await expect(form.getByText('0/4')).toBeVisible()
    await expect(form.locator('img')).toHaveCount(0)
  })

  test('quitar las imágenes desde la galería vuelve al icono y borra los archivos', async ({ page }) => {
    const before = await findCategory(token, withImage)
    const savedFile = String(before?.ProImage)
    expect(fs.existsSync(path.join(IMAGE_DIR, savedFile))).toBe(true)

    await page.goto('/categories')
    await page.getByPlaceholder('Buscar por nombre o descripción...').fill(withImage)
    const row = categoryRow(page, withImage)
    await row.getByRole('button', { name: `Editar ${withImage}` }).click()

    const form = page.getByRole('dialog', { name: 'Editar categoría' })
    await expect(form.getByText('4/4')).toBeVisible()
    // Quitar una a una (incluida la portada, que se promueve) hasta dejarla sin imagen.
    for (const left of [3, 2, 1, 0]) {
      await form.getByRole('button', { name: `Quitar Imagen 1 de ${withImage}` }).click()
      await expect(form.getByText(`${left}/4`)).toBeVisible()
    }
    await form.getByRole('button', { name: 'Cancelar' }).click()
    await expect(form).toBeHidden()

    expect((await findCategory(token, withImage))?.ProImage).toBeNull()
    expect(fs.existsSync(path.join(IMAGE_DIR, savedFile))).toBe(false)
    await expect(row.locator('img')).toHaveCount(0)
  })

  test('eliminar archiva la categoría y se puede restaurar', async ({ page }) => {
    const catalogNames = async (): Promise<string[]> => {
      const { catProductsAll } = await gql<{ catProductsAll: Array<{ pName: string }> }>(
        '{ catProductsAll { pName } }', {}, token, seed.ownerA.store)
      return catProductsAll.map(category => category.pName)
    }
    expect(await catalogNames()).toContain(withImage)

    await page.goto('/categories')
    const search = page.getByPlaceholder('Buscar por nombre o descripción...')
    await search.fill(withImage)
    const row = categoryRow(page, withImage)
    await row.getByRole('button', { name: `Eliminar ${withImage}` }).click()

    const dialog = page.getByRole('dialog', { name: 'Eliminar categoría' })
    await expect(dialog).toContainText('Sus productos no se modifican')
    await dialog.getByRole('button', { name: 'Eliminar categoría' }).click()
    await expect(dialog).toBeHidden()

    // Fuera de «Todas» y de los selects/POS; visible en «Archivadas».
    await expect(row).toHaveCount(0)
    expect((await findCategory(token, withImage))).toBeUndefined()
    expect(await catalogNames()).not.toContain(withImage)

    await page.getByRole('button', { name: /^Archivadas/ }).click()
    const archivedRow = categoryRow(page, withImage)
    await expect(archivedRow).toBeVisible()
    await expect(archivedRow.getByRole('button', { name: `Eliminar ${withImage}` })).toHaveCount(0)

    await archivedRow.getByRole('button', { name: `Restaurar ${withImage}` }).click()
    await expect(archivedRow).toHaveCount(0)

    await page.getByRole('button', { name: /^Todas/ }).click()
    await expect(categoryRow(page, withImage)).toBeVisible()
    expect(await catalogNames()).toContain(withImage)
  })
})
