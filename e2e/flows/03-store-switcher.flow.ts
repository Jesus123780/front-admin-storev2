import { expect, test } from '@playwright/test'

import { readSeed } from './support/seed'
import { loginWithPassword, storeSwitcher } from './support/ui'

const seed = readSeed()

test('con dos comercios en la misma cuenta, el selector "Comercio" cambia entre ellos', async ({ page, context }) => {
  await loginWithPassword(page, seed.ownerB.email, seed.password)
  await expect(storeSwitcher.current(page)).toContainText(seed.ownerB.storeName)

  await storeSwitcher.open(page)
  const thisAccount = storeSwitcher.group(page, 'Cuenta actual')
  await expect(thisAccount.getByRole('option', { name: `${seed.ownerB.storeName} Propietario` })).toBeVisible()
  await expect(thisAccount.getByRole('option', { name: `${seed.ownerA.storeName} CAJA` })).toBeVisible()

  await thisAccount.getByRole('option', { name: new RegExp(seed.ownerA.storeName) }).click()
  await page.waitForLoadState('load')
  await expect(storeSwitcher.current(page)).toContainText(seed.ownerA.storeName)
  expect((await context.cookies()).find(cookie => cookie.name === 'restaurant')?.value).toContain(seed.ownerA.store)
})

test('revisa varias invitaciones desde un comercio activo y acepta una sin salir de la lista', async ({ page }) => {
  const base = { __typename: 'MyPendingInvitation', employeeName: seed.ownerB.name, expiresAt: new Date(Date.now() + 86_400_000).toISOString() }
  let pending = [
    { ...base, idStore: 'test-north', eId: 'employee-1', storeName: 'Tienda Norte', roleName: 'Cajero' },
    { ...base, idStore: 'test-south', eId: 'employee-2', storeName: 'Tienda Sur', roleName: 'Gerente' }
  ]
  await page.route('**/graphql', async route => {
    if (route.request().method() !== 'POST') {return await route.continue()}
    const { operationName, variables } = route.request().postDataJSON()
    const origin = route.request().headers().origin ?? new URL(page.url()).origin
    const headers = { 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true' }
    if (operationName === 'myPendingInvitations') {
      return await route.fulfill({ headers, json: { data: { myPendingInvitations: { items: pending, nextPage: null } } } })
    }
    if (operationName === 'acceptMyInvitation') {
      const invitation = pending.find(item => item.idStore === variables.idStore && item.eId === variables.eId)
      if (!invitation) {throw new Error('La invitación de prueba no existe')}
      pending = pending.filter(item => item !== invitation)
      return await route.fulfill({ headers, json: { data: { acceptMyInvitation: { __typename: 'AcceptEmployeeInvitationResult', success: true, idStore: invitation.idStore, storeName: invitation.storeName } } } })
    }
    await route.continue()
  })

  await loginWithPassword(page, seed.ownerB.email, seed.password)
  await storeSwitcher.open(page)
  await storeSwitcher.option(page, 'Invitaciones pendientes 2').click()
  await expect(page).toHaveURL(/\/account\/invitations$/)
  const list = page.getByRole('list', { name: 'Invitaciones pendientes' })
  const north = list.getByRole('listitem').filter({ hasText: 'Tienda Norte' })
  await expect(north).toContainText('Cajero')
  await expect(list.getByRole('listitem').filter({ hasText: 'Tienda Sur' })).toContainText('Gerente')
  await north.getByRole('button', { name: 'Unirme' }).click()
  await expect(list.getByRole('listitem')).toHaveCount(1)
  await expect(list).toContainText('Tienda Sur')
  await expect(storeSwitcher.current(page)).toContainText(seed.ownerB.storeName)
  await storeSwitcher.open(page)
  await expect(storeSwitcher.option(page, 'Invitaciones pendientes 1')).toBeVisible()
})
