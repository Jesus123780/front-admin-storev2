'use client'

import dynamic from 'next/dynamic'
import { usePathname, useRouter } from 'next/navigation'
import {
  type FloorTable,
  tableSessionTaxes,
  useSaveFloorLayout,
  useStore,
  useStoreTaxProfile,
  useTableActivity,
  useTableFloor,
  useTableSessionActions,
  useTableSessionAssignees,
  useTableSessionHistory,
  useTaxCategories
} from 'npm-pkg-hook'
import {
  AwesomeModal,
  type FloorTableView,
  getGlobalStyle,
  TableFloor,
  TableSessionPanel
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/organisms/AwesomeModal/constanst'
import {
 useContext, useEffect, useMemo, useState 
} from 'react'

import { useAccess } from '../../context/AccessContext'
import { Context } from '../../context/Context'
import { useTableCharge } from '../../context/TableChargeContext'
import { TableSeating } from '../seating'
import styles from './style.module.css'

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

const LIVE_LABEL: Record<string, string> = { live: 'En vivo', reconnecting: 'Reconectando…', connecting: 'Conectando…', idle: 'Sin conexión' }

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
  const router = useRouter()
  const pathname = usePathname()
  // Deep link "/tables?table=<id>" (p. ej. desde "N en pedidos" del POS): abre esa mesa una vez.
  // Se lee de window (no useSearchParams) para no exigir un Suspense en la página estática, y se
  // quita de la URL para que recargar o volver atrás no reabra una mesa que el usuario ya cerró.
  useEffect(() => {
    const tableId = new URLSearchParams(window.location.search).get('table')
    if (tableId === null) {return}
    if (/^[\w-]{1,64}$/.test(tableId)) {setSelectedId(tableId)}
    router.replace(pathname, { scroll: false })
  }, [router, pathname])
  const { save: saveLayout, pending: savingLayout } = useSaveFloorLayout({ sendNotification })
  const [view, setView] = useState<'2d' | '3d'>('2d')
  // Gestión de mesas (crear, crear varias, editar) en el mismo modal que usa Tienda.
  // `open` controla la visibilidad; el contenido sigue montado hasta que termina el cierre.
  const canManageTables = can('settings', 'update')
  const [seating, setSeating] = useState<{ open: boolean } | null>(null)
  const [webgl] = useState(() => typeof window !== 'undefined' && supportsWebGL())
  const floor = tables as FloorTable[]
  const selected = useMemo(() => floor.find(table => table.tableId === selectedId) ?? null, [floor, selectedId])
  const session = selected?.session ?? null
  // TAX-3.5: same tax rule as the POS (profile + catalog), only when the store has taxes enabled.
  const { profile: taxProfile } = useStoreTaxProfile()
  const { categories: taxCategories } = useTaxCategories({ skip: taxProfile?.taxEnabled !== true })
  const taxes = useMemo(() => {
    if (session === null || taxProfile?.taxEnabled !== true) { return undefined }
    const result = tableSessionTaxes(session.items, taxProfile, taxCategories, session.pendingTotal)
    // Unresolved (catalog loading / unknown code): show nothing rather than a wrong charge.
    return result.issue === '' ? result : undefined
  }, [session, taxProfile, taxCategories])
  // Recent tabs of a free table (no extra query while a tab is open). Only for a table that exists
  // in the floor: a deep-linked id waits for the floor (or never queries if it is unknown).
  const { sessions: history } = useTableSessionHistory({ tableId: selectedId, limit: 5, skip: selected === null || session !== null })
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

  // "Unificar mesas": the tab's group (own table first) and the tables that may join it or receive lines.
  // A joined table opens its group's tab, so tab operations always use the tab's OWN table.
  const groupTables = useMemo(() => session?.tables ?? (session !== null ? [{ tableId: session.tableId, tableName: selected?.tableName ?? '' }] : []),
    [session, selected?.tableName])
  const hostTableId = session?.tableId ?? selected?.tableId ?? null
  const hostTableName = groupTables.map(entry => entry.tableName).join(' + ') || (selected?.tableName ?? '')
  const outsideGroup = useMemo(() => {
    const inGroup = new Set(groupTables.map(entry => entry.tableId))

    // Restricted tabs belong to another employee: the backend refuses to touch them.
    return floor.filter(table => !inGroup.has(table.tableId) && table.status !== 'INACTIVE' && table.restricted !== true)
  }, [floor, groupTables])
  const joinCandidates = useMemo(() => outsideGroup
    // A table already joined to another tab must be separated there first.
    .filter(table => (table.linkedTo ?? null) === null)
    .map(table => ({
      tableId: table.tableId,
      tableName: table.tableName,
      occupied: (table.session ?? null) !== null,
      pendingTotal: table.session?.pendingTotal ?? null
    })), [outsideGroup])
  // linkedTo lets the panel say where lines really land ("Mesa 6 → cuenta de Mesa 9").
  const moveTargets = useMemo(() => outsideGroup.map(table => ({
    tableId: table.tableId,
    tableName: table.tableName,
    occupied: (table.session ?? null) !== null,
    linkedTo: table.linkedTo ?? null
  })), [outsideGroup])

  const permissions = {
    open: can('tables', 'create'),
    update: can('tables', 'update'),
    cancel: can('tables', 'cancel'),
    approve: can('tables', 'approve'),
    charge: can('orders', 'create')
  }
  const versioned = session !== null ? { sessionId: session.sessionId, expectedVersion: session.version } : null
  // Candidates only while a tab is open in the panel and the user can reassign (the backend denies it otherwise).
  const { assignees } = useTableSessionAssignees({ skip: !permissions.update || session === null })
  const close = () => { setSelectedId(null) }
  // A tab another employee handles (no tables.read_all): occupancy is visible, its detail is not.
  const select = (tableId: string) => {
    const target = tables.find(table => table.tableId === tableId)
    if (target?.restricted === true) {
      sendNotification({ title: 'Mesa ocupada', description: 'Esta cuenta la atiende otro empleado. Pide que te la asigne o a un administrador.', backgroundColor: 'warning' })
      return
    }
    setSelectedId(tableId)
  }

  const liveClass = liveStatus === 'live' ? styles.isLive : liveStatus === 'reconnecting' || liveStatus === 'connecting' ? styles.isReconnecting : ''
  const toolbar = (
    <span className={styles.toolbar}>
      {canManageTables && (
        <button
          className={styles.createButton}
          onClick={() => { setSeating({ open: true }) }}
          type='button'
        >
          <span aria-hidden>+</span> Crear mesas
        </button>
      )}
      <span aria-live='polite' className={`${styles.live} ${liveClass}`} role='status'>
        <span aria-hidden className={styles.liveDot} />
        {LIVE_LABEL[liveStatus] ?? LIVE_LABEL.idle}
      </span>
      {webgl && (
        <span aria-label='Tipo de vista' className={styles.switch} role='group'>
          {(['2d', '3d'] as const).map(option => (
            <button aria-pressed={view === option} className={view === option ? styles.active : ''} key={option} onClick={() => { setView(option) }} type='button'>
              {option === '2d' ? 'Plano' : 'Vista 3D'}
            </button>
          ))}
        </span>
      )}
    </span>
  )

  return (
    <>
      {view === '3d' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '16px 24px' }}>
          <div className={styles.header3d}>
            <span className={styles.title3d}>Salón</span>
            {toolbar}
          </div>
          <FloorScene
            canEdit={can('settings', 'update')}
            onSave={changes => saveLayout(changes)}
            onSelect={tableId => { select(tableId) }}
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
        onSelect={table => { select(table.tableId) }}
        actions={toolbar}
      />}

      <AwesomeModal
        footer={false}
        header
        onCancel={() => { setSeating(current => current === null ? null : { open: false }) }}
        onHide={() => { setSeating(null) }}
        padding={0}
        show={seating?.open === true}
        size={MODAL_SIZES.large}
        title='Gestionar mesas'
        zIndex={getGlobalStyle('--z-index-modal')}
      >
        {seating !== null && <TableSeating />}
      </AwesomeModal>

      <TableSessionPanel
        open={selected !== null && selected.restricted !== true}
        onClose={close}
        table={selected as FloorTableView | null}
        session={session}
        taxes={taxes}
        freeTables={freeTables}
        can={permissions}
        pending={actions.pending}
        history={history}
        saleHref={reference => `/orders/${encodeURIComponent(reference)}`}
        productHref={pId => `/products/edit?pId=${encodeURIComponent(pId)}`}
        onOpenSession={({ guests, note }) => {
          if (selected === null) {return}
          void actions.open({ tableId: selected.tableId, guests, note: note.trim() === '' ? null : note })
        }}
        onAddProducts={() => {
          if (session === null || selected === null) {return}
          tablePos.request({ kind: 'order', sessionId: session.sessionId, tableId: hostTableId ?? selected.tableId, tableName: hostTableName })
          close()
        }}
        onCharge={() => {
          if (session === null || selected === null) {return}
          tablePos.request({
            kind: 'charge',
            sessionId: session.sessionId,
            tableId: hostTableId ?? selected.tableId,
            tableName: hostTableName,
            version: session.version,
            clientId: session.clientId ?? null,
            items: session.items
          })
          close()
        }}
        onRequestBill={() => { if (versioned !== null && session !== null) {void actions.requestBill(versioned, session)} }}
        onReopen={() => { if (versioned !== null && session !== null) {void actions.reopen(versioned, session)} }}
        onUpdateGuests={guests => { if (versioned !== null) {void actions.update({ ...versioned, guests })} }}
        onVoidItem={(itemId, reason) => versioned === null ? false : actions.voidItem({ ...versioned, itemId, reason }).then((result: { success: boolean }) => result.success)}
        onTransfer={toTableId => {
          if (versioned === null || selected === null) {return false}
          return actions.transfer({ ...versioned, toTableId, fromTableId: hostTableId ?? selected.tableId }).then((result: { success: boolean }) => {
            if (result.success) {setSelectedId(toTableId)}
            return result.success
          })
        }}
        onCancel={reason => versioned === null ? false : actions.cancel({ ...versioned, reason: reason === '' ? null : reason }).then((result: { success: boolean }) => result.success)}
        onReprice={() => { if (versioned !== null) {void actions.reprice(versioned)} }}
        onPrintBill={() => { if (session !== null) {void actions.printBill(session.sessionId)} }}
        onPrintOrder={orderNumber => { if (session !== null) {void actions.printOrder(session.sessionId, orderNumber)} }}
        assignees={assignees}
        onAssign={assignee => versioned === null ? false : actions.assign({ ...versioned, assignee }).then((result: { success: boolean }) => result.success)}
        groupTables={groupTables}
        joinCandidates={joinCandidates}
        moveTargets={moveTargets}
        onJoinTables={tableIds => {
          if (versioned === null) {return false}
          // Version of each tab being merged, as the user saw it: a tab changed meanwhile is rejected.
          const expectedVersions = Object.fromEntries(floor
            .filter(table => tableIds.includes(table.tableId) && (table.session ?? null) !== null)
            .map(table => [table.session!.sessionId, table.session!.version]))
          return actions.joinTables({ ...versioned, tableIds, expectedVersions }).then((result: { success: boolean }) => result.success)
        }}
        onUnlinkTable={tableId => {
          if (versioned === null) {return}
          void actions.unlinkTable({ ...versioned, tableId }).then((result: { success: boolean }) => {
            // The freed table no longer shows this tab.
            if (result.success && selectedId === tableId) {setSelectedId(hostTableId)}
          })
        }}
        onMoveItems={(itemIds, toTableId) => versioned === null ? false : actions.moveItems({ ...versioned, itemIds, toTableId }).then((result: { success: boolean }) => result.success)}
      />
    </>
  )
}
