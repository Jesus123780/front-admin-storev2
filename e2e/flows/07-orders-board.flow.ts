import {
 expect, type Page,test 
} from '@playwright/test'

import { gql, login } from './support/api'
import { readSeed } from './support/seed'
import { loginWithPassword, storeSwitcher } from './support/ui'

/**
 * Orders V2 end to end on the isolated stack (real backend + fresh SQLite):
 * a sale is created through the same public GraphQL use cases the POS uses
 * (product → cash register → cash session → registerSalesStore with payment),
 * then the board, the table, the detail, a move and its persistence are checked
 * in the browser. Nothing is inserted in the database directly.
 */
const seed = readSeed()
const PRICE = 7000
let saleCode = ''

const sell = async (token: string, store: string): Promise<string> => {
  const run = seed.run
  const product = await gql<{ updateProductFoods: { success: boolean, message: string, data: { pId: string } | null } }>(
    'mutation($input: InputProductFood){ updateProductFoods(input:$input){ success message data { pId } } }',
    { input: { idStore: store, pName: `Arepa ${run}`, pCode: `AR-${run}`, ProPrice: PRICE, ProDescuento: 0, ValueDelivery: 0, ProDescription: 'E2E', manageStock: true, stock: 100, pState: 1, sTateLogistic: 1, ProStar: 0, ProHeight: 0, ProWeight: '0', ProOutstanding: 0, ProDelivery: 0 } },
    token, store
  )
  if (!product.updateProductFoods.success || !product.updateProductFoods.data) {throw new Error(`product: ${product.updateProductFoods.message}`)}
  const pId = product.updateProductFoods.data.pId

  const methods = await gql<{ getFinancialPaymentMethods: Array<{ payId: string, financialKind: string }> }>(
    '{ getFinancialPaymentMethods { payId financialKind } }', {}, token, store)
  const cash = methods.getFinancialPaymentMethods.find(m => m.financialKind === 'CASH')
  if (!cash) {throw new Error('no CASH payment method')}

  const register = await gql<{ saveCashRegister: { id: string } }>(
    'mutation($input:CashRegisterInput!){ saveCashRegister(input:$input){ id } }',
    { input: { code: `CAJA-${run}`, name: 'Caja E2E', defaultFloat: '100000.00', minimumFloat: '50000.00', closingTolerance: '0.00', blindCountRequired: false, active: true } },
    token, store)
  const session = await gql<{ openCashSession: { id: string } }>(
    'mutation($input:OpenCashSessionInput!){ openCashSession(input:$input){ id } }',
    { input: { registerId: register.saveCashRegister.id, details: [{ denominationMinor: '5000000', quantity: 2 }], source: 'TREASURY', reference: 'Fondo E2E', idempotencyKey: `open-${run}`, selectedPaymentMethodIds: [cash.payId] } },
    token, store)

  const code = `T-E2E${run.slice(-5).toUpperCase()}`
  const total = PRICE.toFixed(2)
  const sale = await gql<{ registerSalesStore: { success: boolean, message: string } }>(
    `mutation($input:[IShoppingCart],$pCodeRef:String,$shoppingCartRefCode:String,$payId:ID,$cashSessionId:ID,$change:Float,$valueDelivery:Float,$totalProductsPrice:Float,$paymentInput:SalePaymentInput){
      registerSalesStore(input:$input,pCodeRef:$pCodeRef,shoppingCartRefCode:$shoppingCartRefCode,payId:$payId,cashSessionId:$cashSessionId,change:$change,valueDelivery:$valueDelivery,totalProductsPrice:$totalProductsPrice,paymentInput:$paymentInput){ success message } }`,
    {
      input: [{ pId, shoppingCartRefCode: `C-${code}`, refCodePid: `R-${code}`, cantProducts: 2, comments: '', dataExtra: [], dataOptional: [] }],
      pCodeRef: code, shoppingCartRefCode: `C-${code}`, payId: cash.payId, cashSessionId: session.openCashSession.id,
      change: 0, valueDelivery: 0, totalProductsPrice: PRICE * 2,
      paymentInput: { methodId: cash.payId, amountApplied: (PRICE * 2).toFixed(2), cashTendered: (PRICE * 2).toFixed(2), expectedChange: '0.00', idempotencyKey: `pay-${code}`, confirmed: true }
    },
    token, store)
  if (!sale.registerSalesStore.success) {throw new Error(`sale: ${sale.registerSalesStore.message} (${total})`)}

  return code
}

const column = (page: Page, title: string) => page.getByRole('region', { name: new RegExp(`^${title}, \\d+ elementos$`) })

test.describe.serial('Pedidos V2 — tablero, tabla y detalle', () => {
  test.beforeAll(async () => {
    const token = await login(seed.ownerA.email)
    saleCode = await sell(token, seed.ownerA.store)
  })

  test('la venta creada aparece en CONCLUIDA con su importe y productos', async ({ page }) => {
    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.goto('/orders')
    const concluded = column(page, 'CONCLUIDA')
    await expect(concluded.getByRole('button', { name: `Ver detalle de la orden ${saleCode}` })).toBeVisible()
    await expect(concluded).toContainText('$ 14.000')
    await expect(concluded).toContainText('2 productos')
    await expect(page.getByRole('list', { name: 'Resumen de órdenes' })).toContainText('1 concluida')
    await page.screenshot({ path: 'test-results/orders-board-1440.png', fullPage: false })
  })

  test('«Mover a…» solo ofrece destinos permitidos y el movimiento persiste', async ({ page }) => {
    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.goto('/orders')
    await page.getByRole('button', { name: `Acciones de la orden ${saleCode}` }).click()
    const menu = page.getByRole('menu', { name: `Acciones de la orden ${saleCode}` })
    await expect(menu.getByRole('menuitem', { name: /Mover a DEVUELTAS/ })).toHaveCount(0)
    await menu.getByRole('menuitem', { name: 'Mover a ESPERA' }).click()
    await expect(column(page, 'ESPERA').getByRole('button', { name: `Ver detalle de la orden ${saleCode}` })).toBeVisible()
    await page.reload()
    await expect(column(page, 'ESPERA').getByRole('button', { name: `Ver detalle de la orden ${saleCode}` })).toBeVisible()
    await expect(page.getByRole('list', { name: 'Resumen de órdenes' })).toContainText('1 por gestionar')
  })

  test('la tabla usa el mismo estado que el tablero', async ({ page }) => {
    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.goto('/orders')
    await page.getByRole('button', { name: 'Lista' }).click()
    const row = page.getByRole('row', { name: new RegExp(saleCode) })
    await expect(row).toContainText('ESPERA')
    await expect(row).toContainText('Pagada')
    await expect(row).toContainText('$ 14.000')
    await expect(row).toContainText('2')
  })

  test('deep link abre el detalle y Cerrar limpia la URL', async ({ page }) => {
    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.goto(`/orders?sale=${saleCode}`)
    await expect(page.getByRole('button', { name: 'Cerrar detalle' })).toBeVisible()
    await expect(page.getByText(`#${saleCode}`).first()).toBeVisible()
    await page.getByRole('button', { name: 'Cerrar detalle' }).click()
    await expect(page).not.toHaveURL(/sale=T-/)
  })

  test('empleada CAJA sin orders:update: ve la orden pero no puede moverla; otra tienda no la ve', async ({ page }) => {
    await loginWithPassword(page, seed.ownerB.email, seed.password)
    const goToStore = async (storeName: string) => {
      if ((await storeSwitcher.current(page).textContent())?.includes(storeName)) { return }
      await storeSwitcher.open(page)
      await storeSwitcher.group(page, 'Esta cuenta').getByRole('option', { name: new RegExp(storeName) }).click()
      await page.waitForLoadState('load')
      await expect(storeSwitcher.current(page)).toContainText(storeName)
    }
    const saleButton = () => page.getByRole('button', { name: `Ver detalle de la orden ${saleCode}` })

    // Her own store (B): the order of store A must not appear.
    await goToStore(seed.ownerB.storeName)
    await page.goto('/orders')
    await expect(page.getByRole('list', { name: 'Resumen de órdenes' })).toBeVisible()
    await expect(saleButton()).toHaveCount(0)

    // Store A with role CAJA (orders: read, create): read-only board.
    await goToStore(seed.ownerA.storeName)
    await page.goto('/orders')
    await expect(saleButton()).toBeVisible()
    await expect(page.getByText('Vista de solo lectura: tu rol no permite mover órdenes.')).toBeVisible()
    await expect(page.getByRole('button', { name: `Mover tarjeta ${saleCode}` })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Reordenar columna/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Configurar estados y flujo' })).toHaveCount(0)
    await page.getByRole('button', { name: `Acciones de la orden ${saleCode}` }).click()
    await expect(page.getByRole('menuitem', { name: /^Mover a/ })).toHaveCount(0)
    await expect(page.getByRole('menuitem', { name: 'Abrir detalle' })).toBeVisible()
    await page.keyboard.press('Escape')

    // Back to store B in the same session: no order of store A survives in the cache.
    await goToStore(seed.ownerB.storeName)
    await page.goto('/orders')
    await expect(page.getByRole('list', { name: 'Resumen de órdenes' })).toBeVisible()
    await expect(saleButton()).toHaveCount(0)
  })

  for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }, { width: 1024, height: 768 }, { width: 768, height: 1024 }, { width: 390, height: 844 }]) {
    test(`responsive ${viewport.width}px: sin scroll horizontal de página`, async ({ page }) => {
      await page.setViewportSize(viewport)
      await loginWithPassword(page, seed.ownerA.email, seed.password)
      await page.goto('/orders')
      await expect(column(page, 'ESPERA')).toBeVisible()
      const { overflow, offenders } = await page.evaluate(() => {
        const width = document.documentElement.clientWidth
        const offenders = [...document.querySelectorAll<HTMLElement>('body *')]
          .map(el => ({ el, right: el.getBoundingClientRect().right }))
          .filter(x => x.right > width + 1)
          .sort((a, b) => b.right - a.right)
          .slice(0, 6)
          .map(({ el, right }) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)} r=${Math.round(right)} pos=${getComputedStyle(el).position} parent=${String(el.parentElement?.className).slice(0, 40)}`)
        return { overflow: document.documentElement.scrollWidth - width, offenders }
      })
      await page.screenshot({ path: `test-results/orders-board-${viewport.width}.png` })
      // Control: the same shell on another route, to tell module overflow from app-shell overflow.
      await page.goto('/management')
      await page.waitForLoadState('networkidle')
      const shellOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(overflow - Math.max(0, shellOverflow), `orders=${overflow} shell=${shellOverflow}\n${offenders.join('\n')}`).toBeLessThanOrEqual(1)
    })
  }
})
