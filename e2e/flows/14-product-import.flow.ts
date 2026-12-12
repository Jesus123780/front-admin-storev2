import { expect, test } from '@playwright/test'

import { gql, login } from './support/api'
import { readSeed } from './support/seed'
import { loginWithPassword, storeSwitcher } from './support/ui'

interface ImportRow { name: string, state: string, productId: string | null, error: string | null }
interface ImportJob { id: string, status: string, totalRows: number, processedRows: number, failedRows: number, report: { created: number, unitsIn: number, inventoryValue: string, stockMovements: number } | null }

test('importa productos desde un CSV: valida, analiza la rentabilidad y registra el inventario inicial una sola vez', async ({ page }) => {
  test.setTimeout(240_000)
  const seed = readSeed()
  const owner = seed.ownerA
  const token = await login(owner.email)
  const catalogOnly = `Importado catálogo ${seed.run}`
  const stocked = `Importado con stock ${seed.run}`
  // Separador «;», coma decimal y código de barras con ceros iniciales.
  const csv = [
    'Nombre;Código de barras;Precio de venta;Costo;Cantidad',
    `${catalogOnly};000770${seed.run.replace(/\D/g, '').padEnd(6, '1').slice(0, 6)};12.000,00;;`,
    `${stocked};;8.500,50;5.000,00;10`
  ].join('\n')

  const jobs = async () => (await gql<{ productImports: { items: ImportJob[] } }>(
    'query{ productImports(limit: 5){ items { id status totalRows processedRows failedRows report { created unitsIn inventoryValue stockMovements } } } }', {}, token, owner.store)).productImports.items
  const rows = async (jobId: string) => (await gql<{ productImportRows: { items: ImportRow[] } }>(
    'query($id: ID!){ productImportRows(jobId:$id, limit: 50){ items { name state productId error } } }', { id: jobId }, token, owner.store)).productImportRows.items
  const stock = async (id: string) => (await gql<{ productFoodsOne: { stock: number, ProBarCode: string | null } }>(
    'query($id: ID!){ productFoodsOne(pId:$id){ stock ProBarCode } }', { id }, token, owner.store)).productFoodsOne

  await loginWithPassword(page, owner.email, seed.password)
  await expect(storeSwitcher.trigger(page)).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/dashboard/tienda/${owner.store}?upload_product_file=true`)

  const steps = page.getByRole('navigation', { name: 'Pasos de la importación' })
  await expect(steps).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('importacion-01-inicio.png') })

  // Paso 1: archivo y asociación de columnas.
  await page.getByLabel('Elegir archivo de productos').setInputFiles({ name: 'productos.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') })
  await expect(page.getByText('productos.csv')).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('importacion-01-columnas.png') })
  await page.getByRole('button', { name: /Cargar y/ }).click()

  // Paso 2: revisión sin escrituras en el catálogo.
  await expect(page.getByText(catalogOnly, { exact: false }).first()).toBeVisible({ timeout: 60_000 })
  await page.screenshot({ path: test.info().outputPath('importacion-02-revision.png') })
  const draft = (await jobs())[0]
  expect(draft).toMatchObject({ status: 'PENDING', totalRows: 2 })
  expect((await rows(draft.id)).every(row => row.productId === null)).toBe(true)

  const next = page.getByRole('button', { name: 'Continuar', exact: true })
  await next.click()
  await page.screenshot({ path: test.info().outputPath('importacion-03-categorias.png') })
  await next.click()
  await page.screenshot({ path: test.info().outputPath('importacion-04-inventario.png') })
  // El selector de la fila se abre completo dentro de la tabla, sin recortarse ni tapar el encabezado.
  const entry = page.getByRole('region', { name: 'Entrada de mercancía' })
  await page.locator('tr', { hasText: stocked }).first().locator('td').last().click()
  await expect(page.getByText('Las compré a un proveedor').last()).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('importacion-04-selector-abierto.png') })
  await page.getByRole('heading', { name: 'Entrada de mercancía' }).click()
  await next.click()

  // Paso 5: rentabilidad calculada en el servidor.
  await expect(page.getByText(stocked, { exact: false }).first()).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('importacion-05-rentabilidad.png') })
  await next.click()

  // Paso 6: confirmación explícita y procesamiento.
  await page.getByText('Confirmo que revisé la información').click()
  await page.screenshot({ path: test.info().outputPath('importacion-06-confirmar.png') })
  await page.getByRole('button', { name: /^Importar \d+ producto/ }).click()
  await expect.poll(async () => (await jobs())[0].status, { timeout: 90_000 }).toBe('COMPLETED')
  await expect(page.getByRole('region', { name: 'Reporte de la importación' }).or(page.getByLabel('Reporte de la importación'))).toBeVisible({ timeout: 30_000 })
  await page.screenshot({ path: test.info().outputPath('importacion-06-reporte.png') })

  const done = (await jobs())[0]
  expect(done).toMatchObject({ id: draft.id, processedRows: 2, failedRows: 0, report: { created: 2, unitsIn: 10, inventoryValue: '50000.00', stockMovements: 1 } })
  const result = await rows(draft.id)
  expect(result.map(row => row.state)).toEqual(['DONE', 'DONE'])
  const byName = new Map(result.map(row => [row.name, row.productId as string]))
  expect(await stock(byName.get(catalogOnly) as string)).toMatchObject({ stock: 0, ProBarCode: expect.stringMatching(/^000770/) })
  expect(await stock(byName.get(stocked) as string)).toMatchObject({ stock: 10 })

  // Móvil: los pasos y el reporte caben sin desbordar.
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(steps).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true)
  await page.screenshot({ path: test.info().outputPath('importacion-06-reporte-movil.png') })
})
