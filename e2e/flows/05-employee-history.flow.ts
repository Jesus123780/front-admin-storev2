import { expect, test } from '@playwright/test'

import { readSeed } from './support/seed'
import { loginWithPassword } from './support/ui'

const seed = readSeed()

test('la dueña ve el historial de cambios de sus empleados en frases claras', async ({ page }) => {
  await loginWithPassword(page, seed.ownerA.email, seed.password)
  await page.goto('/management')
  await page.getByRole('button', { name: 'Empleados', exact: true }).click()
  await page.getByRole('button', { name: 'Historial de cambios' }).click()

  const history = page.getByRole('list', { name: 'Historial de cambios' })
  await expect(history).toContainText('Dueña A invitó a Lía como CAJA por correo')
  await expect(history).toContainText('aceptó la invitación con el enlace')
})
