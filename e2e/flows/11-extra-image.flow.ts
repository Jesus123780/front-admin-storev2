import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

import {
 expect, type Locator, type Page, test 
} from '@playwright/test'

import { gql, login } from './support/api'
import { readSeed } from './support/seed'
import { openDashboard, saveSignedInState } from './support/ui'

/**
 * Imagen de complementos («Añade Complementos») de punta a punta:
 * clic en el recuadro → selector de archivos → recorte → setImageExtraProduct →
 * archivo en disco + extraImage en BD → miniatura. Luego reemplazar y quitar,
 * y una fila sin guardar no permite imagen.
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
const solidPng = (size: number, [r, g, b]: [number, number, number]): Buffer => {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  header.set([8, 2, 0, 0, 0], 8)
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => [r, g, b]).flat())])
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(Buffer.concat(Array.from({ length: size }, () => row)))),
    chunk('IEND', Buffer.alloc(0))
  ])
}

const extraImageOf = async (token: string, pId: string, exPid: string): Promise<string | null> => {
  const { ExtProductFoodsAll } = await gql<{ ExtProductFoodsAll: Array<{ exPid: string, extraImage: string | null }> }>(
    'query($pId: ID){ ExtProductFoodsAll(pId: $pId){ exPid extraImage } }', { pId }, token, seed.ownerA.store)
  return ExtProductFoodsAll.find(extra => extra.exPid === exPid)?.extraImage ?? null
}

const pickAndCrop = async (page: Page, slot: Locator, buffer: Buffer): Promise<void> => {
  const chooser = page.waitForEvent('filechooser')
  await slot.click()
  await (await chooser).setFiles({ name: 'imagen.png', mimeType: 'image/png', buffer })
  const cropper = page.getByRole('dialog', { name: 'Recorta la imagen del complemento' })
  await expect(cropper).toBeVisible()
  await cropper.getByRole('button', { name: 'Confirmar' }).click()
  await expect(cropper).toBeHidden()
}

test.describe.serial('Imagen de complementos', () => {
  // Una sola sesión por archivo (el backend limita los logins por correo).
  const authFile = path.join(os.tmpdir(), `venty-e2e-auth-${seed.run}-${path.basename(__filename)}.json`)
  test.use({ storageState: authFile })

  const extraName = `Queso extra ${seed.run}`
  let token: string
  let pId: string
  let exPid: string
  const productName = `Hamburguesa IMG ${seed.run}`
  const stockName = `Gaseosa stock ${seed.run}`
  let stockExPid: string

  test.beforeAll(async ({ browser }, testInfo) => {
    token = await login(seed.ownerA.email)
    const store = seed.ownerA.store
    const product = await gql<{ updateProductFoods: { success: boolean, message: string, data: { pId: string } | null } }>(
      'mutation($input: InputProductFood){ updateProductFoods(input: $input){ success message data { pId } } }',
      { input: { idStore: store, pName: productName, ProPrice: 18000, ProDescuento: 0, ValueDelivery: 0, ProDescription: 'E2E complementos', manageStock: false, pState: 1, sTateLogistic: 1, ProStar: 0, ProHeight: 0, ProWeight: '0', ProOutstanding: 0, ProDelivery: 0 } },
      token, store)
    if (!product.updateProductFoods.data?.pId) {throw new Error(`product: ${product.updateProductFoods.message}`)}
    pId = product.updateProductFoods.data.pId

    const extras = await gql<{ updateMultipleExtProduct: { success: boolean, message: string, data: Array<{ exPid: string }> } }>(
      'mutation($input: ILineItemsExtraFinal){ updateMultipleExtProduct(inputLineItems: $input){ success message data { exPid } } }',
      { input: { setData: [{ pId, extraName, extraPrice: 2000, exState: 1, manageStock: false, stock: 0 }] } },
      token, store)
    if (!extras.updateMultipleExtProduct.success) {throw new Error(`extra: ${extras.updateMultipleExtProduct.message}`)}
    exPid = extras.updateMultipleExtProduct.data[0].exPid
    await saveSignedInState(browser, testInfo, seed.ownerA.email, seed.password, authFile)
  })

  test('añadir, reemplazar y quitar la imagen de un complemento guardado', async ({ page }) => {
    await page.goto(`/products/edit?pId=${pId}`)
    await page.getByRole('button', { name: 'Adicionales' }).click()

    const modal = page.getByRole('dialog', { name: 'Añade Complementos' })
    await expect(modal).toBeVisible()

    // ---- Añadir ----
    await pickAndCrop(page, modal.getByRole('button', { name: `Añadir imagen a ${extraName}` }), solidPng(400, [230, 160, 30]))
    const changeSlot = modal.getByRole('button', { name: `Cambiar imagen de ${extraName}` })
    await expect(changeSlot).toBeVisible()

    const first = await extraImageOf(token, pId, exPid)
    expect(first).toMatch(new RegExp(`^img-extra-${exPid}-\\d+-[0-9a-f]{8}\\.webp$`))
    expect(fs.existsSync(path.join(IMAGE_DIR, String(first)))).toBe(true)
    await expect(changeSlot.getByRole('img', { name: `Imagen de ${extraName}` })).toHaveAttribute('src', `/api/images/${encodeURIComponent(String(first))}`)

    // ---- Reemplazar: el archivo anterior se borra ----
    await pickAndCrop(page, changeSlot, solidPng(300, [40, 120, 220]))
    await expect.poll(async () => await extraImageOf(token, pId, exPid)).not.toBe(first)
    const second = await extraImageOf(token, pId, exPid)
    expect(fs.existsSync(path.join(IMAGE_DIR, String(second)))).toBe(true)
    expect(fs.existsSync(path.join(IMAGE_DIR, String(first)))).toBe(false)

    // ---- Quitar ----
    await changeSlot.hover()
    await modal.getByRole('button', { name: `Quitar imagen de ${extraName}` }).click()
    await expect(modal.getByRole('button', { name: `Añadir imagen a ${extraName}` })).toBeVisible()
    expect(await extraImageOf(token, pId, exPid)).toBeNull()
    expect(fs.existsSync(path.join(IMAGE_DIR, String(second)))).toBe(false)
  })

  test('una fila nueva acepta imagen antes de guardar y se sube al guardar', async ({ page }) => {
    const newName = `Tocineta IMG ${seed.run}`
    await page.goto(`/products/edit?pId=${pId}`)
    await page.getByRole('button', { name: 'Adicionales' }).click()

    const modal = page.getByRole('dialog', { name: 'Añade Complementos' })
    // Espera a que el modal cargue la fila guardada antes de añadir otra.
    await expect(modal.getByRole('button', { name: new RegExp(`imagen (a|de) ${extraName}`) })).toBeVisible()
    // «+» del pie (añade una fila local): el botón justo antes de «Guardar».
    await modal.getByRole('button', { name: 'Guardar', exact: true }).locator('xpath=preceding::button[1]').click()

    // La fila nueva (sin nombre aún): su recuadro está habilitado aunque no esté guardada.
    const newSlot = modal.getByRole('button', { name: 'Añadir imagen a complemento' })
    await expect(newSlot).toBeEnabled()
    await pickAndCrop(page, newSlot, solidPng(300, [200, 60, 60]))
    const pendingImage = modal.getByRole('img', { name: 'Imagen de complemento' })
    await expect(pendingImage).toHaveAttribute('src', /^blob:/)
    await expect(modal.getByText('Sin guardar', { exact: true }).first()).toBeVisible()

    // Nombre y precio de la fila nueva (la última, con la imagen pendiente).
    await expect(modal.locator('[class*="contain-item-content"]').last().getByRole('img', { name: 'Imagen de complemento' })).toBeVisible()
    const row = modal.locator('[class*="contain-item-content"]').last()
    await row.locator('input').nth(0).fill(newName)
    await row.locator('input').nth(1).fill('3500')
    await expect(row.getByRole('img', { name: `Imagen de ${newName}` })).toBeVisible()

    await modal.getByRole('button', { name: 'Guardar', exact: true }).click()

    // Al guardar, el complemento se crea y su imagen se sube con el exPid nuevo.
    const findNew = async () => {
      const { ExtProductFoodsAll } = await gql<{ ExtProductFoodsAll: Array<{ exPid: string, extraName: string, extraImage: string | null }> }>(
        'query($pId: ID){ ExtProductFoodsAll(pId: $pId){ exPid extraName extraImage } }', { pId }, token, seed.ownerA.store)
      return ExtProductFoodsAll.find(extra => extra.extraName === newName)
    }
    await expect.poll(async () => (await findNew())?.extraImage ?? null, { timeout: 20_000 }).toMatch(/^img-extra-.+\.webp$/)
    const created = await findNew()
    expect(created?.extraImage?.startsWith(`img-extra-${created?.exPid}-`)).toBe(true)
    expect(fs.existsSync(path.join(IMAGE_DIR, String(created?.extraImage)))).toBe(true)
  })

  test('la imagen se puede cambiar desde la lista de complementos del producto', async ({ page }) => {
    await page.goto(`/products/edit?pId=${pId}`)

    // Sin abrir el modal: la lista «Complementos» de la ficha.
    const slot = page.getByRole('button', { name: `Añadir imagen a ${extraName}` })
    await expect(slot).toBeVisible()
    await pickAndCrop(page, slot, solidPng(260, [90, 170, 90]))
    await expect(page.getByRole('button', { name: `Cambiar imagen de ${extraName}` })).toBeVisible()
    expect(await extraImageOf(token, pId, exPid)).toMatch(new RegExp(`^img-extra-${exPid}-\\d+-[0-9a-f]{8}\\.webp$`))
  })

  test('el stock de un complemento guardado no se puede bajar desde la edición', async ({ page }) => {
    const created = await gql<{ updateMultipleExtProduct: { success: boolean, data: Array<{ exPid: string }> } }>(
      'mutation($input: ILineItemsExtraFinal){ updateMultipleExtProduct(inputLineItems: $input){ success data { exPid } } }',
      { input: { setData: [{ pId, extraName: stockName, extraPrice: 4000, exState: 1, manageStock: true, stock: 5 }] } },
      token, seed.ownerA.store)
    stockExPid = created.updateMultipleExtProduct.data[0].exPid

    // Backend: una edición que baja el stock se rechaza con un mensaje claro.
    const edit = await gql<{ editExtraProductFoods: { success: boolean, message: string } }>(
      'mutation($exPid: ID, $extraName: String, $extraPrice: Float, $manageStock: Boolean, $stock: Int){ editExtraProductFoods(exPid: $exPid, extraName: $extraName, extraPrice: $extraPrice, manageStock: $manageStock, stock: $stock){ success message } }',
      { exPid: stockExPid, extraName: stockName, extraPrice: 4000, manageStock: true, stock: 3 },
      token, seed.ownerA.store)
    expect(edit.editExtraProductFoods.success).toBe(false)
    expect(edit.editExtraProductFoods.message).toMatch(/venta o un ajuste de inventario/)

    // UI: en el modal el «−» queda bloqueado en el stock guardado; solo se puede subir.
    await page.goto(`/products/edit?pId=${pId}`)
    await page.getByRole('button', { name: 'Adicionales' }).click()
    const modal = page.getByRole('dialog', { name: 'Añade Complementos' })
    const row = modal.locator('[class*="contain-item-content"]').filter({ has: page.locator(`input[value="${stockName}"]`) })
    const stepper = row.locator('[class*="stock-control-body"]')
    const minus = stepper.locator('button').first()
    const plus = stepper.locator('button').last()

    await expect(stepper).toContainText('5')
    await expect(minus).toBeDisabled()
    await plus.click()
    await expect(stepper).toContainText('6')
    await expect(minus).toBeEnabled()
    await minus.click()
    await expect(stepper).toContainText('5')
    await expect(minus).toBeDisabled()
  })

  test('el diálogo «Editar complemento»: galería al momento; nombre, precio y entradas de stock al guardar', async ({ page }) => {
    const renamed = `Gaseosa 400ml ${seed.run}`
    await page.goto(`/products/edit?pId=${pId}`)

    await page.getByRole('button', { name: `Editar ${stockName}` }).click()
    const dialog = page.getByRole('dialog', { name: 'Editar complemento' })
    await expect(dialog).toBeVisible()

    // Galería: dos imágenes a la vez (sin recorte), optimizadas y subidas al momento.
    await expect(dialog.getByText('0/4')).toBeVisible()
    await dialog.locator(`input[aria-label="Seleccionar imágenes de ${stockName}"]`).setInputFiles([
      { name: 'a.png', mimeType: 'image/png', buffer: solidPng(900, [120, 40, 200]) },
      { name: 'b.png', mimeType: 'image/png', buffer: solidPng(700, [40, 160, 90]) }
    ])
    await expect(dialog.getByText('2/4')).toBeVisible()
    await expect(dialog.getByText('Portada')).toBeVisible()
    await expect.poll(async () => await extraImageOf(token, pId, stockExPid)).toMatch(new RegExp(`^img-extra-${stockExPid}-`))

    await dialog.getByLabel('Nombre').fill(renamed)

    // Stock: solo entradas; muestra el stock actual y el resultante.
    const stock = dialog.getByRole('region', { name: 'Inventario del complemento' })
    await expect(stock).toContainText('Stock actual')
    await expect(stock).toContainText('5')
    const addButtons = stock.locator('button')
    await addButtons.last().click()
    await addButtons.last().click()
    await expect(stock).toContainText('Quedará')
    await expect(stock).toContainText('7')

    await dialog.getByRole('button', { name: 'Guardar cambios' }).click()
    await expect(dialog).toBeHidden()

    const { ExtProductFoodsAll } = await gql<{ ExtProductFoodsAll: Array<{ exPid: string, extraName: string, stock: number, extraImage: string | null }> }>(
      'query($pId: ID){ ExtProductFoodsAll(pId: $pId){ exPid extraName stock extraImage } }', { pId }, token, seed.ownerA.store)
    const saved = ExtProductFoodsAll.find(extra => extra.exPid === stockExPid)
    expect(saved?.extraName).toBe(renamed)
    expect(saved?.stock).toBe(7)
    expect(saved?.extraImage).toMatch(new RegExp(`^img-extra-${stockExPid}-\\d+-[0-9a-f]{8}\\.webp$`))

    // La lista refleja el cambio sin recargar.
    await expect(page.getByRole('button', { name: `Cambiar imagen de ${renamed}` })).toBeVisible()
  })

  test('el POS muestra la imagen de los complementos al configurarlos', async ({ page }) => {
    await openDashboard(page)
    await page.getByRole('button', { name: /Crear una venta/ }).click()
    // Hay dos selectores de vista (catálogo y carrito): se acota al del catálogo.
    await page.getByRole('group', { name: 'Seleccionar tipo de visualización' }).getByRole('button', { name: 'Lista', exact: true }).click()
    await page.getByPlaceholder('Buscar producto por nombre o código').fill(productName)
    await page.getByRole('button', { name: `Agregar ${productName} al carrito` })
      .getByRole('button', { name: /Agregar$/ })
      .or(page.getByRole('button', { name: /^\+?\s*Agregar$/ }))
      .first()
      .click()
    // Tarjeta del carrito: el botón de complementos (icono de caja) abre «Adicionales».
    await page.locator('[class*="container_free"]').first().click()

    // Los complementos con imagen la muestran en «Adicionales».
    const images = page.locator('img[src^="/api/images/img-extra-"]')
    await expect(images.first()).toBeVisible()
    // Queso (lista), Tocineta (fila nueva) y Gaseosa (diálogo) tienen imagen a esta altura.
    await expect.poll(async () => await images.count()).toBeGreaterThanOrEqual(3)
    await expect(page.getByText('Complementos', { exact: true }).first()).toBeVisible()
  })

  test('si el guardado falla por validación el modal sigue abierto con los datos', async ({ page }) => {
    const fixedName = `Papas IMG ${seed.run}`
    await page.goto(`/products/edit?pId=${pId}`)
    await page.getByRole('button', { name: 'Adicionales' }).click()

    const modal = page.getByRole('dialog', { name: 'Añade Complementos' })
    await expect(modal.getByRole('button', { name: /imagen (a|de) / }).first()).toBeVisible()
    await modal.getByRole('button', { name: 'Guardar', exact: true }).locator('xpath=preceding::button[1]').click()

    // Fila nueva sin nombre (inválida) pero con imagen y precio.
    await pickAndCrop(page, modal.getByRole('button', { name: 'Añadir imagen a complemento' }), solidPng(240, [250, 200, 0]))
    const row = modal.locator('[class*="contain-item-content"]').last()
    await row.locator('input').nth(1).fill('1500')

    await modal.getByRole('button', { name: 'Guardar', exact: true }).click()
    // El modal NO se cierra: la fila y su imagen pendiente siguen ahí para corregir.
    await page.waitForTimeout(1500)
    await expect(modal).toBeVisible()
    await expect(row.getByRole('img', { name: 'Imagen de complemento' })).toBeVisible()

    // Al corregir y guardar, se crea y ahora sí se cierra.
    await row.locator('input').nth(0).fill(fixedName)
    await modal.getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(modal).toBeHidden()
    await expect.poll(async () => {
      const { ExtProductFoodsAll } = await gql<{ ExtProductFoodsAll: Array<{ extraName: string, extraImage: string | null }> }>(
        'query($pId: ID){ ExtProductFoodsAll(pId: $pId){ extraName extraImage } }', { pId }, token, seed.ownerA.store)
      return ExtProductFoodsAll.find(extra => extra.extraName === fixedName)?.extraImage ?? null
    }, { timeout: 20_000 }).toMatch(/^img-extra-.+\.webp$/)
  })
})
