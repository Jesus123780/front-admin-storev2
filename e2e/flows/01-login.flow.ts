import { expect, test } from '@playwright/test'

import { readSeed } from './support/seed'
import { loginWithPassword } from './support/ui'

const seed = readSeed()

test('la dueña inicia sesión con contraseña, entra a su comercio y la sesión sobrevive a recargar', async ({ page, context }) => {
  await loginWithPassword(page, seed.ownerA.email, seed.password)
  await expect(page).toHaveURL(/\/dashboard/)

  // Abierto por http: las cookies de sesión NO deben ser solo-HTTPS (si lo fueran, el navegador las descartaría).
  const cookies = await context.cookies()
  const session = cookies.find(cookie => cookie.name === 'session')
  expect(session, 'cookie de sesión guardada').toBeTruthy()
  expect(session?.secure).toBe(false)
  expect(cookies.find(cookie => cookie.name === 'restaurant')?.value).toContain(seed.ownerA.store)

  await page.reload()
  await expect(page).not.toHaveURL(/\/login/)
})

test('una contraseña incorrecta muestra un error y no entra', async ({ page }) => {
  await page.goto('/login/password')
  await page.locator('input[name="email"]').fill(seed.ownerA.email)
  await page.locator('input[name="password"]').fill('no-es-la-clave')
  await page.getByRole('button', { name: 'Ingresar' }).click()
  await expect(page.getByRole('alert').filter({ hasText: /incorrect/i })).toBeVisible()
  await expect(page).toHaveURL(/\/login\/password/)
})
