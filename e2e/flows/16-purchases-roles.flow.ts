import fs from 'node:fs'
import path from 'node:path'

import { expect, type Page, test } from '@playwright/test'

import {
  acceptWithSession, backendUrl, createRole, gql, invite, login, register
} from './support/api'
import { readSeed } from './support/seed'
import { loginWithPassword } from './support/ui'

/**
 * Proveedores y Compras con roles reales: menú, botones, rutas, servidor y
 * aislamiento entre comercios. Todo sobre la base temporal del flujo.
 */
const seed = readSeed()
const owner = seed.ownerA
const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Bogota' })

type Profile = 'propietario' | 'lectura' | 'operador' | 'sinacceso'
interface Employee { email: string, token: string }
const employees = {} as Record<Exclude<Profile, 'propietario'>, Employee>

interface Raw { data: any, errors?: Array<{ message: string, extensions?: { code?: string } }> }
const raw = async (query: string, variables: Record<string, unknown>, token: string, store: string): Promise<Raw> => {
  const response = await fetch(`${backendUrl()}/graphql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', authorization: `Bearer ${token}`, restaurant: store },
    body: JSON.stringify({ query, variables })
  })
  return await response.json() as Raw
}

const state = {
  ownerToken: '',
  supplierId: '',
  supplierName: '',
  productId: '',
  productName: '',
  productLineCost: '60',
  draftOrder: { id: '', number: 0 },
  approvedOrder: { id: '', number: 0, lineId: '' },
  receipt: { id: '', number: 0, lineId: '' },
  invoice: { id: '', number: 0, lineId: '' },
  payment: { id: '', number: 0 },
  extraProductId: '',
  operatorSupplierId: '',
  operatorLinkId: ''
}

const STATE_FILE = path.resolve(__dirname, '../.data/purchases-roles-state.json')
const issues: string[] = []
let tokensAt = 0
// Playwright reinicia el worker tras un test fallido: el estado se guarda en disco y los tokens (15 min) se renuevan.
test.beforeEach(async () => {
  issues.length = 0
  if (test.info().title.startsWith('prepara')) {
    fs.rmSync(STATE_FILE, { force: true })
    return
  }
  if (!state.supplierId && fs.existsSync(STATE_FILE)) {
    const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) as { state: typeof state, employees: typeof employees, tokensAt: number }
    Object.assign(state, saved.state)
    Object.assign(employees, saved.employees)
    tokensAt = saved.tokensAt
  }
  // El backend limita los inicios de sesión por IP: solo se renuevan tokens vencidos (15 min de vida).
  if (state.supplierId && Date.now() - tokensAt > 10 * 60_000) {
    state.ownerToken = await login(owner.email)
    for (const profile of Object.keys(employees) as Array<keyof typeof employees>) {employees[profile].token = await login(employees[profile].email)}
    tokensAt = Date.now()
    persist()
  }
})
const persist = () => {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true })
  fs.writeFileSync(STATE_FILE, JSON.stringify({ state, employees, tokensAt }))
}
const section = async (profile: string, name: string, body: () => Promise<void>) => {
  try { await body() } catch (error) { issues.push(`${profile} · ${name}: ${String(error).split('\n').slice(0, 3).join(' | ')}`) }
}

const unique = () => `9${Math.floor(10_000_000 + Math.random() * 89_999_999)}`
const supplierInput = (name: string) => ({ kind: 'JURIDICA', docType: 'NIT', docNumber: unique(), name, isSupplier: true, isCustomer: false })
const taxProfile = { vatResponsible: true, incResponsible: false, largeTaxpayer: false, selfWithholder: false, simpleRegime: false, invoicingObligation: true }
const orderInput = (qty: number) => ({ thirdPartyId: state.supplierId, lines: [{ unitType: 'PRODUCT', unitId: state.productId, qty, unitPrice: state.productLineCost }] })
const key = (tag: string) => `${tag}-${seed.run}-${Math.random().toString(36).slice(2, 8)}`

const stockOf = async (id: string) => (await gql<{ productFoodsOne: { stock: number } }>(
  'query($id: ID!){ productFoodsOne(pId:$id){ stock } }', { id }, state.ownerToken, owner.store)).productFoodsOne.stock

const trial = async () => {
  const { trialBalance } = await gql<{ trialBalance: { rows: Array<{ code: string, debit: string, credit: string }> } }>(
    '{ trialBalance { rows { code debit credit } } }', {}, state.ownerToken, owner.store)
  const byCode = (code: string) => {
    const row = trialBalance.rows.find(item => item.code === code)
    return { debit: Number(row?.debit ?? 0), credit: Number(row?.credit ?? 0) }
  }
  return { '1435': byCode('1435'), '220510': byCode('220510'), '2205': byCode('2205'), '240810': byCode('240810') }
}


test('prepara perfiles y datos mínimos con el propietario', async () => {
  test.setTimeout(240_000)
  const token = state.ownerToken = await login(owner.email)

  const roles: Record<Exclude<Profile, 'propietario'>, { name: string, permissions: Record<string, string[]> }> = {
    lectura: { name: 'Solo lectura de compras', permissions: { suppliers: ['read'], purchases: ['read'] } },
    operador: {
      name: 'Operador de compras',
      permissions: { suppliers: ['read', 'create', 'update'], purchases: ['read', 'create', 'update'], products: ['read'], inventory: ['read'] }
    },
    sinacceso: { name: 'Sin acceso a compras', permissions: { orders: ['read'] } }
  }
  for (const [profile, role] of Object.entries(roles) as Array<[Exclude<Profile, 'propietario'>, typeof roles.lectura]>) {
    const email = `${profile}-${seed.run}@e2e.test`
    await register(`Perfil ${profile}`, email)
    const employeeToken = await login(email)
    const idRole = await createRole(token, owner.store, role.name, role.permissions)
    await acceptWithSession(employeeToken, await invite(token, owner.store, `Perfil ${profile}`, email, idRole))
    employees[profile] = { email, token: employeeToken }
  }

  state.supplierName = `Proveedor roles ${seed.run}`
  const supplier = await gql<{ createThirdParty: { success: boolean, thirdParty: { id: string } } }>(
    'mutation($input:ThirdPartyInput!,$profile:ThirdPartyTaxFlagsInput){ createThirdParty(input:$input,profile:$profile){ success thirdParty { id } } }',
    { input: supplierInput(state.supplierName), profile: taxProfile }, token, owner.store)
  expect(supplier.createThirdParty.success).toBe(true)
  state.supplierId = supplier.createThirdParty.thirdParty.id

  const makeProduct = async (name: string, stock: number) => {
    const { updateProductFoods } = await gql<{ updateProductFoods: { success: boolean, message: string, data: { pId: string } | null } }>(
      'mutation($input: InputProductFood){ updateProductFoods(input:$input){ success message data { pId } } }',
      { input: { idStore: owner.store, pName: name, ProPrice: 9000, ProDescuento: 0, ValueDelivery: 0, ProDescription: 'E2E', manageStock: true, stock, pState: 1, sTateLogistic: 1, ProStar: 0, ProHeight: 0, ProWeight: '0', ProOutstanding: 0, ProDelivery: 0 } },
      token, owner.store)
    expect(updateProductFoods.success, updateProductFoods.message).toBe(true)
    return updateProductFoods.data!.pId
  }
  state.productName = `Insumo roles ${seed.run}`
  state.productId = await makeProduct(state.productName, 20)
  state.extraProductId = await makeProduct(`Insumo extra roles ${seed.run}`, 7)
  const opening = await gql<{ openInventoryValuation: { success: boolean, message: string } }>(
    'mutation($key:String!,$lines:[InventoryOpeningLineInput!]!){ openInventoryValuation(idempotencyKey:$key, lines:$lines){ success message } }',
    { key: key('open'), lines: [{ unitType: 'PRODUCT', unitId: state.productId, unitCost: '50' }] }, token, owner.store)
  expect(opening.openInventoryValuation.success, opening.openInventoryValuation.message).toBe(true)
  expect(await stockOf(state.productId)).toBe(20)

  const link = await gql<{ upsertSupplierProduct: { success: boolean, message: string } }>(
    'mutation($input:SupplierProductInput!){ upsertSupplierProduct(input:$input){ success message } }',
    { input: { thirdPartyId: state.supplierId, unitType: 'PRODUCT', unitId: state.productId, supplierSku: 'ROL-1', conversionFactor: 1 } }, token, owner.store)
  expect(link.upsertSupplierProduct.success, link.upsertSupplierProduct.message).toBe(true)
  expect(await stockOf(state.productId)).toBe(20)

  const createOrder = async (qty: number) => {
    const { createPurchaseOrder } = await gql<{ createPurchaseOrder: { success: boolean, message: string, order: { id: string, number: number, lines: Array<{ id: string }> } } }>(
      'mutation($key:String!,$input:PurchaseOrderInput!){ createPurchaseOrder(idempotencyKey:$key, input:$input){ success message order { id number lines { id } } } }',
      { key: key('po'), input: orderInput(qty) }, token, owner.store)
    expect(createPurchaseOrder.success, createPurchaseOrder.message).toBe(true)
    return createPurchaseOrder.order
  }
  const approve = async (id: string) => {
    const { approvePurchaseOrder } = await gql<{ approvePurchaseOrder: { success: boolean, message: string } }>(
      'mutation($id:ID!){ approvePurchaseOrder(id:$id){ success message } }', { id }, token, owner.store)
    expect(approvePurchaseOrder.success, approvePurchaseOrder.message).toBe(true)
  }
  const draft = await createOrder(10)
  state.draftOrder = { id: draft.id, number: draft.number }

  // Orden aprobada A: la recibe el propietario (1 unidad) para dejar una recepción sin facturar.
  const approvedForReceipt = await createOrder(4)
  await approve(approvedForReceipt.id)
  const received = await gql<{ receiveGoods: { success: boolean, message: string, receipt: { id: string, number: number, lines: Array<{ id: string }> } } }>(
    'mutation($key:String!,$input:GoodsReceiptInput!){ receiveGoods(idempotencyKey:$key, input:$input){ success message receipt { id number lines { id } } } }',
    { key: key('gr'), input: { thirdPartyId: state.supplierId, purchaseOrderId: approvedForReceipt.id, lines: [{ purchaseOrderLineId: approvedForReceipt.lines[0].id, unitType: 'PRODUCT', unitId: state.productId, qty: 1 }] } },
    token, owner.store)
  expect(received.receiveGoods.success, received.receiveGoods.message).toBe(true)
  state.receipt = { id: received.receiveGoods.receipt.id, number: received.receiveGoods.receipt.number, lineId: received.receiveGoods.receipt.lines[0].id }
  expect(await stockOf(state.productId)).toBe(21)

  // Orden aprobada B (sin recepciones): botón «Recibir mercancía».
  const approvedOpen = await createOrder(3)
  await approve(approvedOpen.id)
  state.approvedOrder = { id: approvedOpen.id, number: approvedOpen.number, lineId: approvedOpen.lines[0].id }

  // Factura con saldo (compra directa: recepción + factura).
  const direct = await gql<{ registerDirectPurchase: { success: boolean, message: string, invoice: { id: string, number: number, lines: Array<{ id: string }> } } }>(
    'mutation($key:String!,$input:DirectPurchaseInput!){ registerDirectPurchase(idempotencyKey:$key, input:$input){ success message invoice { id number lines { id } } } }',
    { key: key('dp'), input: { thirdPartyId: state.supplierId, docKind: 'ELECTRONIC_INVOICE', docNumber: `ROL-${seed.run}`, issueDate: today, lines: [{ unitType: 'PRODUCT', unitId: state.productId, qty: 2, unitPrice: '60', taxCode: 'IVA_19', destination: 'TAXED' }] } },
    token, owner.store)
  expect(direct.registerDirectPurchase.success, direct.registerDirectPurchase.message).toBe(true)
  state.invoice = { id: direct.registerDirectPurchase.invoice.id, number: direct.registerDirectPurchase.invoice.number, lineId: direct.registerDirectPurchase.invoice.lines[0].id }
  expect(await stockOf(state.productId)).toBe(23)

  // Anticipo sin aplicar: expone «Aplicar anticipo» a quien pueda.
  const payment = await gql<{ paySupplier: { success: boolean, message: string, payment: { id: string, number: number } } }>(
    'mutation($key:String!,$input:SupplierPaymentInput!){ paySupplier(idempotencyKey:$key, input:$input){ success message payment { id number } } }',
    { key: key('pay'), input: { thirdPartyId: state.supplierId, method: 'BANK', amount: '50', reference: 'anticipo roles' } }, token, owner.store)
  expect(payment.paySupplier.success, payment.paySupplier.message).toBe(true)
  state.payment = { id: payment.paySupplier.payment.id, number: payment.paySupplier.payment.number }

  // Invitar al equipo dispara la medalla «Equipo conectado»: se reconoce como lo haría la dueña.
  const { rewardsFeatureAccess } = await gql<{ rewardsFeatureAccess: { notifications: Array<{ id: string }> } }>(
    '{ rewardsFeatureAccess { notifications { id } } }', {}, token, owner.store)
  for (const { id } of rewardsFeatureAccess.notifications) {
    await gql('mutation($id: ID!){ acknowledgeRewardsNotification(id:$id) }', { id }, token, owner.store)
  }
  tokensAt = Date.now()
  persist()
})

// ---------------------------------------------------------------------------
// Servidor: operaciones por perfil
// ---------------------------------------------------------------------------
interface Op { name: string, kind: 'M' | 'Q', doc: string, vars: () => Record<string, unknown>, allowed: Record<Exclude<Profile, 'propietario'>, boolean>, after?: (data: any) => void }
const no = { lectura: false, operador: false, sinacceso: false }
const reads = { lectura: true, operador: true, sinacceso: false }
const mutationOps = (): Op[] => [
  { name: 'archiveThirdParty', kind: 'M', doc: 'mutation($id:ID!){ archiveThirdParty(id:$id){ success code message } }', vars: () => ({ id: state.supplierId }), allowed: no },
  { name: 'approvePurchaseOrder', kind: 'M', doc: 'mutation($id:ID!){ approvePurchaseOrder(id:$id){ success code message } }', vars: () => ({ id: state.draftOrder.id }), allowed: no },
  { name: 'cancelPurchaseOrder', kind: 'M', doc: 'mutation($id:ID!,$r:String!){ cancelPurchaseOrder(id:$id,reason:$r){ success code message } }', vars: () => ({ id: state.draftOrder.id, r: 'prueba' }), allowed: no },
  { name: 'registerSupplierInvoice', kind: 'M', doc: 'mutation($k:String!,$input:SupplierInvoiceInput!){ registerSupplierInvoice(idempotencyKey:$k,input:$input){ success code message } }', vars: () => ({ k: key('inv'), input: { thirdPartyId: state.supplierId, docKind: 'ELECTRONIC_INVOICE', docNumber: `X-${Math.random().toString(36).slice(2, 7)}`, issueDate: today, lines: [{ receiptLineId: state.receipt.lineId, qty: 1, unitPrice: '60', taxCode: 'IVA_19', destination: 'TAXED' }] } }), allowed: no },
  { name: 'registerDirectPurchase', kind: 'M', doc: 'mutation($k:String!,$input:DirectPurchaseInput!){ registerDirectPurchase(idempotencyKey:$k,input:$input){ success code message } }', vars: () => ({ k: key('dp'), input: { thirdPartyId: state.supplierId, docKind: 'ELECTRONIC_INVOICE', docNumber: `D-${Math.random().toString(36).slice(2, 7)}`, issueDate: today, lines: [{ unitType: 'PRODUCT', unitId: state.productId, qty: 1, unitPrice: '60', taxCode: 'IVA_19', destination: 'TAXED' }] } }), allowed: no },
  { name: 'registerSupplierCreditNote', kind: 'M', doc: 'mutation($k:String!,$input:SupplierCreditNoteInput!){ registerSupplierCreditNote(idempotencyKey:$k,input:$input){ success code message } }', vars: () => ({ k: key('cn'), input: { invoiceId: state.invoice.id, docNumber: `NC-${Math.random().toString(36).slice(2, 7)}`, issueDate: today, reason: 'prueba', lines: [{ invoiceLineId: state.invoice.lineId, qty: 1 }] } }), allowed: no },
  { name: 'paySupplier', kind: 'M', doc: 'mutation($k:String!,$input:SupplierPaymentInput!){ paySupplier(idempotencyKey:$k,input:$input){ success code message } }', vars: () => ({ k: key('pay'), input: { thirdPartyId: state.supplierId, method: 'BANK', amount: '10' } }), allowed: no },
  { name: 'applySupplierAdvance', kind: 'M', doc: 'mutation($id:ID!,$a:[PaymentApplicationInput!]!){ applySupplierAdvance(paymentId:$id,applications:$a){ success code message } }', vars: () => ({ id: state.payment.id, a: [{ invoiceId: state.invoice.id, amount: '10' }] }), allowed: no },
  { name: 'voidSupplierPayment', kind: 'M', doc: 'mutation($id:ID!,$r:String!){ voidSupplierPayment(id:$id,reason:$r){ success code message } }', vars: () => ({ id: state.payment.id, r: 'prueba' }), allowed: no },
  { name: 'openInventoryValuation', kind: 'M', doc: 'mutation($k:String!,$l:[InventoryOpeningLineInput!]!){ openInventoryValuation(idempotencyKey:$k,lines:$l){ success code message } }', vars: () => ({ k: key('open'), l: [{ unitType: 'PRODUCT', unitId: state.extraProductId, unitCost: '10' }] }), allowed: no },
  { name: 'voidSupplierInvoice', kind: 'M', doc: 'mutation($id:ID!,$r:String!){ voidSupplierInvoice(id:$id,reason:$r){ success code message } }', vars: () => ({ id: state.invoice.id, r: 'prueba' }), allowed: no },
  { name: 'returnGoodsToSupplier', kind: 'M', doc: 'mutation($k:String!,$l:ID!,$q:Int!,$r:String!){ returnGoodsToSupplier(idempotencyKey:$k,receiptLineId:$l,qty:$q,reason:$r){ success code message } }', vars: () => ({ k: key('ret'), l: state.receipt.lineId, q: 1, r: 'prueba' }), allowed: no },
  { name: 'reverseGoodsReceipt', kind: 'M', doc: 'mutation($id:ID!,$r:String!){ reverseGoodsReceipt(id:$id,reason:$r){ success code message } }', vars: () => ({ id: state.receipt.id, r: 'prueba' }), allowed: no },
  // Permitidas al operador (y solo a él).
  { name: 'createThirdParty', kind: 'M', doc: 'mutation($input:ThirdPartyInput!,$profile:ThirdPartyTaxFlagsInput){ createThirdParty(input:$input,profile:$profile){ success code message thirdParty { id } } }', vars: () => ({ input: supplierInput(`Proveedor operador ${seed.run}`), profile: taxProfile }), allowed: { lectura: false, operador: true, sinacceso: false }, after: data => { state.operatorSupplierId = data.createThirdParty.thirdParty.id } },
  { name: 'updateThirdParty', kind: 'M', doc: 'mutation($id:ID!,$input:ThirdPartyInput!){ updateThirdParty(id:$id,input:$input){ success code message } }', vars: () => ({ id: state.operatorSupplierId || state.supplierId, input: supplierInput(state.operatorSupplierId ? `Proveedor operador editado ${seed.run}` : state.supplierName) }), allowed: { lectura: false, operador: true, sinacceso: false } },
  { name: 'createPurchaseOrder', kind: 'M', doc: 'mutation($k:String!,$input:PurchaseOrderInput!){ createPurchaseOrder(idempotencyKey:$k,input:$input){ success code message } }', vars: () => ({ k: key('po'), input: orderInput(1) }), allowed: { lectura: false, operador: true, sinacceso: false } },
  { name: 'updatePurchaseOrder', kind: 'M', doc: 'mutation($id:ID!,$input:PurchaseOrderInput!){ updatePurchaseOrder(id:$id,input:$input){ success code message } }', vars: () => ({ id: state.draftOrder.id, input: orderInput(10) }), allowed: { lectura: false, operador: true, sinacceso: false } },
  { name: 'upsertSupplierProduct', kind: 'M', doc: 'mutation($input:SupplierProductInput!){ upsertSupplierProduct(input:$input){ success code message supplierProduct { id } } }', vars: () => ({ input: { thirdPartyId: state.supplierId, unitType: 'PRODUCT', unitId: state.extraProductId, supplierSku: 'ROL-2', conversionFactor: 1 } }), allowed: { lectura: false, operador: true, sinacceso: false }, after: data => { state.operatorLinkId = data.upsertSupplierProduct.supplierProduct?.id ?? '' } },
  { name: 'removeSupplierProduct', kind: 'M', doc: 'mutation($id:ID!){ removeSupplierProduct(id:$id){ success code message } }', vars: () => ({ id: state.operatorLinkId || state.draftOrder.id }), allowed: { lectura: false, operador: true, sinacceso: false } }
]
const queryOps = (): Op[] => [
  { name: 'purchaseOrders', kind: 'Q', doc: '{ purchaseOrders { success total items { id } } }', vars: () => ({}), allowed: reads },
  { name: 'supplierPayables', kind: 'Q', doc: '{ supplierPayables { success items { thirdPartyId } } }', vars: () => ({}), allowed: reads },
  { name: 'supplierProducts', kind: 'Q', doc: 'query($id:ID){ supplierProducts(thirdPartyId:$id){ success total } }', vars: () => ({ id: state.supplierId }), allowed: reads },
  { name: 'supplierInvoices', kind: 'Q', doc: '{ supplierInvoices { success total items { id } } }', vars: () => ({}), allowed: reads },
  { name: 'goodsReceipts', kind: 'Q', doc: '{ goodsReceipts { success total items { id } } }', vars: () => ({}), allowed: reads },
  { name: 'supplierPayments', kind: 'Q', doc: '{ supplierPayments { success total items { id } } }', vars: () => ({}), allowed: reads },
  { name: 'inventoryValuations', kind: 'Q', doc: 'query($u:[InventoryUnitInput!]!){ inventoryValuations(units:$u){ success } }', vars: () => ({ u: [{ unitType: 'PRODUCT', unitId: state.productId }] }), allowed: reads },
  { name: 'thirdParties', kind: 'Q', doc: '{ thirdParties(role:"SUPPLIER"){ success total items { id name } } }', vars: () => ({}), allowed: reads }
]

const serverMatrix: Record<string, Record<string, string>> = {}

for (const profile of ['lectura', 'operador', 'sinacceso'] as const) {
  test(`servidor: ${profile} solo ejecuta lo que su rol permite`, async () => {
    test.setTimeout(120_000)
    const token = employees[profile].token
    const countBefore = {
      suppliers: (await gql<{ thirdParties: { total: number } }>('{ thirdParties(role:"SUPPLIER"){ total } }', {}, state.ownerToken, owner.store)).thirdParties.total,
      invoices: (await gql<{ supplierInvoices: { total: number } }>('{ supplierInvoices { total } }', {}, state.ownerToken, owner.store)).supplierInvoices.total
    }
    for (const op of [...queryOps(), ...mutationOps()]) {
      const result = await raw(op.doc, op.vars(), token, owner.store)
      const code = result.errors?.[0]?.extensions?.code
      const payload = result.data?.[op.name]
      const executed = !result.errors?.length && payload?.success === true
      const outcome = executed ? 'OK' : `${code ?? 'sin-codigo'}${payload && payload.success === false ? `:${payload.code ?? payload.message}` : ''}`
      serverMatrix[`${profile}:${op.name}`] = { outcome }
      if (op.allowed[profile]) {
        expect.soft(executed, `${profile} debe poder ${op.name}: ${JSON.stringify(result.errors ?? payload)}`).toBe(true)
        if (executed) {op.after?.(result.data)}
      } else {
        expect.soft(executed, `${profile} NO debe poder ${op.name}`).toBe(false)
        expect.soft(code, `${profile} ${op.name}: código de denegación (${result.errors?.[0]?.message})`).toBe('FORBIDDEN')
        expect.soft(payload ?? null, `${profile} ${op.name}: sin datos`).toBeNull()
      }
    }
    // Lo denegado no dejó rastro.
    const after = {
      suppliers: (await gql<{ thirdParties: { total: number } }>('{ thirdParties(role:"SUPPLIER"){ total } }', {}, state.ownerToken, owner.store)).thirdParties.total,
      invoices: (await gql<{ supplierInvoices: { total: number } }>('{ supplierInvoices { total } }', {}, state.ownerToken, owner.store)).supplierInvoices.total
    }
    expect(after.invoices).toBe(countBefore.invoices)
    expect(after.suppliers).toBe(countBefore.suppliers + (profile === 'operador' ? 1 : 0))
    expect(await stockOf(state.productId)).toBe(23)
    persist()
    test.info().annotations.push({ type: 'matriz-servidor', description: JSON.stringify(Object.fromEntries(Object.entries(serverMatrix).filter(([k]) => k.startsWith(`${profile}:`)))) })
  })
}

test('aislamiento: la dueña B (y su rol en A) no ve ni opera proveedores de A', async () => {
  const tokenB = await login(seed.ownerB.email)
  // Dueña B en su propio comercio: no ve el proveedor ni sus documentos de A.
  const own = await raw('{ thirdParties(role:"SUPPLIER"){ success total items { id name } } }', {}, tokenB, seed.ownerB.store)
  expect(own.errors).toBeUndefined()
  expect(own.data.thirdParties.items.map((item: { id: string }) => item.id)).not.toContain(state.supplierId)
  expect(JSON.stringify(own.data)).not.toContain(state.supplierName)
  const byId = await raw('query($id:ID!){ thirdParty(id:$id){ success code thirdParty { id name } } }', { id: state.supplierId }, tokenB, seed.ownerB.store)
  expect(byId.data?.thirdParty?.thirdParty ?? null).toBeNull()
  const order = await raw('query($id:ID!){ purchaseOrder(id:$id){ success code order { id } } }', { id: state.draftOrder.id }, tokenB, seed.ownerB.store)
  expect(order.data?.purchaseOrder?.order ?? null).toBeNull()
  const orders = await raw('{ purchaseOrders { total items { id } } }', {}, tokenB, seed.ownerB.store)
  expect(orders.data.purchaseOrders.items).toEqual([])
  const payables = await raw('{ supplierPayables { items { thirdPartyId } } }', {}, tokenB, seed.ownerB.store)
  expect(payables.data.supplierPayables.items).toEqual([])
  const invoices = await raw('{ supplierInvoices { items { id } } }', {}, tokenB, seed.ownerB.store)
  expect(invoices.data.supplierInvoices.items).toEqual([])
  // Con el encabezado del comercio A, la dueña B es solo cajera (CAJA): nada de compras.
  for (const [doc, name] of [
    ['{ thirdParties(role:"SUPPLIER"){ total } }', 'thirdParties'],
    ['{ purchaseOrders { total } }', 'purchaseOrders'],
    ['{ supplierPayables { items { thirdPartyId } } }', 'supplierPayables']
  ]) {
    const denied = await raw(doc, {}, tokenB, owner.store)
    expect.soft(denied.errors?.[0]?.extensions?.code, `CAJA ${name}`).toBe('FORBIDDEN')
    expect.soft(denied.data?.[name] ?? null).toBeNull()
  }
  const createAsCashier = await raw('mutation($input:ThirdPartyInput!){ createThirdParty(input:$input){ success } }', { input: supplierInput('Intruso') }, tokenB, owner.store)
  expect(createAsCashier.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
})

// ---------------------------------------------------------------------------
// Interfaz
// ---------------------------------------------------------------------------
interface UiExpectation {
  menu: boolean
  suppliers: { nuevo: boolean, editar: boolean, archivar: boolean, productos: boolean }
  orders: { nueva: boolean, editar: boolean, aprobar: boolean, recibir: boolean }
  receipts: { facturar: boolean }
  invoices: { registrar: boolean, notaCredito: boolean }
  payables: { pagar: boolean, anticipo: boolean }
  valuation: { valorar: boolean }
}
const allow: UiExpectation = {
  menu: true,
  suppliers: { nuevo: true, editar: true, archivar: true, productos: true },
  orders: { nueva: true, editar: true, aprobar: true, recibir: true },
  receipts: { facturar: true },
  invoices: { registrar: true, notaCredito: true },
  payables: { pagar: true, anticipo: true },
  valuation: { valorar: true }
}
const readOnlyUi: UiExpectation = {
  menu: true,
  suppliers: { nuevo: false, editar: false, archivar: false, productos: true },
  orders: { nueva: false, editar: false, aprobar: false, recibir: false },
  receipts: { facturar: false },
  invoices: { registrar: false, notaCredito: false },
  payables: { pagar: false, anticipo: false },
  valuation: { valorar: false }
}
const operatorUi: UiExpectation = {
  ...readOnlyUi,
  suppliers: { nuevo: true, editar: true, archivar: false, productos: true },
  orders: { nueva: true, editar: true, aprobar: false, recibir: true }
}
const deniedUi: UiExpectation = {
  ...readOnlyUi,
  menu: false,
  suppliers: { nuevo: false, editar: false, archivar: false, productos: false }
}
const MENU_PATHS = ['/suppliers', '/purchases/orders', '/purchases/receipts', '/purchases/invoices', '/purchases/payables', '/purchases/valuation', '/purchases/recipes']
const GUARDED_ROUTES = ['/suppliers', '/purchases/orders', '/purchases/payables', '/purchases/valuation']

const uiMatrix: Record<string, Record<string, boolean>> = {}
// Captura con la pantalla ya hidratada y con estilos (sin la pantalla «Iniciando»).
const shot = async (page: Page, name: string) => {
  await page.waitForLoadState('networkidle').catch(() => undefined)
  await expect(page.getByText('Iniciando', { exact: true })).toHaveCount(0, { timeout: 20_000 }).catch(() => undefined)
  await page.waitForTimeout(1000)
  await page.screenshot({ path: test.info().outputPath(name) })
}
const flashes: string[] = []
const present = async (page: Page, profile: Profile, capability: string, expected: boolean, locator: ReturnType<Page['locator']>) => {
  const first = (await locator.count()) > 0
  uiMatrix[profile] = { ...uiMatrix[profile], [capability]: first }
  if (expected) {
    await expect(locator.first(), `${profile} · ${capability}: esperado visible`).toBeVisible()
    return
  }
  if (first) {
    flashes.push(`${profile} · ${capability}`)
    // Parpadeo: el botón existe un instante (catálogo de operaciones sin cargar) pero debe terminar oculto.
    await expect(locator, `${profile} · ${capability}: esperado oculto de forma estable`).toHaveCount(0, { timeout: 10_000 })
    uiMatrix[profile][capability] = false
  }
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

const visibleMenu = async (page: Page): Promise<string[]> => {
  const found: string[] = []
  for (const href of MENU_PATHS) {
    if (await page.locator(`a[href="${href}"]`).first().isVisible()) {found.push(href)}
  }
  return found
}
const openMenu = async (page: Page): Promise<string[]> => {
  await page.goto('/dashboard')
  await page.waitForLoadState('networkidle').catch(() => undefined)
  await page.waitForTimeout(1500)
  let found = await visibleMenu(page)
  const group = page.getByText('Compras', { exact: true }).first()
  if (found.length === 0 && await group.isVisible()) {
    await group.click()
    await page.waitForTimeout(700)
    found = await visibleMenu(page)
  }
  return found
}

const heading = (page: Page, name: string) => page.locator('section, main').getByRole('heading', { name, exact: true }).last()
const deniedAlert = (page: Page) => page.getByRole('alert').filter({ hasText: 'No tienes acceso a esta sección' })

const prepare = async (page: Page, email: string) => {
  // La medalla «Equipo conectado» del propietario tapa la pantalla: se cierra como lo haría una persona.
  await page.addLocatorHandler(page.getByRole('dialog').filter({ hasText: 'Medalla obtenida' }), async dialog => {
    await dialog.getByRole('button', { name: 'Continuar', exact: true }).click()
  })
  await loginWithPassword(page, email, seed.password)
  await page.setViewportSize({ width: 1440, height: 900 })
}

const walkPurchases = async (page: Page, profile: Profile, expected: UiExpectation, shotName: string) => {
  await section(profile, 'Proveedores', async () => {
    await page.goto('/suppliers')
    const row = page.getByRole('row').filter({ hasText: state.supplierName })
    await expect(row).toBeVisible()
    await present(page, profile, 'Nuevo proveedor', expected.suppliers.nuevo, button(page, 'Nuevo proveedor'))
    await present(page, profile, 'Editar proveedor', expected.suppliers.editar, page.getByRole('button', { name: `Editar ${state.supplierName}`, exact: true }))
    await present(page, profile, 'Archivar proveedor', expected.suppliers.archivar, page.getByRole('button', { name: `Archivar ${state.supplierName}`, exact: true }))
    await present(page, profile, 'Productos', expected.suppliers.productos, row.getByRole('button', { name: 'Productos', exact: true }))
    await shot(page, `roles-${shotName}-proveedores.png`)
  })

  await section(profile, 'Órdenes (borrador)', async () => {
    await page.goto('/purchases/orders')
    await expect(page.getByRole('button', { name: `Ver orden de compra ${state.draftOrder.number}` })).toBeVisible()
    await present(page, profile, 'Nueva orden', expected.orders.nueva, button(page, 'Nueva orden'))
    await page.getByRole('button', { name: `Ver orden de compra ${state.draftOrder.number}` }).click()
    const dialog = page.getByRole('dialog', { name: `Orden #${state.draftOrder.number}` })
    await expect(dialog).toBeVisible()
    await present(page, profile, 'Aprobar', expected.orders.aprobar, dialog.getByRole('button', { name: 'Aprobar', exact: true }))
    await present(page, profile, 'Editar orden', expected.orders.editar, dialog.getByRole('button', { name: 'Editar', exact: true }))
  })

  await section(profile, 'Órdenes (aprobada)', async () => {
    await page.goto('/purchases/orders')
    await page.getByRole('button', { name: `Ver orden de compra ${state.approvedOrder.number}` }).click()
    const dialog = page.getByRole('dialog', { name: `Orden #${state.approvedOrder.number}` })
    await expect(dialog).toBeVisible()
    await present(page, profile, 'Recibir', expected.orders.recibir, dialog.getByRole('button', { name: 'Recibir mercancía', exact: true }))
    await shot(page, `roles-${shotName}-orden.png`)
  })

  await section(profile, 'Recepciones', async () => {
    await page.goto('/purchases/receipts')
    await page.getByRole('button', { name: `Abrir recepción ${state.receipt.number}`, exact: true }).click()
    await expect(page.getByRole('dialog').getByText(state.productName, { exact: true })).toBeVisible()
    await present(page, profile, 'Facturar recepción', expected.receipts.facturar, button(page, 'Facturar recepción'))
  })

  await section(profile, 'Facturas', async () => {
    await page.goto('/purchases/invoices')
    await expect(page.getByRole('row').filter({ hasText: state.supplierName }).first()).toBeVisible()
    await present(page, profile, 'Registrar factura', expected.invoices.registrar, button(page, 'Registrar factura'))
    await page.getByRole('row').filter({ hasText: state.supplierName }).first().click()
    await expect(page.getByRole('dialog', { name: `Factura #${state.invoice.number}` })).toBeVisible()
    await present(page, profile, 'Nota crédito', expected.invoices.notaCredito, page.getByText('Nota crédito del proveedor', { exact: true }))
  })

  await section(profile, 'Cuentas por pagar', async () => {
    await page.goto('/purchases/payables')
    await expect(page.getByRole('button', { name: `#${state.payment.number}`, exact: true })).toBeVisible()
    await present(page, profile, 'Pagar a proveedor', expected.payables.pagar, button(page, 'Pagar a proveedor'))
    await page.getByRole('button', { name: `#${state.payment.number}`, exact: true }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await present(page, profile, 'Aplicar anticipo', expected.payables.anticipo, button(page, 'Aplicar anticipo'))
    await shot(page, `roles-${shotName}-pagos.png`)
  })

  await section(profile, 'Valoración', async () => {
    await page.goto('/purchases/valuation')
    await expect(heading(page, 'Valoración del inventario')).toBeVisible()
    await expect(page.locator('input[name="valuationSearch"]')).toBeVisible()
    await present(page, profile, 'Valorar', expected.valuation.valorar, page.getByRole('button', { name: /^Valorar/ }))
    await shot(page, `roles-${shotName}-valoracion.png`)
  })
}

const walkProfile = async (page: Page, profile: Profile, expected: UiExpectation, email: string, shotName: string) => {
  await prepare(page, email)

  await section(profile, 'Menú', async () => {
    const hrefs = await openMenu(page)
    uiMatrix[profile] = { ...uiMatrix[profile], menu: hrefs.length > 0 }
    uiMatrix[profile].menuHrefs = hrefs as unknown as boolean
    await shot(page, `roles-${shotName}-menu.png`)
    if (expected.menu) {
      expect.soft([...hrefs].sort(), `${profile} · entradas de menú`).toEqual([...MENU_PATHS].sort())
    } else {
      expect.soft(hrefs, `${profile} · sin entradas de Compras/Proveedores`).toEqual([])
    }
  })

  // Rutas por URL
  for (const route of GUARDED_ROUTES) {
    await section(profile, `Ruta ${route}`, async () => {
      await page.goto(route)
      if (!expected.menu) {
        await expect(deniedAlert(page), `${profile} ${route}`).toBeVisible()
        await expect(page.getByText(state.supplierName)).toHaveCount(0)
        await expect(page.getByText(`Ver orden de compra ${state.draftOrder.number}`)).toHaveCount(0)
        await expect(page.getByRole('row').filter({ hasText: state.supplierName })).toHaveCount(0)
        if (route === '/suppliers') {await shot(page, `roles-${shotName}-denegado.png`)}
      } else {
        await expect(deniedAlert(page), `${profile} ${route} no debe estar denegada`).toHaveCount(0)
      }
    })
  }
  if (!expected.menu) {
    uiMatrix[profile].rutasDenegadas = issues.length === 0
    expect(issues, issues.join('\n')).toEqual([])
    return
  }

  await walkPurchases(page, profile, expected, shotName)

  await section(profile, 'Recetas', async () => {
    await page.goto('/purchases/recipes')
    await expect(heading(page, 'Recetas')).toBeVisible()
    await expect(deniedAlert(page)).toHaveCount(0)
  })

  // Una ruta ajena a su rol sí se niega.
  await section(profile, '/clients denegada', async () => {
    await page.goto('/clients')
    await expect(deniedAlert(page)).toBeVisible()
    await shot(page, `roles-${shotName}-denegado.png`)
  })
  console.log(`UI_PARPADEOS ${profile}: ${JSON.stringify(flashes)}`)
  expect(issues, issues.join('\n')).toEqual([])
}

test('interfaz: el propietario ve todo (control positivo)', async ({ page }) => {
  test.setTimeout(420_000)
  await prepare(page, owner.email)
  await section('propietario', 'Menú', async () => {
    const hrefs = await openMenu(page)
    expect.soft([...hrefs].sort()).toEqual([...MENU_PATHS].sort())
    await shot(page, 'roles-propietario-menu.png')
  })
  await walkPurchases(page, 'propietario', allow, 'propietario')
  console.log(`MATRIZ_UI_PROPIETARIO ${JSON.stringify(uiMatrix.propietario)}`)
  expect(issues, issues.join('\n')).toEqual([])
})

test('interfaz: «Solo lectura de compras»', async ({ page }) => {
  test.setTimeout(420_000)
  await walkProfile(page, 'lectura', readOnlyUi, employees.lectura.email, 'lectura')
})

test('interfaz: «Operador de compras»', async ({ page }) => {
  test.setTimeout(420_000)
  await walkProfile(page, 'operador', operatorUi, employees.operador.email, 'operador')
})

test('interfaz: «Sin acceso» no ve menú ni datos y las rutas se niegan', async ({ page }) => {
  test.setTimeout(420_000)
  await walkProfile(page, 'sinacceso', deniedUi, employees.sinacceso.email, 'sinacceso')
})

// ---------------------------------------------------------------------------
// Integridad de negocio con el operador
// ---------------------------------------------------------------------------
test('integridad: orden del operador, aprobación del propietario, recepción parcial sin contabilidad de factura', async ({ page }) => {
  test.setTimeout(240_000)
  const operator = employees.operador
  const stockBefore = await stockOf(state.productId)
  const extraBefore = await stockOf(state.extraProductId)
  const ledgerBefore = await trial()
  const payablesBefore = (await gql<{ supplierPayables: { items: Array<{ openInvoices: string }> } }>(
    '{ supplierPayables { items { openInvoices } } }', {}, state.ownerToken, owner.store)).supplierPayables.items.map(item => item.openInvoices)

  // Vincular productos al proveedor no mueve existencias ni la apertura valorada.
  const link = await raw('mutation($input:SupplierProductInput!){ upsertSupplierProduct(input:$input){ success message } }',
    { input: { thirdPartyId: state.supplierId, unitType: 'PRODUCT', unitId: state.productId, supplierSku: 'ROL-1B', conversionFactor: 1 } }, operator.token, owner.store)
  expect(link.data.upsertSupplierProduct.success, JSON.stringify(link)).toBe(true)
  expect(await stockOf(state.productId)).toBe(stockBefore)
  expect(await stockOf(state.extraProductId)).toBe(extraBefore)
  const valuation = await gql<{ inventoryValuations: { items: Array<{ unitId: string, opened: boolean, qtyOnHand: number }> } }>(
    'query($u:[InventoryUnitInput!]!){ inventoryValuations(units:$u){ items { unitId opened qtyOnHand } } }', { u: [{ unitType: 'PRODUCT', unitId: state.productId }] }, state.ownerToken, owner.store)
  expect(valuation.inventoryValuations.items[0]).toMatchObject({ opened: true, qtyOnHand: stockBefore })

  // El operador crea la orden; no puede aprobarla.
  const created = await raw('mutation($k:String!,$input:PurchaseOrderInput!){ createPurchaseOrder(idempotencyKey:$k,input:$input){ success message order { id number status lines { id } } } }',
    { k: key('po-op'), input: orderInput(6) }, operator.token, owner.store)
  const order = created.data.createPurchaseOrder.order as { id: string, number: number, status: string, lines: Array<{ id: string }> }
  expect(created.data.createPurchaseOrder.success).toBe(true)
  expect(order.status).toBe('DRAFT')
  const denied = await raw('mutation($id:ID!){ approvePurchaseOrder(id:$id){ success } }', { id: order.id }, operator.token, owner.store)
  expect(denied.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
  const receiveDraft = await raw('mutation($k:String!,$input:GoodsReceiptInput!){ receiveGoods(idempotencyKey:$k,input:$input){ success code message } }',
    { k: key('gr-draft'), input: { thirdPartyId: state.supplierId, purchaseOrderId: order.id, lines: [{ purchaseOrderLineId: order.lines[0].id, unitType: 'PRODUCT', unitId: state.productId, qty: 1 }] } }, operator.token, owner.store)
  expect(receiveDraft.data?.receiveGoods?.success ?? false, 'una orden en borrador no se puede recibir').toBe(false)
  expect(await stockOf(state.productId)).toBe(stockBefore)

  // Aprueba el propietario.
  const approved = await gql<{ approvePurchaseOrder: { success: boolean, order: { status: string, approvedBy: string } } }>(
    'mutation($id:ID!){ approvePurchaseOrder(id:$id){ success order { status approvedBy } } }', { id: order.id }, state.ownerToken, owner.store)
  expect(approved.approvePurchaseOrder.order.status).toBe('APPROVED')

  // El operador recibe 2 de 6 por la interfaz.
  await prepare(page, operator.email)
  await page.goto('/purchases/orders')
  await page.getByRole('button', { name: `Ver orden de compra ${order.number}` }).click()
  await page.getByRole('button', { name: 'Recibir mercancía', exact: true }).click()
  const receiving = page.getByRole('dialog', { name: `Recibir orden #${order.number}` })
  await receiving.getByLabel(`Recibido de ${state.productName}`).fill('2')
  await receiving.getByRole('button', { name: 'Registrar recepción', exact: true }).click()
  await expect(receiving).toBeHidden()
  await expect.poll(() => stockOf(state.productId)).toBe(stockBefore + 2)
  const afterOrder = await gql<{ purchaseOrder: { order: { status: string, lines: Array<{ qtyReceived: number, qtyInvoiced: number }> } } }>(
    'query($id:ID!){ purchaseOrder(id:$id){ order { status lines { qtyReceived qtyInvoiced } } } }', { id: order.id }, state.ownerToken, owner.store)
  expect(afterOrder.purchaseOrder.order.status).toBe('PARTIALLY_RECEIVED')
  expect(afterOrder.purchaseOrder.order.lines[0]).toMatchObject({ qtyReceived: 2, qtyInvoiced: 0 })

  // Contabilidad: recepción = inventario contra «recepciones por facturar»; sin deuda ni IVA hasta la factura.
  const ledgerAfter = await trial()
  expect(ledgerAfter['2205']).toEqual(ledgerBefore['2205'])
  expect(ledgerAfter['240810']).toEqual(ledgerBefore['240810'])
  expect(ledgerAfter['1435'].debit - ledgerBefore['1435'].debit).toBeCloseTo(120, 2)
  expect(ledgerAfter['220510'].credit - ledgerBefore['220510'].credit).toBeCloseTo(120, 2)
  const payablesAfter = (await gql<{ supplierPayables: { items: Array<{ openInvoices: string }> } }>(
    '{ supplierPayables { items { openInvoices } } }', {}, state.ownerToken, owner.store)).supplierPayables.items.map(item => item.openInvoices)
  expect(payablesAfter).toEqual(payablesBefore)

  // El operador no puede facturar la recepción; el propietario sí, y solo entonces se mueve la deuda.
  const receiptList = await gql<{ goodsReceipts: { items: Array<{ id: string, number: number, purchaseOrderId: string, lines: Array<{ id: string }> }> } }>(
    'query($o:ID){ goodsReceipts(purchaseOrderId:$o){ items { id number purchaseOrderId lines { id } } } }', { o: order.id }, state.ownerToken, owner.store)
  const receipt = receiptList.goodsReceipts.items[0]
  const invoiceInput = { thirdPartyId: state.supplierId, docKind: 'ELECTRONIC_INVOICE', docNumber: `OP-${seed.run}`, issueDate: today, lines: [{ receiptLineId: receipt.lines[0].id, qty: 2, unitPrice: '60', taxCode: 'IVA_19', destination: 'TAXED' }] }
  const operatorInvoice = await raw('mutation($k:String!,$input:SupplierInvoiceInput!){ registerSupplierInvoice(idempotencyKey:$k,input:$input){ success } }',
    { k: key('inv-op'), input: invoiceInput }, operator.token, owner.store)
  expect(operatorInvoice.errors?.[0]?.extensions?.code).toBe('FORBIDDEN')
  expect((await trial())['2205']).toEqual(ledgerBefore['2205'])
  const invoiced = await gql<{ registerSupplierInvoice: { success: boolean, message: string } }>(
    'mutation($k:String!,$input:SupplierInvoiceInput!){ registerSupplierInvoice(idempotencyKey:$k,input:$input){ success message } }', { k: key('inv-owner'), input: invoiceInput }, state.ownerToken, owner.store)
  expect(invoiced.registerSupplierInvoice.success, invoiced.registerSupplierInvoice.message).toBe(true)
  const ledgerInvoiced = await trial()
  expect(ledgerInvoiced['2205'].credit - ledgerBefore['2205'].credit).toBeGreaterThan(0)
  expect(await stockOf(state.productId)).toBe(stockBefore + 2)

  // El operador deshace su vínculo extra y el stock sigue igual.
  const extraLink = await raw('mutation($input:SupplierProductInput!){ upsertSupplierProduct(input:$input){ success supplierProduct { id } } }',
    { input: { thirdPartyId: state.supplierId, unitType: 'PRODUCT', unitId: state.extraProductId, supplierSku: 'ROL-3', conversionFactor: 1 } }, operator.token, owner.store)
  expect(extraLink.data.upsertSupplierProduct.success, JSON.stringify(extraLink)).toBe(true)
  expect(await stockOf(state.extraProductId)).toBe(extraBefore)
  const removal = await raw('mutation($id:ID!){ removeSupplierProduct(id:$id){ success } }', { id: extraLink.data.upsertSupplierProduct.supplierProduct.id }, operator.token, owner.store)
  expect(removal.data.removeSupplierProduct.success).toBe(true)
  expect(await stockOf(state.extraProductId)).toBe(extraBefore)

  test.info().annotations.push({ type: 'matriz-ui', description: JSON.stringify(uiMatrix) })
  console.log(`MATRIZ_UI ${JSON.stringify(uiMatrix)}`)
  console.log(`MATRIZ_SERVIDOR ${JSON.stringify(serverMatrix)}`)
})
