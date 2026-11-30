import { expect, test } from '@playwright/test'

import { readSeed } from './support/seed'
import { loginWithPassword } from './support/ui'

const seed = readSeed()

test('la dueña transfiere su comercio a una empleada y se queda como CAJA', async ({ page }) => {
  await loginWithPassword(page, seed.ownerA.email, seed.password)
  await page.goto(`/dashboard/tienda/${seed.ownerA.store}`)
  await page.getByRole('button', { name: /Transferir propiedad/ }).click()

  const dialog = page.locator('form', { hasText: '¿Qué pasa al transferir?' })
  await expect(dialog).toBeVisible()
  const [target, keep] = await dialog.locator('select').all()
  const liaOption = target.locator('option', { hasText: 'Lía' })
  await target.selectOption((await liaOption.first().getAttribute('value'))!)
  await keep.selectOption({ label: 'Me quedo como empleado con el rol CAJA' })

  const transfer = dialog.getByRole('button', { name: 'Transferir con mi contraseña' })
  await dialog.locator('input[name="confirm-store-name"]').fill('otro nombre')
  await dialog.locator('input[name="owner-password"]').fill(seed.password)
  await expect(transfer).toBeDisabled()

  await dialog.locator('input[name="confirm-store-name"]').fill(seed.ownerA.storeName)
  await transfer.click()
  await expect(page.getByRole('status')).toContainText('es el nuevo propietario. Sigues en el comercio como empleado.')
})
