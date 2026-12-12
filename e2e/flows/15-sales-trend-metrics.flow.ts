import { expect, test } from '@playwright/test'

import { login } from './support/api'
import { createPaidSale } from './support/sale'
import { readSeed } from './support/seed'
import { loginWithPassword } from './support/ui'

/**
 * Esqueleto: tendencia financiera con métricas por grupos (Parte C).
 * El orquestador lo completa cuando el backend de métricas esté disponible
 * (getDashboardMetricCatalog, getDashboardSalesTrend(metrics), getDashboardProfitability).
 *
 * Siembra por API (support/sale.ts): ventas pagadas reales en el comercio A.
 *
 * LIMITACIÓN DE LA SIEMBRA: `createPaidSale` crea el producto con `ProPrice` pero
 * SIN costo (`updateProductFoods` se llama sin campo de costo en este soporte) y
 * el `stock_history.unitCostMinor` no se escribe por venta. Por eso estas ventas
 * dan ingreso y pedidos, pero utilidad bruta/margen quedan «no determinables» y
 * la tabla de rentabilidad las marca «Costo incompleto». Para probar utilidad con
 * costo conocido falta un soporte que cree el producto con costo (o una compra
 * recibida que fije el costo) antes de vender; hay un `test.fixme` por cada caso.
 */
const seed = readSeed()
const TAG = 'TM'

test.describe.serial('Tendencia de ventas: métricas financieras', () => {
  test.beforeAll(async () => {
    const token = await login(seed.ownerA.email)
    // Dos ventas de importe distinto para tener más de un punto con cifras.
    await createPaidSale(token, seed.ownerA.store, { run: seed.run, tag: `${TAG}1`, price: 12000, quantity: 2, productName: `Arepa ${TAG} ${seed.run}` })
    await createPaidSale(token, seed.ownerA.store, { run: seed.run, tag: `${TAG}2`, price: 8000, quantity: 1, productName: `Empanada ${TAG} ${seed.run}` })
  })

  test('vista por defecto: ventas netas, sin cambios para quien no toca nada', async ({ page }) => {
    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/inventory')
    await expect(page.getByRole('heading', { name: 'Tendencia de ventas' })).toBeVisible()
    // TODO(orquestador): con el backend listo, el panel «Métricas financieras» parte con «Ventas netas» activa.
    await expect(page.getByRole('region', { name: 'Métricas financieras' })).toBeVisible()
    await expect(page.getByRole('button', { name: /Ventas netas/ }).last()).toHaveAttribute('aria-pressed', 'true')
  })

  test('seleccionar métricas de otra unidad dibuja una gráfica por familia', async ({ page }) => {
    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/inventory')
    const panel = page.getByRole('region', { name: 'Métricas financieras' })
    await panel.getByRole('button', { name: 'Pedidos' }).click()
    await expect(panel.getByRole('group', { name: /Gráfica de (dinero|cantidades)/ })).toHaveCount(2)
    // TODO(orquestador): verificar valores del tooltip contra las ventas sembradas (24.000 + 8.000 brutos).
  })

  test('la selección persiste por comercio y usuario tras recargar', async ({ page }) => {
    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/inventory')
    const panel = page.getByRole('region', { name: 'Métricas financieras' })
    await panel.getByRole('button', { name: 'Pedidos' }).click()
    await page.reload()
    await expect(page.getByRole('region', { name: 'Métricas financieras' }).getByRole('button', { name: 'Pedidos' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('sin costo conocido: información insuficiente en vez de cero', async ({ page }) => {
    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/inventory')
    const panel = page.getByRole('region', { name: 'Métricas financieras' })
    await panel.getByRole('button', { name: 'Utilidad bruta' }).click()
    // Las ventas sembradas no tienen costo: no puede haber una utilidad inventada.
    await expect(panel.getByText(/unidades vendidas sin costo/)).toBeVisible()
    const chip = panel.getByRole('button', { name: /Utilidad bruta/ })
    await expect(chip).toContainText('—')
  })

  test('rentabilidad por producto: «Costo incompleto» y paginación', async ({ page }) => {
    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/inventory')
    const table = page.getByRole('region', { name: 'Rentabilidad por producto y categoría' })
    await expect(table.getByText('Costo incompleto').first()).toBeVisible()
    await table.getByRole('button', { name: 'Por categoría' }).click()
    await expect(table.getByRole('button', { name: 'Por categoría' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('utilidad y margen con costo conocido: la tabla calcula con el costo congelado', async ({ page }) => {
    const token = await login(seed.ownerA.email)
    const name = `Pan con costo ${TAG} ${seed.run}`
    // Vende 2 a 12.000 con costo 5.000: ingreso 24.000, costo 10.000, utilidad 14.000, margen 58,33 %.
    await createPaidSale(token, seed.ownerA.store, { run: seed.run, tag: `${TAG}3`, price: 12000, quantity: 2, productName: name, unitCost: '5000.00' })
    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/inventory')
    const row = page.getByRole('region', { name: 'Rentabilidad por producto y categoría' }).getByRole('row').filter({ hasText: name })
    await expect(row).toBeVisible()
    await expect(row).toContainText(/14\.000/)
    await expect(row).toContainText(/58,33/)
    await expect(row.getByText('Costo incompleto')).toHaveCount(0)
    await expect(row.getByText('Bajo el costo')).toHaveCount(0)
  })

  test('venta bajo el costo: etiqueta «Bajo el costo»', async ({ page }) => {
    const token = await login(seed.ownerA.email)
    const name = `Pan bajo costo ${TAG} ${seed.run}`
    await createPaidSale(token, seed.ownerA.store, { run: seed.run, tag: `${TAG}4`, price: 3000, quantity: 1, productName: name, unitCost: '5000.00' })
    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/inventory')
    const row = page.getByRole('region', { name: 'Rentabilidad por producto y categoría' }).getByRole('row').filter({ hasText: name })
    await expect(row).toBeVisible()
    await expect(row.getByText('Bajo el costo')).toBeVisible()
    // Utilidad −$ 2.000 (signo menos tipográfico), margen −66,67 %, markup −40,00 %: venta 3.000 contra costo 5.000.
    await expect(row).toContainText(/[−-]\$\s?2\.000,00/)
    await expect(row).toContainText(/[−-]66,67 %/)
    await expect(row).toContainText(/[−-]40,00 %/)
    await page.screenshot({ path: test.info().outputPath('rentabilidad-bajo-costo.png') })
  })
})
