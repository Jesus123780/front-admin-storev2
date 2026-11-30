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
 * What the layout's single POS is doing for a table:
 * - charge: the tab is loaded in the cart and charged with the normal sale flow;
 * - order: the POS builds an order (products, extras, optionals, notes) that is
 *   sent to the tab instead of being charged.
 */
export type TablePosMode =
  | ({ kind: 'charge' } & PendingTableCharge)
  | { kind: 'order', sessionId: string, tableId: string, tableName: string }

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
}

const TablePosContext = createContext<TablePosValue>({ pending: null, active: null, request: () => {}, activate: () => {}, exit: () => {} })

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
  const value = useMemo(() => ({ pending, active, request, activate, exit }), [pending, active, request, activate, exit])

  return <TablePosContext.Provider value={value}>{children}</TablePosContext.Provider>
}

export const useTableCharge = (): TablePosValue => useContext(TablePosContext)
