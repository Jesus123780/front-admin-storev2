import { expect, test } from '@playwright/test'

import { readSeed } from './support/seed'

const seed = readSeed()

test('una persona sin cuenta abre su invitación, crea su contraseña y entra al comercio', async ({ page }) => {
  await page.goto(seed.lia.invitationPath)
  await expect(page.getByRole('heading', { name: `Únete a ${seed.ownerA.storeName}` })).toBeVisible()
  await expect(page.getByText('CAJA')).toBeVisible()

  await page.locator('input[name="name"]').fill('Lía Pérez')
  await page.locator('input[name="password"]').fill(seed.password)
  await page.locator('input[name="confirm"]').fill(seed.password)
  await page.getByRole('button', { name: 'Crear cuenta y aceptar' }).click()

  await page.waitForURL(/\/dashboard/, { timeout: 120_000 })
})

test('el mismo enlace ya no sirve después de aceptarlo', async ({ browser }) => {
  const page = await (await browser.newContext()).newPage()
  await page.goto(seed.lia.invitationPath)
  await expect(page.getByRole('heading', { name: 'Invitación ya utilizada' })).toBeVisible()
})
