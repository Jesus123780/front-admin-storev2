import {
  expect, type Page, test
} from '@playwright/test'

import { gql, login } from './support/api'
import { readSeed } from './support/seed'
import { loginWithPassword } from './support/ui'

test.beforeEach(async ({ page }) => {
  const reward = page.getByRole('dialog', { name: /Medalla obtenida|Subiste a/ })
  await page.addLocatorHandler(reward, async dialog => {
    await dialog.getByRole('button', { name: 'Continuar' }).click()
  })
})

function measureOpening(page: Page) {
  const started = Date.now()
  const requests: Array<{ operation: string, ms?: number, encodedBytes?: number }> = []
  page.on('request', request => {
    const url = new URL(request.url())
    const isRsc = request.headers().rsc === '1' || url.searchParams.has('_rsc')
    const operation = isRsc ? 'RSC ' + url.pathname
      : url.pathname.endsWith('/graphql') && request.method() === 'POST' ? request.postDataJSON()?.operationName
      : request.resourceType() === 'script' ? 'Script' : null
    if (!operation) {return}
    const sample: typeof requests[number] = { operation }
    requests.push(sample)
    void request.response().then(async response => {
      if (!response) {return}
      await response.finished()
      const timing = request.timing()
      sample.ms = Math.round(timing.responseEnd)
      sample.encodedBytes = (await request.sizes()).responseBodySize
    }).catch(() => undefined)
  })
  return { started, requests }
}

test('la apertura de venta conserva URL e historial y no navega el dashboard', async ({ page }, testInfo) => {
  const seed = readSeed()
  await loginWithPassword(page, seed.ownerA.email, seed.password)
  await page.goto('/dashboard')
  const openSale = page.getByRole('button', { name: 'Crear una venta' })
  const sale = page.getByRole('dialog', { name: 'Crea una venta' })
  const seededProduct = `Producto semilla ${seed.run}`
  await expect(openSale).toBeVisible()

  const catalogResponse = page.waitForResponse(response =>
    response.request().method() === 'POST' &&
    new URL(response.url()).pathname.endsWith('/graphql') &&
    response.request().postDataJSON()?.operationName === 'productFoodsAll'
  )
  const categoriesResponse = page.waitForResponse(response =>
    response.request().method() === 'POST' &&
    new URL(response.url()).pathname.endsWith('/graphql') &&
    response.request().postDataJSON()?.operationName === 'getCatProductsWithProduct'
  )
  const { started, requests } = measureOpening(page)
  await openSale.click()
  await expect(sale.getByPlaceholder('Buscar producto por nombre o código')).toBeVisible()
  const shellMs = Date.now() - started
  const { data: catalog } = await (await catalogResponse).json()
  expect(catalog.productFoodsAll.data.length).toBeGreaterThan(0)
  const firstProduct = sale.getByText(catalog.productFoodsAll.data[0].pName, { exact: true }).first()
  await expect(firstProduct).toBeVisible()
  const catalogMs = Date.now() - started
  await expect(page).toHaveURL(/[?&]saleOpen=true/)
  await testInfo.attach('apertura de venta', { body: JSON.stringify({ shellMs, catalogMs, requests }, null, 2), contentType: 'application/json' })
  expect(requests.filter(({ operation }) => operation === 'RSC /dashboard')).toEqual([])
  const response = await categoriesResponse
  expect(response.request().postDataJSON().variables.includeProducts).toBe(false)
  const categories: Array<{ totalCount: number, productFoodsAll?: unknown }> =
    (await response.json()).data.getCatProductsWithProduct.catProductsWithProduct
  expect(categories.some(category => category.totalCount > 0)).toBe(true)
  expect(categories.every(category => !Object.hasOwn(category, 'productFoodsAll'))).toBe(true)

  await page.goBack()
  await expect(sale).toBeHidden()
  await page.goForward()
  await expect(firstProduct).toBeVisible()
  await sale.getByRole('button', { name: 'Cerrar ventana' }).click()
  await expect(sale).toBeHidden()
  await expect(page).not.toHaveURL(/[?&]saleOpen=true/)

  await page.goto('/dashboard?saleOpen=true')
  await expect(sale).toBeVisible()
  await sale.getByPlaceholder('Buscar producto por nombre o código').fill(seededProduct)
  await expect(sale.getByText(seededProduct, { exact: true })).toBeVisible()
  await expect(sale.getByRole('button', { name: /Método de pago: Efectivo/ })).toBeVisible()
  // Hay dos selectores de vista (catálogo y carrito): se acota al del catálogo.
  await sale.getByRole('group', { name: 'Seleccionar tipo de visualización' }).getByRole('button', { name: 'Lista', exact: true }).click()
  // El producto también figura en la lista inicial antes de terminar el filtrado.
  const add = sale.getByRole('button', { name: 'Agregar', exact: true })
  await expect(add).toHaveCount(1)
  await expect(sale.getByText(seededProduct, { exact: true })).toBeVisible()
  await add.click()
  await expect(sale.getByRole('region', { name: 'Carrito de ventas' }).getByText(`Producto semilla ${seed.run}`, { exact: true })).toBeVisible()

  await page.goto('/dashboard?sale=true&posTest=1#dashboard')
  await expect(sale).toBeVisible()
  await sale.getByRole('button', { name: 'Cerrar ventana' }).click()
  await expect(page).toHaveURL(/\?posTest=1#dashboard$/)
  await expect(sale).toBeHidden()
})

test('el catálogo pide 40 productos por página y reinicia al filtrar', async ({ page }, testInfo) => {
  const seed = readSeed()
  const token = await login(seed.ownerA.email)
  const { updatedProducts } = await gql<{ updatedProducts: { success: boolean, data: { carProId: string } } }>(
    'mutation($input: InputCatProducts){ updatedProducts(input:$input){ success data { carProId } } }',
    { input: { pName: `Lote POS ${seed.run}`, ProDescription: '' } },
    token,
    seed.ownerA.store
  )
  expect(updatedProducts.success).toBe(true)

  for (let offset = 0; offset < 80; offset += 10) {
    const items = Array.from({ length: 10 }, (_, index) => ({
      idStore: seed.ownerA.store,
      carProId: updatedProducts.data.carProId,
      pName: `Mercancía POS ${seed.run} ${offset + index}`,
      ProPrice: 1000,
      pState: 1,
      sTateLogistic: 1,
      manageStock: true,
      stock: 10
    }))
    const definitions = items.map((_, index) => `$item${index}: InputProductFood`).join(', ')
    const selections = items.map((_, index) => `item${index}: updateProductFoods(input:$item${index}){ success message }`).join('\n')
    const variables = Object.fromEntries(items.map((item, index) => [`item${index}`, item]))
    const created = await gql<Record<string, { success: boolean, message: string }>>(
      `mutation(${definitions}) { ${selections} }`, variables, token, seed.ownerA.store
    )
    expect(Object.values(created).filter(item => !item.success)).toEqual([])
  }

  await loginWithPassword(page, seed.ownerA.email, seed.password)
  await page.goto('/dashboard')
  const sale = page.getByRole('dialog', { name: 'Crea una venta' })
  const search = sale.getByPlaceholder('Buscar producto por nombre o código')
  const readPage = (pageNumber: number) => page.waitForResponse(response => {
    const request = response.request()
    if (request.method() !== 'POST' || !new URL(request.url()).pathname.endsWith('/graphql')) {return false}
    const body = request.postDataJSON()
    return body?.operationName === 'productFoodsAll' && body.variables.page === pageNumber
  })

  const firstResponse = readPage(1)
  await page.getByRole('button', { name: 'Crear una venta' }).click()
  const first = await firstResponse
  const operation = first.request().postDataJSON()
  const firstBody = (await first.json()).data
  expect(operation.variables.max).toBe(40)
  expect(firstBody.productFoodsAll.data).toHaveLength(40)
  expect(firstBody.productFoodsAll.pagination.totalRecords).toBeGreaterThanOrEqual(81)

  const previousBody = await gql(operation.query, { ...operation.variables, max: 100 }, token, seed.ownerA.store)
  const oldBytes = Buffer.byteLength(JSON.stringify(previousBody))
  const newBytes = Buffer.byteLength(JSON.stringify(firstBody))
  expect(newBytes).toBeLessThan(oldBytes)
  await testInfo.attach('peso de la página de catálogo', {
    body: JSON.stringify({ oldBytes, newBytes, totalProducts: firstBody.productFoodsAll.pagination.totalRecords }),
    contentType: 'application/json'
  })

  const nextResponse = readPage(2)
  await sale.getByRole('button', { name: 'Página siguiente' }).click()
  const second = (await (await nextResponse).json()).data.productFoodsAll
  expect(second.pagination.currentPage).toBe(2)
  expect(second.data).toHaveLength(40)
  const initialIds = new Set(firstBody.productFoodsAll.data.map((product: { pId: string }) => product.pId))
  expect(second.data.some((product: { pId: string }) => initialIds.has(product.pId))).toBe(false)

  const categoryResponse = readPage(1)
  await sale.getByRole('button', { name: /^General\b/ }).click()
  const selectedCategory = await categoryResponse
  const selectedIds: string[] = selectedCategory.request().postDataJSON().variables.categories
  expect(selectedIds).toHaveLength(1)
  const selected = (await selectedCategory.json()).data.productFoodsAll
  expect(selected.pagination.currentPage).toBe(1)
  expect(selected.data.length).toBeGreaterThan(0)
  expect(selected.data.every((product: { carProId: string }) => product.carProId === selectedIds[0])).toBe(true)

  await sale.getByRole('button', { name: /^General\b/ }).click()
  await sale.getByRole('button', { name: 'Página siguiente' }).click()
  await expect(sale.getByRole('button', { name: 'Página 2', exact: true })).toHaveAttribute('aria-current', 'page')
  const searchResponse = readPage(1)
  const searchTerm = `Producto semilla ${seed.run}`
  await search.fill(searchTerm)
  const filtered = await searchResponse
  expect(filtered.request().postDataJSON().variables.search).toBe(searchTerm)
  expect((await filtered.json()).data.productFoodsAll.pagination.totalRecords).toBe(1)
  await expect(sale.getByText(`Producto semilla ${seed.run}`, { exact: true })).toBeVisible()
})
