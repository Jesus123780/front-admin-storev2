import {
 acceptWithSession, createRole, createStore, gql, invite, login, PASSWORD, register 
} from './support/api'
import { createPaidSale } from './support/sale'
import { type Seed, writeSeed } from './support/seed'

/**
 * Seeds the isolated backend through its public API (never the database):
 *  - Dueña A owns "Tienda A"; Dueña B owns "Tienda B" and is also an
 *    employee (role CAJA) of Tienda A;
 *  - Lía has a pending invitation to Tienda A and no account yet (accepted
 *    from the browser in a flow).
 * Rewards gates invitations and WhatsApp until the store's first effective sale,
 * so Tienda A records one paid sale first, waits for the unlock (event path) and
 * acknowledges the celebration so it does not cover the screens of other flows.
 */
export default async function globalSetup (): Promise<void> {
  const run = Date.now().toString(36)
  const ownerA = { name: 'Dueña A', email: `duena-a-${run}@e2e.test`, storeName: `Tienda A ${run}`, store: '' }
  const ownerB = { name: 'Dueña B', email: `duena-b-${run}@e2e.test`, storeName: `Tienda B ${run}`, store: '' }

  await register(ownerA.name, ownerA.email)
  await register(ownerB.name, ownerB.email)
  const tokenA = await login(ownerA.email)
  const tokenB = await login(ownerB.email)

  ownerA.store = await createStore(tokenA, ownerA.storeName)
  ownerB.store = await createStore(tokenB, ownerB.storeName)

  await createPaidSale(tokenA, ownerA.store, { run, tag: 'SEED', price: 10_000, productName: `Producto semilla ${run}` })
  await waitForUnlock(tokenA, ownerA.store)

  const roleCaja = await createRole(tokenA, ownerA.store, 'CAJA', { orders: ['read', 'create'], products: ['read'] })

  // Dueña B also works in Tienda A (two stores, same account).
  await acceptWithSession(tokenB, await invite(tokenA, ownerA.store, ownerB.name, ownerB.email, roleCaja))

  const lia = { name: 'Lía', email: `lia-${run}@e2e.test`, invitationPath: '' }
  lia.invitationPath = await invite(tokenA, ownerA.store, lia.name, lia.email, roleCaja)

  const seed: Seed = { run, password: PASSWORD, ownerA, ownerB, roleCaja, lia }
  writeSeed(seed)
}

async function waitForUnlock (token: string, store: string): Promise<void> {
  const started = Date.now()
  while (Date.now() - started < 30_000) {
    const { rewardsFeatureAccess } = await gql<{ rewardsFeatureAccess: { features: Array<{ key: string, state: string }>, notifications: Array<{ id: string }> } }>(
      '{ rewardsFeatureAccess { features { key state } notifications { id } } }', {}, token, store)
    if (rewardsFeatureAccess.features.every(f => f.state === 'UNLOCKED' || f.state === 'PROVISIONAL') && rewardsFeatureAccess.notifications.length) {
      // The other flows test unrelated screens: acknowledge the celebration as the owner would ("Continuar").
      for (const { id } of rewardsFeatureAccess.notifications) {
        await gql('mutation($id: ID!){ acknowledgeRewardsNotification(id:$id) }', { id }, token, store)
      }
      return
    }
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error('Rewards no desbloqueó invitaciones y WhatsApp tras la primera venta')
}
