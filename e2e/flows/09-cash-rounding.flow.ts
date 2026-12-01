import { expect, test } from '@playwright/test'

import { gql, login } from './support/api'
import { readSeed } from './support/seed'
import { loginWithPassword } from './support/ui'

/**
 * Redondeo de efectivo con consentimiento, de punta a punta en el stack aislado:
 * navegador → POS (aviso, aceptar, cobrar) → registerSalesStore con cashRoundDown →
 * backend real → evidencia del pago, movimiento de caja y contabilidad (cuenta 5395).
 *
 * Precio $10.020 con moneda mínima $50 (política por defecto): se cobra $10.000 y
 * los $20 se registran como redondeo; la venta sigue valiendo $10.020.
 */
const seed = readSeed()
const PRICE = 10020
const TAG = 'RD'

interface Setup { token: string, productName: string, registerLabel: string, sessionId: string, cashName: string }
let setup: Setup

const minorToNumber = (value: string | undefined): number => Number(value ?? '0')

const rounding5395 = async (token: string): Promise<number> => {
  const { trialBalance } = await gql<{ trialBalance: { rows: Array<{ code: string, debit: string }> } }>(
    '{ trialBalance { rows { code debit } } }', {}, token, seed.ownerA.store)
  return minorToNumber(trialBalance.rows.find(r => r.code === '5395')?.debit)
}

test.describe.serial('Redondeo de efectivo', () => {
  test.beforeAll(async () => {
    const token = await login(seed.ownerA.email)
    const store = seed.ownerA.store
    const productName = `Arepa ${TAG} ${seed.run}`

    const product = await gql<{ updateProductFoods: { success: boolean, message: string } }>(
      'mutation($input: InputProductFood){ updateProductFoods(input:$input){ success message } }',
      { input: { idStore: store, pName: productName, ProPrice: PRICE, ProDescuento: 0, ValueDelivery: 0, ProDescription: 'E2E redondeo', manageStock: true, stock: 100, pState: 1, sTateLogistic: 1, ProStar: 0, ProHeight: 0, ProWeight: '0', ProOutstanding: 0, ProDelivery: 0 } },
      token, store)
    if (!product.updateProductFoods.success) throw new Error(`product: ${product.updateProductFoods.message}`)

    const methods = await gql<{ getFinancialPaymentMethods: Array<{ payId: string, name: string, financialKind: string }> }>(
      '{ getFinancialPaymentMethods { payId name financialKind } }', {}, token, store)
    const cash = methods.getFinancialPaymentMethods.find(m => m.financialKind === 'CASH')
    if (!cash) throw new Error('no CASH payment method')

    const code = `${TAG}-CAJA-${seed.run}`
    const register = await gql<{ saveCashRegister: { id: string } }>(
      'mutation($input:CashRegisterInput!){ saveCashRegister(input:$input){ id } }',
      { input: { code, name: `Caja ${TAG}`, defaultFloat: '100000.00', minimumFloat: '50000.00', closingTolerance: '0.00', blindCountRequired: false, active: true } },
      token, store)
    const session = await gql<{ openCashSession: { id: string, roundingUnitMinor: string, roundingRule: string } }>(
      'mutation($input:OpenCashSessionInput!){ openCashSession(input:$input){ id roundingUnitMinor roundingRule } }',
      { input: { registerId: register.saveCashRegister.id, details: [{ denominationMinor: '5000000', quantity: 2 }], source: 'TREASURY', reference: `Fondo ${TAG}`, idempotencyKey: `open-${TAG}-${seed.run}`, selectedPaymentMethodIds: [cash.payId] } },
      token, store)
    // La prueba depende de la política por defecto: moneda mínima $50 y rechazo sin consentimiento.
    expect(session.openCashSession.roundingUnitMinor).toBe('5000')
    expect(session.openCashSession.roundingRule).toBe('REJECT')

    setup = { token, productName, registerLabel: `Caja ${TAG} · ${code}`, sessionId: session.openCashSession.id, cashName: cash.name }
  })

  test('el cajero acepta el redondeo en el POS y backend, caja y contabilidad lo registran', async ({ page }) => {
    const before5395 = await rounding5395(setup.token)

    await loginWithPassword(page, seed.ownerA.email, seed.password)
    await page.getByRole('button', { name: /Crear una venta/ }).click()
    await page.getByRole('button', { name: `Agregar ${setup.productName} al carrito` }).click()
    await page.getByRole('button', { name: 'Cobrar', exact: true }).click()

    // Caja del turno: la sesión abierta por este mismo usuario.
    const cashPanel = page.getByRole('region', { name: 'Caja del punto de venta' })
    await cashPanel.getByLabel('Caja física').selectOption({ label: setup.registerLabel })
    await expect(cashPanel.getByText('Caja abierta · tu sesión')).toBeVisible()

    await page.getByRole('button', { name: `Pagar con ${setup.cashName}` }).click()

    // Sin consentimiento: aviso con la explicación y la venta bloqueada.
    const notice = page.getByRole('alert', { name: 'Redondeo de efectivo' })
    await expect(notice).toContainText('No se puede pagar exacto en efectivo')
    await expect(notice).toContainText(/moneda mínima es \$ ?50/)
    const generate = page.getByRole('button', { name: 'Revisar y generar venta' })
    await expect(generate).toBeDisabled()

    // Acepta → tres líneas; quitar → vuelve el aviso; aceptar de nuevo.
    await notice.getByRole('button', { name: /Redondear a \$ ?10\.000/ }).click()
    const applied = page.getByRole('region', { name: 'Redondeo de efectivo aplicado' })
    await expect(applied).toContainText(/Total de la venta\s*\$ ?10\.020/)
    await expect(applied).toContainText(/Redondeo de efectivo\s*− ?\$ ?20/)
    await expect(applied).toContainText(/A cobrar en efectivo\s*\$ ?10\.000/)
    await applied.getByRole('button', { name: 'Quitar redondeo' }).click()
    await expect(notice).toBeVisible()
    await notice.getByRole('button', { name: /Redondear a/ }).click()
    await expect(applied).toBeVisible()

    // "Pago exacto" usa lo que se cobra ($10.000), no el total de la venta.
    const amounts = page.getByRole('region', { name: 'Importes del cobro' })
    await amounts.getByRole('button', { name: 'Pago exacto' }).click()
    await expect(amounts.getByLabel('Efectivo recibido')).toHaveValue(/10\.000/)

    await page.getByLabel('Confirmo que recibí el pago.').check()
    await expect(generate).toBeEnabled()
    await generate.click()

    const success = page.getByRole('region', { name: '¡Venta registrada!' })
    await expect(success).toBeVisible({ timeout: 60_000 })
    const saleCode = ((await success.locator('strong').filter({ hasText: /^#/ }).first().textContent()) ?? '').replace('#', '').trim()
    expect(saleCode).not.toBe('')

    // Backend: el pago guarda lo aplicado, lo cobrado y el redondeo.
    const { getSalePaymentEvidence: payments } = await gql<{ getSalePaymentEvidence: Array<{ paymentKind: string, amountAppliedMinor: string, settlementAmountMinor: string, roundingDeltaMinor: string, cashTenderedMinor: string | null, cashChangeMinor: string | null }> }>(
      'query($ref:String!){ getSalePaymentEvidence(saleReference:$ref){ paymentKind amountAppliedMinor settlementAmountMinor roundingDeltaMinor cashTenderedMinor cashChangeMinor } }',
      { ref: saleCode }, setup.token, seed.ownerA.store)
    expect(payments).toHaveLength(1)
    expect(payments[0]).toMatchObject({ paymentKind: 'CASH', amountAppliedMinor: '1002000', settlementAmountMinor: '1000000', roundingDeltaMinor: '-2000', cashTenderedMinor: '1000000', cashChangeMinor: '0' })

    // Caja: entra lo cobrado ($10.000), no el total de la venta.
    const { getCashMovements: movements } = await gql<{ getCashMovements: Array<{ type: string, direction: string, amountMinor: string }> }>(
      'query($id:ID!){ getCashMovements(sessionId:$id){ type direction amountMinor } }', { id: setup.sessionId }, setup.token, seed.ownerA.store)
    expect(movements.filter(m => m.type === 'SALE_CASH')).toEqual([{ type: 'SALE_CASH', direction: 'IN', amountMinor: '1000000' }])

    // Contabilidad: los $20 van a 5395 "Redondeo de efectivo".
    expect(await rounding5395(setup.token) - before5395).toBe(20)

    // Conciliación de la caja: sin incidencias ni descuadre entre movimientos y saldo.
    const { getCashSessionReconciliation: recon } = await gql<{ getCashSessionReconciliation: { issues: string[], projectionDriftMinor: string, paymentPostingVerification: string, reconstructedMinor: string } }>(
      'query($id:ID!){ getCashSessionReconciliation(sessionId:$id){ issues projectionDriftMinor paymentPostingVerification reconstructedMinor } }',
      { id: setup.sessionId }, setup.token, seed.ownerA.store)
    expect(recon.issues).toEqual([])
    expect(recon.projectionDriftMinor).toBe('0')
    expect(recon.paymentPostingVerification).toBe('MATCHED')
    // Fondo $100.000 + $10.000 cobrados.
    expect(recon.reconstructedMinor).toBe('11000000')

    // getOneSalesStore marca la venta como redondeada.
    const { getOneSalesStore: one } = await gql<{ getOneSalesStore: { success: boolean, data: { netTotal: number, cashRounding: { applied: boolean, saleTotalMinor: string, collectedMinor: string, roundingMinor: string, message: string | null } | null } } }>(
      'query($ref:String){ getOneSalesStore(pCodeRef:$ref){ success data { netTotal cashRounding { applied saleTotalMinor collectedMinor roundingMinor message } } } }',
      { ref: saleCode }, setup.token, seed.ownerA.store)
    expect(one.success).toBe(true)
    expect(one.data.netTotal).toBe(PRICE)
    expect(one.data.cashRounding).toMatchObject({ applied: true, saleTotalMinor: '1002000', collectedMinor: '1000000', roundingMinor: '-2000' })
    expect(one.data.cashRounding?.message).toContain('Hubo redondeo de efectivo')

    // Detalle de la venta en el front: aviso visible con las tres cifras.
    await page.goto(`/orders/${encodeURIComponent(saleCode)}`)
    const note = page.getByRole('note', { name: 'Redondeo de efectivo' })
    await expect(note).toContainText('Venta con redondeo de efectivo')
    await expect(note).toContainText(/Total de la venta\s*\$ ?10\.020/)
    await expect(note).toContainText(/Cobrado en efectivo\s*\$ ?10\.000/)
  })
})
