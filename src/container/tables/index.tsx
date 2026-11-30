'use client'

import dynamic from 'next/dynamic'
import {
  type FloorTable,
  useSaveFloorLayout,
  useStore,
  useTableActivity,
  useTableFloor,
  useTableSessionActions,
  useTableSessionHistory
} from 'npm-pkg-hook'
import {
 type FloorTableView, TableFloor, TableSessionPanel 
} from 'pkg-components'
import {
 useContext, useMemo, useState 
} from 'react'

import { useAccess } from '../../context/AccessContext'
import { Context } from '../../context/Context'
import { useTableCharge } from '../../context/TableChargeContext'

// WebGL scene: loaded only when the 3D view is chosen (no SSR, separate chunk).
const FloorScene = dynamic(() => import('./floor3d/FloorScene'), {
  ssr: false,
  loading: () => <p style={{ padding: 16 }}>Cargando vista 3D…</p>
})

/** WebGL available (otherwise the 3D option is hidden and the 2D plan stays). */
const supportsWebGL = (): boolean => {
  try {
    const canvas = document.createElement('canvas')

    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'))
  } catch {
    return false
  }
}

const LIVE_LABEL: Record<string, string> = { live: '● En vivo', reconnecting: '○ Reconectando…', connecting: '○ Conectando…', idle: '○ Sin conexión' }

/**
 * Operational floor ("Salón"): live table status, open tabs, orders and actions.
 * Orders and charges reuse the layout's POS (catalog, extras, optionals, payment,
 * receipt): this screen never builds a cart of its own.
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
  const tablePos = useTableCharge()

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const { save: saveLayout, pending: savingLayout } = useSaveFloorLayout({ sendNotification })
  const [view, setView] = useState<'2d' | '3d'>('2d')
  const [webgl] = useState(() => typeof window !== 'undefined' && supportsWebGL())
  const floor = tables as FloorTable[]
  const selected = useMemo(() => floor.find(table => table.tableId === selectedId) ?? null, [floor, selectedId])
  const session = selected?.session ?? null
  // Recent tabs of a free table (no extra query while a tab is open).
  const { sessions: history } = useTableSessionHistory({ tableId: selectedId, limit: 5, skip: selectedId === null || session !== null })
  // 3D floor input: saved arrangement + the active lines of each open tab (served on the table).
  const floor3d = useMemo(() => floor.map(table => ({
    ...table,
    layout: (table as { layout?: unknown }).layout as never,
    items: (table.session?.items ?? [])
      .filter(item => item.status === 'ACTIVE')
      .map(item => ({ itemId: item.itemId, productName: item.productName, quantity: item.quantity }))
  })), [floor])
  const freeTables = useMemo(() => floor
    .filter(table => table.status === 'AVAILABLE' && table.tableId !== selectedId)
    .map(table => ({ tableId: table.tableId, tableName: table.tableName })), [floor, selectedId])

  const permissions = {
    open: can('tables', 'create'),
    update: can('tables', 'update'),
    cancel: can('tables', 'cancel'),
    approve: can('tables', 'approve'),
    charge: can('orders', 'create')
  }
  const versioned = session !== null ? { sessionId: session.sessionId, expectedVersion: session.version } : null
  const close = () => { setSelectedId(null) }

  const viewSwitch = webgl && (
    <div role='group' aria-label='Tipo de vista' style={{ display: 'inline-flex', padding: 3, gap: 2, borderRadius: 10, background: '#f0f0f2' }}>
      {(['2d', '3d'] as const).map(option => (
        <button
          aria-pressed={view === option}
          key={option}
          onClick={() => { setView(option) }}
          style={{ border: 0, padding: '6px 12px', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer', background: view === option ? '#fff' : 'transparent', color: view === option ? '#222' : '#6b6b6b' }}
          type='button'
        >
          {option === '2d' ? 'Plano' : 'Vista 3D'}
        </button>
      ))}
    </div>
  )

  return (
    <>
      {view === '3d' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '16px 24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 18, fontWeight: 700 }}>Salón</span>
            {viewSwitch}
          </div>
          <FloorScene
            canEdit={can('settings', 'update')}
            onSave={changes => saveLayout(changes)}
            onSelect={tableId => { setSelectedId(tableId) }}
            saving={savingLayout}
            selectedTableId={selectedId}
            tables={floor3d}
          />
        </div>
      )}
      {view === '2d' && <TableFloor
        tables={tables as FloorTableView[]}
        loading={loading}
        error={error !== null && error !== undefined ? 'No fue posible cargar el salón.' : null}
        onRetry={() => { void refetch() }}
        selectedTableId={selectedId}
        onSelect={table => { setSelectedId(table.tableId) }}
        actions={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 12 }}>
            <span role='status' aria-live='polite' style={{ fontSize: 'var(--font-size-sm)', color: liveStatus === 'live' ? 'var(--color-text-success)' : 'var(--color-text-gray-light)' }}>
              {LIVE_LABEL[liveStatus] ?? LIVE_LABEL.idle}
            </span>
            {viewSwitch}
          </span>
        }
      />}

      <TableSessionPanel
        open={selected !== null}
        onClose={close}
        table={selected as FloorTableView | null}
        session={session}
        freeTables={freeTables}
        can={permissions}
        pending={actions.pending}
        history={history}
        saleHref={reference => `/orders/${encodeURIComponent(reference)}`}
        onOpenSession={({ guests, note }) => {
          if (selected === null) {return}
          void actions.open({ tableId: selected.tableId, guests, note: note.trim() === '' ? null : note })
        }}
        onAddProducts={() => {
          if (session === null || selected === null) {return}
          tablePos.request({ kind: 'order', sessionId: session.sessionId, tableId: selected.tableId, tableName: selected.tableName })
          close()
        }}
        onCharge={() => {
          if (session === null || selected === null) {return}
          tablePos.request({
            kind: 'charge',
            sessionId: session.sessionId,
            tableId: selected.tableId,
            tableName: selected.tableName,
            version: session.version,
            clientId: session.clientId ?? null,
            items: session.items
          })
          close()
        }}
        onRequestBill={() => { if (versioned !== null && session !== null) {void actions.requestBill(versioned, session)} }}
        onReopen={() => { if (versioned !== null && session !== null) {void actions.reopen(versioned, session)} }}
        onUpdateGuests={guests => { if (versioned !== null) {void actions.update({ ...versioned, guests })} }}
        onVoidItem={(itemId, reason) => { if (versioned !== null) {void actions.voidItem({ ...versioned, itemId, reason })} }}
        onTransfer={toTableId => {
          if (versioned === null || selected === null) {return}
          void actions.transfer({ ...versioned, toTableId, fromTableId: selected.tableId }).then((result: { success: boolean }) => {
            if (result.success) {setSelectedId(toTableId)}
          })
        }}
        onCancel={reason => { if (versioned !== null) {void actions.cancel({ ...versioned, reason: reason === '' ? null : reason })} }}
        onReprice={() => { if (versioned !== null) {void actions.reprice(versioned)} }}
        onPrintBill={() => { if (session !== null) {void actions.printBill(session.sessionId)} }}
        onPrintOrder={orderNumber => { if (session !== null) {void actions.printOrder(session.sessionId, orderNumber)} }}
      />
    </>
  )
}
