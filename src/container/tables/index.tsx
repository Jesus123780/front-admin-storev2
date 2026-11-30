'use client'

import {
  type FloorTable,
  useProductsFood,
  useStore,
  useTableActivity,
  useTableFloor,
  useTableSessionActions,
  useTableSessionHistory
} from 'npm-pkg-hook'
import {
 type FloorTableView, TableFloor, TableOrderComposer, TableSessionPanel 
} from 'pkg-components'
import {
 useContext, useMemo, useState 
} from 'react'

import { useAccess } from '../../context/AccessContext'
import { Context } from '../../context/Context'
import { useTableCharge } from '../../context/TableChargeContext'

/**
 * Operational floor ("Salón"): live table status, open tabs and their orders.
 * Data and permissions come from the backend; realtime keeps every device in sync.
 */
export const TablesFloor = () => {
  const { sendNotification } = useContext(Context)
  const { can } = useAccess()
  const [store] = useStore()
  const storeId = (store as { idStore?: string } | null)?.idStore ?? null
  const { tables, loading, error, refetch } = useTableFloor()
  // One realtime subscription for the whole screen.
  const { status: liveStatus } = useTableActivity({ storeId })
  const actions = useTableSessionActions({ sendNotification })
  const tableCharge = useTableCharge()

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [composing, setComposing] = useState(false)
  const selected = useMemo(() => (tables as FloorTable[]).find(table => table.tableId === selectedId) ?? null, [tables, selectedId])
  const session = selected?.session ?? null
  // Recent tabs of a free table (no extra query while a tab is open).
  const { sessions: history } = useTableSessionHistory({ tableId: selectedId, limit: 5, skip: selectedId === null || session !== null })

  const [productsFood, { loading: loadingProducts }] = useProductsFood({ max: 500, min: 0, callback: () => {} }) as [Array<{ pId: string; pName: string; ProPrice: number | string }>, { loading: boolean }]
  const products = useMemo(() => (productsFood ?? []).map(product => ({ pId: String(product.pId), name: String(product.pName), price: Number(product.ProPrice) || 0 })), [productsFood])
  const freeTables = useMemo(() => (tables as FloorTable[])
    .filter(table => table.status === 'AVAILABLE' && table.tableId !== selectedId)
    .map(table => ({ tableId: table.tableId, tableName: table.tableName })), [tables, selectedId])

  const permissions = {
    open: can('tables', 'create'),
    update: can('tables', 'update'),
    cancel: can('tables', 'cancel'),
    approve: can('tables', 'approve'),
    charge: can('orders', 'create')
  }
  const versioned = (session !== null && session !== undefined) ? { sessionId: session.sessionId, expectedVersion: session.version } : null

  const close = () => { setSelectedId(null); setComposing(false) }

  return (
    <>
      <TableFloor
        tables={tables as FloorTableView[]}
        loading={loading}
        error={(error !== null && error !== undefined) ? 'No fue posible cargar el salón.' : null}
        onRetry={() => { void refetch() }}
        actions={
          <span role='status' aria-live='polite' style={{ fontSize: 'var(--font-size-sm)', color: liveStatus === 'live' ? 'var(--color-text-success)' : 'var(--color-text-gray-light)' }}>
            {liveStatus === 'live' ? '● En vivo' : liveStatus === 'reconnecting' ? '○ Reconectando…' : '○ Conectando…'}
          </span>
        }
        selectedTableId={selectedId}
        onSelect={table => { setSelectedId(table.tableId); setComposing(false) }}
      />

      <TableSessionPanel
        open={(selected !== null && selected !== undefined)}
        onClose={close}
        table={selected as FloorTableView | null}
        session={session}
        freeTables={freeTables}
        can={permissions}
        pending={actions.pending}
        history={history}
        saleHref={reference => `/orders/${encodeURIComponent(reference)}`}
        onOpenSession={({ guests, note }) => {
          if ((selected === null || selected === undefined)) {return}
          void actions.open({ tableId: selected.tableId, guests, note: note.trim() === '' ? null : note })
        }}
        onAddProducts={() => setComposing(true)}
        onRequestBill={() => { if ((versioned !== null && versioned !== undefined) && (session !== null && session !== undefined)) {void actions.requestBill(versioned, session)} }}
        onReopen={() => { if ((versioned !== null && versioned !== undefined) && (session !== null && session !== undefined)) {void actions.reopen(versioned, session)} }}
        onUpdateGuests={guests => { if ((versioned !== null && versioned !== undefined)) {void actions.update({ ...versioned, guests })} }}
        onVoidItem={(itemId, reason) => { if ((versioned !== null && versioned !== undefined)) {void actions.voidItem({ ...versioned, itemId, reason })} }}
        onTransfer={toTableId => {
          if ((versioned === null || versioned === undefined) || (selected === null || selected === undefined)) {return}
          void actions.transfer({ ...versioned, toTableId, fromTableId: selected.tableId }).then((result: { success: boolean }) => {
            if (result.success) {setSelectedId(toTableId)}
          })
        }}
        onReprice={() => { if (versioned !== null && versioned !== undefined) {void actions.reprice(versioned)} }}
        onCancel={reason => { if ((versioned !== null && versioned !== undefined)) {void actions.cancel({ ...versioned, reason: reason === '' ? null : reason })} }}
        onCharge={() => {
          if ((session === null || session === undefined) || (selected === null || selected === undefined)) {return}
          tableCharge.request({
            sessionId: session.sessionId,
            tableId: selected.tableId,
            tableName: selected.tableName,
            version: session.version,
            clientId: session.clientId ?? null,
            items: session.items
          })
          close()
        }}
      >
        {composing && (session !== null && session !== undefined) && (
          <TableOrderComposer
            products={products}
            loading={loadingProducts}
            submitting={actions.pending.addItems === true}
            onCancel={() => setComposing(false)}
            onSubmit={lines => {
              void actions.addItems({ sessionId: session.sessionId, expectedVersion: session.version, items: lines }).then((result: { success: boolean }) => {
                if (result.success) {setComposing(false)}
              })
            }}
          />
        )}
      </TableSessionPanel>
    </>
  )
}
