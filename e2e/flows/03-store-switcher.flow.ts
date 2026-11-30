import { expect, test } from '@playwright/test'

import { readSeed } from './support/seed'
import { loginWithPassword, storeSwitcher } from './support/ui'

const seed = readSeed()

test('con dos comercios en la misma cuenta, el selector "Comercio" cambia entre ellos', async ({ page, context }) => {
  await loginWithPassword(page, seed.ownerB.email, seed.password)
  await expect(storeSwitcher.current(page)).toContainText(seed.ownerB.storeName)

  await storeSwitcher.open(page)
  const thisAccount = storeSwitcher.group(page, 'Esta cuenta')
  await expect(thisAccount.getByRole('option', { name: new RegExp(seed.ownerB.storeName) })).toBeVisible()
  await expect(thisAccount.getByRole('option', { name: new RegExp(seed.ownerA.storeName) })).toBeVisible()

  await thisAccount.getByRole('option', { name: new RegExp(seed.ownerA.storeName) }).click()
  await page.waitForLoadState('load')
  await expect(storeSwitcher.current(page)).toContainText(seed.ownerA.storeName)
  expect((await context.cookies()).find(cookie => cookie.name === 'restaurant')?.value).toContain(seed.ownerA.store)
})
