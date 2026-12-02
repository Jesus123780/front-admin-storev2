'use client'

import {
 createContext, type ReactNode, useCallback, useContext, useMemo, useState 
} from 'react'

/** A table tab to charge in the POS (the items the cashier saw). */
export interface PendingTableCharge {
  sessionId: string
  tableId: string
  tableName: string
  version: number
  clientId?: string | null
  items: Array<{
    pId: string
    productName: string
    quantity: number
    unitPrice: string
    status: string
    comment?: string | null
    extras?: Array<{ exPid: string; name: string; unitPrice: string; quantity: number }> | null
    optionals?: unknown
  }>
}

/**
 * The POS builds an order (products, extras, optionals, notes) that is sent to a table tab
 * instead of being charged.
 * - sessionId null: the table is free; its tab is opened on the first send (no tab for a table
 *   the cashier picked and then left). If the tab opens but the order fails, the tab stays open
 *   and empty; the mode keeps its sessionId so the retry sends to that tab.
 * - stay: chosen from the POS ("Enviar a mesa"): after each send the POS stays on the table for
 *   the next round. From the floor the POS closes after sending.
 */
export interface TableOrderMode {
  kind: 'order'
  sessionId: string | null
  tableId: string
  tableName: string
  stay?: boolean
}

/**
 * What the layout's single POS is doing for a table:
 * - charge: the tab is loaded in the cart and charged with the normal sale flow;
 * - order: see TableOrderMode.
 */
export type TablePosMode =
  | ({ kind: 'charge' } & PendingTableCharge)
  | TableOrderMode

interface TablePosValue {
  /** Requested by the floor, not yet applied by the POS. */
  pending: TablePosMode | null
  /** Applied: the POS shows the table banner and actions. */
  active: TablePosMode | null
  request: (mode: TablePosMode) => void
  /** The POS applied the pending request. */
  activate: (mode: TablePosMode) => void
  /** Back to a normal sale. */
  exit: () => void
  /** Drop the floor's request only (the POS keeps its active table). */
  dismissPending: () => void
}

const TablePosContext = createContext<TablePosValue>({ pending: null, active: null, request: () => {}, activate: () => {}, exit: () => {}, dismissPending: () => {} })

/** Bridge between the floor and the layout's single POS instance (no second cart, no duplicated sale logic). */
export const TableChargeProvider = ({ children, openPos }: { children: ReactNode; openPos: () => void }) => {
  const [pending, setPending] = useState<TablePosMode | null>(null)
  const [active, setActive] = useState<TablePosMode | null>(null)
  const request = useCallback((mode: TablePosMode) => {
    setPending(mode)
    openPos()
  }, [openPos])
  const activate = useCallback((mode: TablePosMode) => {
    setPending(null)
    setActive(mode)
  }, [])
  const exit = useCallback(() => {
    setPending(null)
    setActive(null)
  }, [])
  const dismissPending = useCallback(() => {
    setPending(null)
  }, [])
  const value = useMemo(() => ({ pending, active, request, activate, exit, dismissPending }), [pending, active, request, activate, exit, dismissPending])

  return <TablePosContext.Provider value={value}>{children}</TablePosContext.Provider>
}

export const useTableCharge = (): TablePosValue => useContext(TablePosContext)
