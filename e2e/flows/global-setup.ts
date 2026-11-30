import { acceptWithSession, createRole, createStore, invite, login, PASSWORD, register } from './support/api'
import { type Seed, writeSeed } from './support/seed'

/**
 * Seeds the isolated backend through its public API (never the database):
 *  - Dueña A owns "Tienda A"; Dueña B owns "Tienda B" and is also an
 *    employee (role CAJA) of Tienda A;
 *  - Lía has a pending invitation to Tienda A and no account yet (accepted
 *    from the browser in a flow).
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

  const roleCaja = await createRole(tokenA, ownerA.store, 'CAJA', { orders: ['read', 'create'], products: ['read'] })

  // Dueña B also works in Tienda A (two stores, same account).
  await acceptWithSession(tokenB, await invite(tokenA, ownerA.store, ownerB.name, ownerB.email, roleCaja))

  const lia = { name: 'Lía', email: `lia-${run}@e2e.test`, invitationPath: '' }
  lia.invitationPath = await invite(tokenA, ownerA.store, lia.name, lia.email, roleCaja)

  const seed: Seed = { run, password: PASSWORD, ownerA, ownerB, roleCaja, lia }
  writeSeed(seed)
}
