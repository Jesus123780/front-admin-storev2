import { expect, test } from '@playwright/test'
import { gql, login } from './support/api'
import { readSeed } from './support/seed'
import { loginWithPassword } from './support/ui'

const seed = readSeed()
test('catálogo por proveedor, compra directa y anticipo recorren UI, API y contabilidad', async ({ page }) => {
  test.setTimeout(240000)
  const owner = seed.ownerA
  const token = await login(owner.email)
  const supplier = await gql<{ createThirdParty: { success: boolean, thirdParty: { id: string } } }>(
    'mutation($input:ThirdPartyInput!,$profile:ThirdPartyTaxFlagsInput){ createThirdParty(input:$input,profile:$profile){ success thirdParty { id } } }',
    { input: { kind: 'JURIDICA', docType: 'NIT', docNumber: '800197268', name: `Proveedor ${seed.run}`, isSupplier: true, isCustomer: false }, profile: { vatResponsible: true } }, token, owner.store)
  expect(supplier.createThirdParty.success).toBe(true)
  const thirdPartyId = supplier.createThirdParty.thirdParty.id
  const created = await gql<{ updateProductFoods: { success: boolean, data: { pId: string } } }>(
    'mutation($input:InputProductFood){ updateProductFoods(input:$input){ success data { pId } } }',
    { input: { idStore: owner.store, pName: `Arroz ${seed.run}`, ProPrice: 1000, ProDescuento: 0, ValueDelivery: 0, ProDescription: 'Compra E2E', manageStock: true, stock: 0, pState: 1, sTateLogistic: 1, ProStar: 0, ProHeight: 0, ProWeight: '0', ProOutstanding: 0, ProDelivery: 0 } }, token, owner.store)
  expect(created.updateProductFoods.success).toBe(true)
  const productId = created.updateProductFoods.data.pId
  await loginWithPassword(page, owner.email, seed.password)
  await page.goto('/suppliers')
  const supplierRow = page.getByRole('row').filter({ hasText: `Proveedor ${seed.run}` })
  await supplierRow.getByRole('button', { name: 'Productos', exact: true }).click()
  await page.getByLabel('Producto', { exact: true }).selectOption(productId)
  await page.getByLabel('Referencia del proveedor').fill('AR-12')
  await page.getByLabel('Presentación de compra').fill('Caja')
  await page.getByLabel('Unidades por presentación').fill('12')
  await page.getByRole('button', { name: 'Guardar relación' }).click()
  await expect(page.getByRole('cell', { name: 'AR-12', exact: true })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('proveedor-productos-desktop.png') })
  await page.setViewportSize({ width: 375, height: 812 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: test.info().outputPath('proveedor-productos-mobile.png') })
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/purchases/invoices')
  await page.getByRole('button', { name: 'Registrar factura', exact: true }).click()
  await page.getByLabel('Flujo de compra').selectOption('DIRECT')
  await page.getByLabel('Proveedor*', { exact: true }).selectOption(thirdPartyId)
  await page.getByLabel('Número*', { exact: true }).fill('E2E-1')
  await page.getByLabel('Fecha de emisión*', { exact: true }).fill(new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Bogota' }))
  await page.getByLabel('Agregar producto a compra directa').selectOption(`PRODUCT:${productId}`)
  await page.getByLabel(new RegExp(`Precio de Arroz ${seed.run}`)).fill('100')
  await page.getByLabel(new RegExp(`Impuesto de Arroz ${seed.run}`)).selectOption('IVA_19')
  await page.screenshot({ path: test.info().outputPath('compra-directa-desktop.png') })
  await page.getByRole('button', { name: 'Registrar factura', exact: true }).last().click()
  await expect(page.getByText('E2E-1', { exact: true })).toBeVisible()
  const paid = await gql<{ paySupplier: { success: boolean, payment: { id: string, number: number } } }>('mutation($input:SupplierPaymentInput!,$key:String!){ paySupplier(input:$input,idempotencyKey:$key){ success payment { id number } } }', { key: `adv-${seed.run}`, input: { thirdPartyId, method: 'BANK', amount: '100' } }, token, owner.store)
  expect(paid.paySupplier.success).toBe(true)
  await page.goto('/purchases/payables')
  await page.getByRole('button', { name: `#${paid.paySupplier.payment.number}`, exact: true }).click()
  await page.getByRole('button', { name: 'Aplicar anticipo', exact: true }).click()
  await page.getByLabel('Aplicar a factura 1').fill('10')
  await page.getByRole('button', { name: 'Aplicar anticipo', exact: true }).click()
  const result = await gql<{ supplierPayables: { items: Array<{ thirdPartyId: string, advances: string, reconciled: boolean }> } }>('{ supplierPayables { items { thirdPartyId advances reconciled } } }', {}, token, owner.store)
  expect(result.supplierPayables.items.find(item => item.thirdPartyId === thirdPartyId)).toMatchObject({ advances: '90.00', reconciled: true })
})
