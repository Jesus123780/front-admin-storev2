'use client'

import {
 createContext, type ReactNode, useCallback, useContext, useMemo, useState 
} from 'react'

/** A table tab waiting to be charged in the POS (the version the cashier saw). */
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

interface TableChargeValue {
  pending: PendingTableCharge | null
  /** Hands a tab to the POS and opens it. */
  request: (charge: PendingTableCharge) => void
  clear: () => void
}

const TableChargeContext = createContext<TableChargeValue>({ pending: null, request: () => {}, clear: () => {} })

/**
 * Bridge between the floor and the single POS instance of the layout: the
 * floor never builds its own cart, the POS loads the tab with useSales.
 */
export const TableChargeProvider = ({ children, openPos }: { children: ReactNode; openPos: () => void }) => {
  const [pending, setPending] = useState<PendingTableCharge | null>(null)
  const request = useCallback((charge: PendingTableCharge) => {
    setPending(charge)
    openPos()
  }, [openPos])
  const clear = useCallback(() => setPending(null), [])
  const value = useMemo(() => ({ pending, request, clear }), [pending, request, clear])

  return <TableChargeContext.Provider value={value}>{children}</TableChargeContext.Provider>
}

export const useTableCharge = (): TableChargeValue => useContext(TableChargeContext)
