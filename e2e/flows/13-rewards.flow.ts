import { expect, test } from '@playwright/test'

import {
 createRole, createStore, gql, invite, login, register
} from './support/api'
import { createPaidSaleDetailed } from './support/sale'
import { readSeed } from './support/seed'
import { saveSignedInState, storeSwitcher } from './support/ui'

/**
 * Rewards de punta a punta en el stack aislado (backend real, SQLite nuevo, instalación local):
 * venta → señal SALES posterior al commit → medalla, XP, nivel y desbloqueo;
 * devolución total y anulación → la venta deja de contar (métricas netas), sin quitar la medalla;
 * contabilidad: la venta y la devolución generan asientos y Rewards no escribe ninguno;
 * permisos: rol sin `settings` no ve ni consulta Rewards; un dueño no operador no accede a
 * las operaciones de plataforma; la pantalla no ofrece editor ni campañas.
 * elegibilidad: vender una vez y devolverlo todo deja la medalla como historia y el beneficio en
 * período de gracia (sigue usable); una venta nueva lo restablece. La pausa tras 48 h se cubre en
 * program.sqlite.test.ts con reloj controlado.
 *
 * Los sondeos esperan como máximo 20 s: el barrido durable corre cada 60 s, así que pasar
 * dentro de ese margen demuestra la ruta por evento.
 */
const seed = readSeed()
const OWNER_STATE = '.data/flows-rewards-owner.json'
const CAJA_STATE = '.data/flows-rewards-caja.json'
const EVENT_WINDOW_MS = 20_000
const SHOTS = process.env.E2E_SHOTS_DIR ?? 'test-results-flows/shots'

interface Profile {
  xp: string
  historicalXp: string
  pausedXp: string
  level: { code: string, name: string }
  highest: { code: string }
  achievements: Array<{ code: string, state: string, progress: string | null, backed: boolean | null }>
  features: Array<{ key: string, state: string, graceEndsAt: string | null }>
}
const PROFILE = `{ rewardsProfile {
  xp historicalXp pausedXp level { code name } highest { code }
  achievements { code state progress backed }
  features { key state graceEndsAt }
} }`

const ownerEmail = `duena-r-${seed.run}@e2e.test`
let token = ''
let store = ''
let storeName = ''

const profile = async (): Promise<Profile> => (await gql<{ rewardsProfile: Profile }>(PROFILE, {}, token, store)).rewardsProfile
const achievement = (p: Profile, code: string) => p.achievements.find(a => a.code === code)
const feature = (p: Profile, key: string) => p.features.find(f => f.key === key)
const journal = async () => (await gql<{ journalEntries: Array<{ sourceType: string, sourceId: string, description: string }> }>(
  '{ journalEntries(limit: 200) { sourceType sourceId description } }', {}, token, store)).journalEntries

/** Polls the profile until `check` holds (event path), failing after EVENT_WINDOW_MS. */
const eventually = async (check: (p: Profile) => boolean, label: string): Promise<Profile> => {
  const started = Date.now()
  let last: Profile | null = null
  while (Date.now() - started < EVENT_WINDOW_MS) {
    last = await profile()
    if (check(last)) {return last}
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error(`${label}: no se actualizó en ${EVENT_WINDOW_MS} ms. Último perfil: ${JSON.stringify(last && { xp: last.xp, level: last.level.code, first_steps: achievement(last, 'first_steps'), millionaire: achievement(last, 'millionaire') })}`)
}

const sale = async (tag: string, price: number) => createPaidSaleDetailed(token, store, { run: seed.run, tag, price, productName: `Producto ${tag} ${seed.run}` })

test.describe.serial('Rewards: ventas, devoluciones, anulaciones, contabilidad y permisos', () => {
  test.beforeAll(async ({ browser }, testInfo) => {
    // Dueña y comercio nuevos: los flujos anteriores ya vendieron en Tienda A.
    await register('Dueña R', ownerEmail)
    token = await login(ownerEmail)
    storeName = `Tienda Rewards ${seed.run}`
    store = await createStore(token, storeName)
    await saveSignedInState(browser, testInfo, ownerEmail, seed.password, OWNER_STATE)
    await saveSignedInState(browser, testInfo, seed.ownerB.email, seed.password, CAJA_STATE)
  })

  test('un comercio nuevo empieza en Principiante, sin XP y con WhatsApp bloqueado', async () => {
    const p = await profile()
    expect(p.level.code).toBe('beginner')
    expect(p.xp).toBe('0')
    expect(achievement(p, 'first_sale')?.state).not.toBe('EARNED')
    expect(feature(p, 'whatsapp.access')?.state).toBe('LOCKED')
    const access = await gql<{ rewardsFeatureAccess: { features: Array<{ key: string, state: string }> } }>(
      '{ rewardsFeatureAccess { features { key state } } }', {}, token, store)
    expect(access.rewardsFeatureAccess.features.find(f => f.key === 'employees.invite')?.state).toBe('LOCKED')
  })

  let refunded = { code: '', sessionId: '' }
  let first = { code: '', sessionId: '' }

  test('la primera venta pagada otorga la medalla, 100 XP, Hierro y desbloquea funcionalidades', async () => {
    first = await sale('RW1', 50_000)
    const p = await eventually(x => achievement(x, 'first_sale')?.state === 'EARNED', 'primera venta')
    expect(p.xp).toBe('100')
    expect(p.level.code).toBe('iron')
    // Usable al instante, pero provisional: una sola venta no consolida el beneficio.
    expect(feature(p, 'whatsapp.access')?.state).toBe('PROVISIONAL')
    expect(feature(p, 'employees.invite')?.state).toBe('PROVISIONAL')
    expect(achievement(p, 'first_steps')?.progress).toBe('1')
    expect(achievement(p, 'millionaire')?.progress).toBe('5000000')
  })

  test('una segunda venta suma a los totales reales', async () => {
    refunded = await sale('RW2', 30_000)
    const p = await eventually(x => achievement(x, 'first_steps')?.progress === '2', 'segunda venta')
    expect(achievement(p, 'millionaire')?.progress).toBe('8000000')
    expect(p.xp).toBe('100')
  })

  test('la devolución total resta la venta y su monto, conserva medalla y XP, y queda en contabilidad', async () => {
    const before = await journal()
    const { requestSaleRefund } = await gql<{ requestSaleRefund: { id: string, status: string, amountMinor: string } }>(
      'mutation($input: RequestSaleRefundInput!){ requestSaleRefund(input:$input){ id status amountMinor } }',
      { input: { saleReference: refunded.code, scope: 'FULL_REMAINING', defaultDisposition: 'RESTOCK', cashSessionId: refunded.sessionId, reason: 'E2E devolución total', idempotencyKey: `rw-refund-${seed.run}` } },
      token, store)
    expect(requestSaleRefund.status).toBe('COMPLETED')
    expect(requestSaleRefund.amountMinor).toBe('3000000')

    const p = await eventually(x => achievement(x, 'first_steps')?.progress === '1', 'devolución total')
    expect(achievement(p, 'millionaire')?.progress).toBe('5000000')
    expect(achievement(p, 'first_sale')?.state).toBe('EARNED')
    expect(p.xp).toBe('100')
    // Devolver una de dos ventas no afecta el beneficio: la primera venta lo sigue respaldando.
    expect(feature(p, 'whatsapp.access')?.state).toBe('PROVISIONAL')

    const after = await journal()
    expect(after.filter(e => e.sourceType === 'REFUND_PAYMENT').length).toBe(before.filter(e => e.sourceType === 'REFUND_PAYMENT').length + 1)
    // Las monedas y el XP no son dinero: Rewards nunca escribe en el libro diario.
    expect(after.filter(e => /reward|recompensa|moneda/i.test(`${e.sourceType} ${e.description}`))).toEqual([])
    expect(after.filter(e => e.sourceType === 'SALE_PAYMENT').length).toBeGreaterThanOrEqual(2)
  })

  test('la anulación de una venta pagada la saca de los totales', async () => {
    const cancelled = await sale('RW3', 20_000)
    await eventually(x => achievement(x, 'first_steps')?.progress === '2', 'tercera venta')
    const { requestFullSaleCancellation } = await gql<{ requestFullSaleCancellation: { operationPhase: string | null } }>(
      'mutation($input: RequestFullSaleCancellationInput!){ requestFullSaleCancellation(input:$input){ operationPhase } }',
      { input: { saleReference: cancelled.code, reason: 'E2E anulación', idempotencyKey: `rw-cancel-${seed.run}`, disposition: 'RESTOCK', cashSessionId: cancelled.sessionId } },
      token, store)
    expect(requestFullSaleCancellation).toBeTruthy()
    const p = await eventually(x => achievement(x, 'first_steps')?.progress === '1', 'anulación')
    expect(achievement(p, 'millionaire')?.progress).toBe('5000000')
    expect(p.xp).toBe('100')
  })

  test('vender y devolverlo todo conserva la medalla como historia y deja el beneficio en período de gracia; una venta nueva lo restablece', async () => {
    const { requestSaleRefund } = await gql<{ requestSaleRefund: { status: string } }>(
      'mutation($input: RequestSaleRefundInput!){ requestSaleRefund(input:$input){ status } }',
      { input: { saleReference: first.code, scope: 'FULL_REMAINING', defaultDisposition: 'RESTOCK', cashSessionId: first.sessionId, reason: 'E2E devolución de la única venta', idempotencyKey: `rw-refund-all-${seed.run}` } },
      token, store)
    expect(requestSaleRefund.status).toBe('COMPLETED')
    let p = await eventually(x => feature(x, 'employees.invite')?.state === 'GRACE_PERIOD', 'devolución de todas las ventas')
    expect(achievement(p, 'first_sale')).toMatchObject({ state: 'EARNED', backed: false })
    expect(achievement(p, 'first_steps')?.progress).toBe('0')
    // Sin ventas efectivas el nivel actual vuelve a Principiante; el histórico (Hierro y 100 XP) se conserva.
    expect(p).toMatchObject({ xp: '0', historicalXp: '100', pausedXp: '100', level: { code: 'beginner' }, highest: { code: 'iron' } })
    expect(Date.parse(feature(p, 'employees.invite')?.graceEndsAt ?? '') - Date.now()).toBeGreaterThan(47 * 3_600_000)
    // Durante la gracia la operación sigue disponible en el API (no se bloquea por un error de devolución).
    const role = await createRole(token, store, `GRACIA${seed.run}`.slice(0, 20), { orders: ['read'] })
    expect(await invite(token, store, 'Invitada gracia', `gracia-${seed.run}@e2e.test`, role)).toMatch(/\/invitation\//)

    await sale('RW4', 10_000)
    p = await eventually(x => feature(x, 'employees.invite')?.state === 'PROVISIONAL', 'venta nueva tras devolver todo')
    expect(achievement(p, 'first_sale')?.backed).toBe(true)
    expect(p).toMatchObject({ xp: '100', historicalXp: '100', pausedXp: '0', level: { code: 'iron' } }) // el XP no se duplica
  })

  test('el dueño no operador no accede a operaciones de plataforma', async () => {
    for (const query of ['{ rewardsProgramDraft { version } }', '{ rewardsCampaignOperations { deliveryProvider } }']) {
      await expect(gql(query, {}, token, store)).rejects.toThrow(/GraphQL/)
    }
    await expect(gql('mutation($id: ID!){ activateRewardsCampaign(id:$id){ id } }', { id: 'x' }, token, store)).rejects.toThrow(/GraphQL/)
  })

  test.describe('pantalla del dueño', () => {
    test.use({ storageState: OWNER_STATE })
    test('muestra Hierro y la medalla, sin editor ni campañas', async ({ page }) => {
      await page.goto('/dashboard')
      await expect(storeSwitcher.current(page)).toContainText(storeName)
      await page.goto('/rewards')
      const celebration = page.getByRole('dialog')
      // The celebration appears once the profile loads; acknowledge it so it never shows again.
      if (await celebration.waitFor({ timeout: 8_000 }).then(() => true).catch(() => false)) {
        await page.screenshot({ path: `${SHOTS}/celebracion.png` })
        await celebration.getByRole('button', { name: 'Continuar' }).click()
        await expect(celebration).toHaveCount(0)
      }
      await expect(page.getByRole('region', { name: 'Movimientos de XP' }).getByText('Primera venta', { exact: true })).toBeVisible()
      const movements = page.getByRole('region', { name: 'Movimientos de XP' })
      await movements.scrollIntoViewIfNeeded()
      await movements.screenshot({ path: `${SHOTS}/movimientos-xp.png` })
      // Regression: the label must not collapse into one character per line.
      const label = movements.getByText('Primera venta', { exact: true })
      expect((await label.boundingBox())?.width ?? 0).toBeGreaterThan(120)
      // Challenges grant XP: the merchant sees them but cannot author them (platform only).
      await expect(page.getByRole('button', { name: 'Nuevo reto' })).toHaveCount(0)
      await expect(page.getByText('Aún no hay retos mensuales activos.', { exact: false })).toBeVisible()
      await expect(page.getByText('Hierro').first()).toBeVisible()
      await expect(page.getByText('Primera venta').first()).toBeVisible()
      await expect(page.getByText('Programa de progresión', { exact: true })).toHaveCount(0)
      await expect(page.getByText('Campañas de créditos automáticos')).toHaveCount(0)
      await expect(page.getByText('No tienes acceso a esta sección')).toHaveCount(0)
      await page.screenshot({ path: `${SHOTS}/rewards-dueno.png`, fullPage: true })
    })

    test('el header muestra el nivel del comercio y lleva al progreso', async ({ page }) => {
      await page.goto('/dashboard')
      await expect(storeSwitcher.current(page)).toContainText(storeName)
      const celebration = page.getByRole('dialog')
      if (await celebration.isVisible().catch(() => false)) {
        await page.screenshot({ path: `${SHOTS}/celebracion.png` })
        await celebration.getByRole('button', { name: 'Continuar' }).click()
      }
      const chip = page.getByRole('link', { name: /^Nivel Hierro, 100 XP, faltan 400 XP para Bronce/ })
      await expect(chip).toBeVisible()
      await page.screenshot({ path: `${SHOTS}/header-nivel.png`, clip: { x: 0, y: 0, width: 1280, height: 80 } })
      await chip.click()
      await expect(page).toHaveURL(/\/rewards$/)
    })
  })

  test.describe('rol sin configuración', () => {
    test.use({ storageState: CAJA_STATE })
    test('CAJA no ve Rewards en la interfaz (el API lo cubre la tabla RBAC)', async ({ page }) => {
      await page.goto('/dashboard')
      await storeSwitcher.open(page)
      await storeSwitcher.option(page, new RegExp(seed.ownerA.storeName)).click()
      await expect(storeSwitcher.current(page)).toContainText(seed.ownerA.storeName)
      await page.goto('/rewards')
      await expect(page.getByText('No tienes acceso a esta sección')).toBeVisible()
      // Sin settings.read no se consulta ni se muestra el nivel en el header.
      await expect(page.getByRole('link', { name: /^Nivel / })).toHaveCount(0)
    })
  })
})
