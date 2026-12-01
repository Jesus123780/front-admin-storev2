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

interface ActionResult { success: boolean, session?: { sessionId: string } | null }

export interface SendTableOrderDeps<Item> {
  mode: TableOrderMode
  items: Item[]
  open: (input: { tableId: string }) => Promise<ActionResult>
  addItems: (input: { sessionId: string, items: Item[] }) => Promise<ActionResult>
  /** The free table's tab was opened: remember it so a retry sends to it instead of reopening. */
  onOpened: (sessionId: string) => void
}

/**
 * Sends the POS cart to a table tab, opening the tab first when the table was free.
 * @returns 'sent' (empty the cart; close the POS unless mode.stay), or 'failed' (keep the cart:
 * the hook already told the cashier why).
 */
export const sendOrderToTable = async <Item>({ mode, items, open, addItems, onOpened }: SendTableOrderDeps<Item>): Promise<'sent' | 'failed'> => {
  if (items.length === 0) {return 'failed'}
  let sessionId = mode.sessionId
  if (sessionId === null) {
    const opened = await open({ tableId: mode.tableId })
    const openedId = opened.success ? opened.session?.sessionId ?? null : null
    if (openedId === null) {return 'failed'}
    onOpened(openedId)
    sessionId = openedId
  }
  const added = await addItems({ sessionId, items })

  return added.success ? 'sent' : 'failed'
}
