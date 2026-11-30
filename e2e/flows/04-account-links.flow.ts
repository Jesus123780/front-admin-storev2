import { expect, test } from '@playwright/test'

import { readSeed } from './support/seed'
import { loginWithPassword, storeSwitcher } from './support/ui'

const seed = readSeed()

test('una empleada vincula su otra cuenta (dueña) y cambia a su comercio desde el selector', async ({ page }) => {
  // Lía creó su contraseña en el flujo 02; es empleada de Tienda A.
  await loginWithPassword(page, seed.lia.email, seed.password)

  await page.goto('/account/links')
  await expect(page.getByRole('heading', { name: 'Cuentas vinculadas' })).toBeVisible()
  await page.locator('input[name="link-email"]').fill(seed.ownerB.email)
  await page.locator('input[name="link-password"]').fill(seed.password)
  await page.getByRole('button', { name: 'Vincular con correo y contraseña' }).click()
  await expect(page.getByText(`Cuenta ${seed.ownerB.email} vinculada`)).toBeVisible()
  await expect(page.getByText(/vence el/)).toBeVisible()

  await page.goto('/dashboard')
  await expect(storeSwitcher.current(page)).toContainText(seed.ownerA.storeName)
  await storeSwitcher.open(page)
  const linked = storeSwitcher.group(page, seed.ownerB.email)
  await expect(linked).toBeVisible()

  // Recién vinculada: no pide confirmar de nuevo; entra como la cuenta dueña.
  await linked.getByRole('option', { name: new RegExp(seed.ownerB.storeName) }).click()
  await page.waitForURL(/\/dashboard/)
  await expect(storeSwitcher.current(page)).toContainText(seed.ownerB.storeName)
  await storeSwitcher.open(page)
  await expect(storeSwitcher.group(page, 'Esta cuenta').getByRole('option', { name: new RegExp(seed.ownerB.storeName) })).toBeVisible()
})
