import type { TableOrderMode } from '../../../context/TableChargeContext'

/** The floor fields the POS needs to decide where an order goes (subset of pkg-hook FloorTable). */
export interface TargetFloorTable {
  tableId: string
  tableName: string
  status: 'AVAILABLE' | 'OCCUPIED' | 'PAYMENT_PENDING' | 'INACTIVE'
  restricted?: boolean
  linkedTo?: { tableId: string, tableName: string } | null
  session: { sessionId: string, tableId: string, tables?: Array<{ tableId: string, tableName: string }> | null } | null
}

export type TableTarget =
  | { ok: true, mode: TableOrderMode }
  | { ok: false, reason: string }

/**
 * Where an order sent from the POS goes when the cashier picks a table on the floor:
 * - free table: its tab is opened on the first send (sessionId null);
 * - table with a tab: that tab;
 * - table joined to a group: the group's tab, on its main table (same as the floor does).
 * The backend re-validates everything (inactive, another employee's tab, merged tab).
 */
export const resolveTableTarget = (table: TargetFloorTable): TableTarget => {
  if (table.status === 'INACTIVE') {return { ok: false, reason: `La ${table.tableName} está desactivada.` }}
  if (table.restricted === true) {return { ok: false, reason: `La ${table.tableName} la atiende otro empleado.` }}
  const session = table.session
  if (session === null) {
    if (table.status !== 'AVAILABLE' || (table.linkedTo !== null && table.linkedTo !== undefined)) {
      return { ok: false, reason: `La ${table.tableName} cambió de estado; recarga el salón.` }
    }

    return { ok: true, mode: { kind: 'order', sessionId: null, tableId: table.tableId, tableName: table.tableName, stay: true } }
  }
  const group = (session.tables ?? []).map(entry => entry.tableName).filter(name => name !== '')
  const tableName = group.length > 1 ? group.join(' + ') : (table.linkedTo?.tableName ?? table.tableName)

  return { ok: true, mode: { kind: 'order', sessionId: session.sessionId, tableId: session.tableId, tableName, stay: true } }
}

interface ActionResult { success: boolean, code?: string | null, session?: { sessionId: string } | null }

/** The POS cart and checkout fields that decide whether it can go to a table tab. */
export interface TableSendCart {
  lines: ReadonlyArray<{ pId?: unknown, pName?: unknown, ProQuantity?: unknown, free?: unknown, dataExtra?: ReadonlyArray<{ quantity?: unknown }> | null }>
  discountPercent?: unknown
  discountAmount?: unknown
  /** Delivery charged by the checkout. */
  delivery?: unknown
  /** Resumed pending order (useSales activePendingOrderId). */
  pendingOrderId: string | null
  /** A charge is in flight or the cash storage is not ready (useSales cashOperationLocked). */
  cartLocked: boolean
}

const nonZero = (value: unknown): boolean => {
  const text = String(value ?? '').trim()

  return text !== '' && Number(text) !== 0
}

/**
 * Why the POS cart cannot go to a table (checked when picking the table and when sending).
 * A tab is charged later at catalog prices with whole quantities (addTableSessionItems only takes
 * pId, quantity, extras, optionals and comment), so anything else would be lost silently.
 * @param cart - Cart and checkout state.
 * @returns The message for the cashier, or null when it can be sent.
 */
export const tableSendBlocker = (cart: TableSendCart): string | null => {
  if (cart.cartLocked) {return 'Hay un cobro en curso: espera a que termine antes de enviar a una mesa.'}
  if (cart.pendingOrderId !== null) {return 'Cobra o vuelve a poner en espera la orden retomada antes de enviarla a una mesa.'}
  if (cart.lines.some(line => line?.free === true) || nonZero(cart.discountPercent) || nonZero(cart.discountAmount) || nonZero(cart.delivery)) {
    return 'La mesa se cobra a precio de catálogo: quita cortesías, descuento y envío.'
  }
  // Lines without a product id are not sent (cartToTableItems): never drop them silently.
  if (cart.lines.some(line => typeof line?.pId !== 'string')) {return 'Hay un producto sin identificar en el carrito: quítalo antes de enviar a una mesa.'}
  const fractional = cart.lines.find(line => {
    const quantity = Number(line?.ProQuantity)
    // Extras at 0 are not selected; any other quantity must be whole (cartToTableItems drops the rest).
    const extraFractional = (line?.dataExtra ?? []).some(extra => {
      const extraQuantity = Number(extra?.quantity ?? 0)

      return extraQuantity !== 0 && (!Number.isInteger(extraQuantity) || extraQuantity < 1)
    })

    return !Number.isInteger(quantity) || quantity < 1 || extraFractional
  })
  if (fractional !== undefined) {
    const name = typeof fractional.pName === 'string' && fractional.pName !== '' ? fractional.pName : 'un producto'

    return `Las mesas solo admiten cantidades enteras: ajusta ${name}.`
  }

  return null
}

/** "Enviar a mesa" is offered only outside table mode (in table mode the POS already sends to its table). */
export const canOfferSendToTable = ({ canSendToTable, tableMode }: { canSendToTable: boolean, tableMode: unknown }): boolean =>
  canSendToTable && tableMode === null

/** A table order is sent, never charged: the sale flow is blocked while the POS builds one. */
export const saleSubmitBlocker = (mode: { kind: string } | null): string | null =>
  mode?.kind === 'order' ? 'Estás armando un pedido para la mesa: envíalo a la mesa o sal del modo mesa para cobrar.' : null

/**
 * The tab of a free table was opened: only remember it if the POS is still on that table.
 * @param active - Mode active now (it may have changed while sending).
 * @param tableId - Table whose tab was opened.
 * @returns Whether to store the new sessionId in the mode.
 */
export const shouldRememberOpened = (active: { kind: string, tableId?: string } | null, tableId: string): boolean =>
  active?.kind === 'order' && active.tableId === tableId

/** After a send: chosen from the POS (stay) the POS stays on the table; from the floor it closes. */
export const afterTableSend = (mode: TableOrderMode): 'stay' | 'close' => mode.stay === true ? 'stay' : 'close'

/**
 * One send at a time: opening the tab and adding the order are two requests.
 * @returns run(task): null when another send is still running.
 */
export const createSingleFlight = () => {
  let busy = false

  return {
    run: async <T>(task: () => Promise<T>): Promise<T | null> => {
      if (busy) {return null}
      busy = true
      try {
        return await task()
      } finally {
        busy = false
      }
    }
  }
}

/**
 * Idempotency key of the send attempt: an immediate retry of the same request (same table/tab and
 * items) reuses its key, so a request applied whose answer was lost (NETWORK_ERROR) is not applied
 * twice. Only the last request is kept: any other request in between gives a new key, so a later
 * round with the same items is a new order. reset() after a send, on leaving or changing the table,
 * and when the cart is emptied.
 * @param newKey - Key generator.
 * @returns keyFor(fingerprint) and reset().
 */
export const createAttemptKeys = (newKey: () => string) => {
  let last: { fingerprint: string, key: string } | null = null

  return {
    keyFor: (fingerprint: string): string => {
      if (last?.fingerprint !== fingerprint) {last = { fingerprint, key: newKey() }}

      return last.key
    },
    reset: (): void => { last = null }
  }
}

/** Failures that will not succeed on retry: the table/tab changed (opened by someone else, joined to a group, charged/cancelled/merged). */
const RESELECT_CODES = new Set(['TABLE_ALREADY_OPEN', 'TABLE_LINKED', 'TABLE_SESSION_NOT_ACTIVE'])

/**
 * After a successful send, the cart is emptied only if it is still what was sent: products added
 * while sending (scanner, catalog) are not dropped.
 * @param sent - Items sent.
 * @param current - Items of the cart now.
 * @returns 'clear' or 'keep'.
 */
export const cartAfterSend = (sent: unknown[], current: unknown[]): 'clear' | 'keep' =>
  JSON.stringify(sent) === JSON.stringify(current) ? 'clear' : 'keep'

export interface SendTableOrderDeps<Item> {
  mode: TableOrderMode
  items: Item[]
  /** Client of the sale: assigned to the tab when it is opened here. */
  clientId?: string | null
  open: (input: { tableId: string, clientId?: string | null, requestKey?: string }) => Promise<ActionResult>
  addItems: (input: { sessionId: string, items: Item[], requestKey?: string }) => Promise<ActionResult>
  /** The free table's tab was opened: remember it so a retry sends to it instead of reopening. */
  onOpened: (sessionId: string) => void
  /** Idempotency key of each request of this attempt (see createAttemptKeys). */
  keyFor?: (fingerprint: string) => string
}

/**
 * Sends the POS cart to a table tab, opening the tab first when the table was free.
 * @returns 'sent' (empty the cart; close the POS unless mode.stay), 'reselect' (the table or its tab
 * changed meanwhile, see RESELECT_CODES: pick a table again from the refreshed floor) or 'failed' (keep the cart: the hook
 * already told the cashier why).
 */
export const sendOrderToTable = async <Item>({ mode, items, clientId = null, open, addItems, onOpened, keyFor }: SendTableOrderDeps<Item>): Promise<'sent' | 'failed' | 'reselect'> => {
  if (items.length === 0) {return 'failed'}
  const key = (fingerprint: unknown[]) => keyFor === undefined ? {} : { requestKey: keyFor(JSON.stringify(fingerprint)) }
  let sessionId = mode.sessionId
  if (sessionId === null) {
    const client = clientId !== null && clientId !== '' ? { clientId } : {}
    const opened = await open({ tableId: mode.tableId, ...client, ...key(['open', mode.tableId, clientId, items]) })
    if (!opened.success && RESELECT_CODES.has(opened.code ?? '')) {return 'reselect'}
    const openedId = opened.success ? opened.session?.sessionId ?? null : null
    if (openedId === null) {return 'failed'}
    onOpened(openedId)
    sessionId = openedId
  }
  const added = await addItems({ sessionId, items, ...key(['addItems', sessionId, items]) })
  if (!added.success && RESELECT_CODES.has(added.code ?? '')) {return 'reselect'}

  return added.success ? 'sent' : 'failed'
}
