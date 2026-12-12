import { gql } from './api'

/**
 * Creates a paid sale through the same public GraphQL use cases the POS uses
 * (product → cash register → cash session → registerSalesStore with payment).
 * `tag` keeps product, register and sale codes unique per flow.
 */
export const createPaidSale = async (
  token: string,
  store: string,
  options: { run: string, tag: string, price: number, quantity?: number, productName: string, unitCost?: string }
): Promise<string> => (await createPaidSaleDetailed(token, store, options)).code

/** Same as createPaidSale; also returns the open cash session (refunds and cancellations need it). */
export const createPaidSaleDetailed = async (
  token: string,
  store: string,
  { run, tag, price, quantity = 1, productName, unitCost }: { run: string, tag: string, price: number, quantity?: number, productName: string, unitCost?: string }
): Promise<{ code: string, sessionId: string }> => {
  const product = await gql<{ updateProductFoods: { success: boolean, message: string, data: { pId: string } | null } }>(
    'mutation($input: InputProductFood){ updateProductFoods(input:$input){ success message data { pId } } }',
    { input: { idStore: store, pName: productName, ProPrice: price, ProDescuento: 0, ValueDelivery: 0, ProDescription: 'E2E', manageStock: true, stock: 100, pState: 1, sTateLogistic: 1, ProStar: 0, ProHeight: 0, ProWeight: '0', ProOutstanding: 0, ProDelivery: 0 } },
    token, store
  )
  if (!product.updateProductFoods.success || !product.updateProductFoods.data) {throw new Error(`product: ${product.updateProductFoods.message}`)}
  const pId = product.updateProductFoods.data.pId

  // Costo conocido: se valora el stock inicial del producto (apertura valorada) antes de vender.
  if (unitCost) {
    const opening = await gql<{ openInventoryValuation: { success: boolean, message: string | null } }>(
      'mutation($key:String!,$lines:[InventoryOpeningLineInput!]!){ openInventoryValuation(idempotencyKey:$key, lines:$lines){ success message } }',
      { key: `open-cost-${tag}-${run}`, lines: [{ unitType: 'PRODUCT', unitId: pId, unitCost }] }, token, store)
    if (!opening.openInventoryValuation.success) {throw new Error(`opening: ${opening.openInventoryValuation.message}`)}
  }

  const methods = await gql<{ getFinancialPaymentMethods: Array<{ payId: string, financialKind: string }> }>(
    '{ getFinancialPaymentMethods { payId financialKind } }', {}, token, store)
  const cash = methods.getFinancialPaymentMethods.find(m => m.financialKind === 'CASH')
  if (!cash) {throw new Error('no CASH payment method')}

  const register = await gql<{ saveCashRegister: { id: string } }>(
    'mutation($input:CashRegisterInput!){ saveCashRegister(input:$input){ id } }',
    { input: { code: `${tag}-CAJA-${run}`, name: `Caja ${tag}`, defaultFloat: '100000.00', minimumFloat: '50000.00', closingTolerance: '0.00', blindCountRequired: false, active: true } },
    token, store)
  const session = await gql<{ openCashSession: { id: string } }>(
    'mutation($input:OpenCashSessionInput!){ openCashSession(input:$input){ id } }',
    { input: { registerId: register.saveCashRegister.id, details: [{ denominationMinor: '5000000', quantity: 2 }], source: 'TREASURY', reference: `Fondo ${tag}`, idempotencyKey: `open-${tag}-${run}`, selectedPaymentMethodIds: [cash.payId] } },
    token, store)

  const code = `T-${tag}${run.slice(-5).toUpperCase()}`
  const amount = price * quantity
  const sale = await gql<{ registerSalesStore: { success: boolean, message: string } }>(
    `mutation($input:[IShoppingCart],$pCodeRef:String,$shoppingCartRefCode:String,$payId:ID,$cashSessionId:ID,$change:Float,$valueDelivery:Float,$totalProductsPrice:Float,$paymentInput:SalePaymentInput){
      registerSalesStore(input:$input,pCodeRef:$pCodeRef,shoppingCartRefCode:$shoppingCartRefCode,payId:$payId,cashSessionId:$cashSessionId,change:$change,valueDelivery:$valueDelivery,totalProductsPrice:$totalProductsPrice,paymentInput:$paymentInput){ success message } }`,
    {
      input: [{ pId, shoppingCartRefCode: `C-${code}`, refCodePid: `R-${code}`, cantProducts: quantity, comments: '', dataExtra: [], dataOptional: [] }],
      pCodeRef: code, shoppingCartRefCode: `C-${code}`, payId: cash.payId, cashSessionId: session.openCashSession.id,
      change: 0, valueDelivery: 0, totalProductsPrice: amount,
      paymentInput: { methodId: cash.payId, amountApplied: amount.toFixed(2), cashTendered: amount.toFixed(2), expectedChange: '0.00', idempotencyKey: `pay-${code}`, confirmed: true }
    },
    token, store)
  if (!sale.registerSalesStore.success) {throw new Error(`sale: ${sale.registerSalesStore.message}`)}

  return { code, sessionId: session.openCashSession.id }
}
