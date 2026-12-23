'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  type PurchaseOrder, type PurchaseOrderInput, usePurchaseOrderMutations, useUser
} from 'npm-pkg-hook'
import {
  AwesomeModal, Button, formatNumber, Icon, Skeleton, Text
} from 'pkg-components'
import {
  type JSX, useContext, useEffect, useRef, useState
} from 'react'
import { createPortal } from 'react-dom'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { PurchaseGuide } from '../components/PurchaseGuide'
import { mediumDate, money } from '../invoices/invoice-format'
import styles from '../styles.module.css'
import {
  awaitingGoods, ORDER_STATUS, type OrderPermissions, orderUnits, relatedLinks
} from './order-list'
import { OrderHistory } from './OrderHistory'
import { OrderLines } from './OrderLines'
import ui from './orders.module.css'
import {
  OrderListState, OrdersPager, OrdersSummary, OrdersToolbar
} from './OrdersOverview'
import { OrdersTable, OrderTag } from './OrdersTable'
import { PurchaseOrderForm } from './PurchaseOrderForm'
import { ReceiveDialog } from './ReceiveDialog'
import { useOrdersList } from './useOrdersList'

type PurchaseOrderAction = 'approve' | 'cancel' | 'close'

/** Confirmación de las acciones que terminan la orden: piden motivo y explican la consecuencia. */
const END_ACTION_COPY: Record<'cancel' | 'close', { title: string, consequence: string, confirm: string }> = {
  cancel: {
    title: 'Cancelar la orden',
    consequence: 'La orden deja de esperar mercancía. No cambia tus existencias ni crea deuda. No se puede deshacer.',
    confirm: 'Sí, cancelar orden'
  },
  close: {
    title: 'Cerrar la orden',
    consequence: 'Se conserva lo recibido en tu inventario. Lo pendiente deja de esperarse. No se puede deshacer.',
    confirm: 'Sí, cerrar orden'
  }
}

/**
 * Órdenes de compra.
 *
 * Representan el compromiso comercial con el proveedor.
 * No generan movimientos de inventario ni contabilidad
 * por sí mismas.
 */
export const PurchaseOrdersView = (): JSX.Element => {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { sendNotification } = useContext(Context)
  const { can, canOperation, ready, storeId } = useAccess()
  const [sessionUser] = useUser('')
  const sessionUserId = (sessionUser as { id?: string | null } | null | undefined)?.id
  // Mismo ámbito con que lo escribe el catálogo del proveedor: comercio y usuario de la sesión.
  const catalogPrefillKey = storeId && sessionUserId ? `supplier-catalog-purchase-prefill:${storeId}:${sessionUserId}` : null
  const canRead = canOperation('purchaseOrders', 'QUERY')
  const model = useOrdersList(ready && canRead)
  const { list, detail, view, linked, showDetail } = model
  const mutations = usePurchaseOrderMutations()
  const permissions: OrderPermissions = {
    create: canOperation('createPurchaseOrder'),
    edit: canOperation('updatePurchaseOrder'),
    approve: canOperation('approvePurchaseOrder'),
    cancel: canOperation('cancelPurchaseOrder'),
    close: canOperation('closePurchaseOrder'),
    receive: canOperation('receiveGoods'),
    supplier: can('suppliers') && canOperation('thirdParties', 'QUERY') && canOperation('thirdParty', 'QUERY'),
    products: canOperation('supplierProducts', 'QUERY'),
    receipts: canOperation('goodsReceipts', 'QUERY') && canOperation('goodsReceipt', 'QUERY'),
    movements: canOperation('goodsReceiptMovements', 'QUERY'),
    invoices: canOperation('supplierInvoices', 'QUERY'),
    payables: canOperation('supplierPayables', 'QUERY')
  }
  const units = detail && orderUnits(detail)
  const links = detail ? relatedLinks(detail, permissions) : []

  const [editing, setEditing] =
    useState<{ order: PurchaseOrder | null, prefill?: { thirdPartyId: string, unitIds: string[] } } | null>(null)

  const [reason, setReason] = useState('')
  const [ending, setEnding] = useState<'cancel' | 'close' | null>(null)
  const acting = useRef(false)
  /** Una recepción quedó sin confirmar: hasta refrescar la orden no se permite recibir de nuevo (evita duplicarla). */
  const [verifyingReceipt, setVerifyingReceipt] = useState(false)
  // «No, mantenerla» reemplaza el panel por las acciones: el foco vuelve al botón que lo abrió.
  const endTrigger = useRef<HTMLButtonElement>(null)
  const restoreEndFocus = useRef(false)
  useEffect(() => {
    if (ending || !restoreEndFocus.current) {return}
    restoreEndFocus.current = false
    endTrigger.current?.focus()
  }, [ending])

  const [receiving, setReceiving] =
    useState<PurchaseOrder | null>(null)

  // Cada dirección se atiende una sola vez: un cambio de identidad de las dependencias no vuelve a crear el prefill ni reinicia el formulario.
  const handledQuery = useRef<string | null>(null)
  const queryKey = searchParams.toString()

  useEffect(() => {
    if (handledQuery.current === queryKey) {return}
    if (searchParams.get('catalog') !== '1') { handledQuery.current = queryKey; return }
    // Permisos o sesión aún cargando: se decide cuando estén disponibles.
    if (!ready || !catalogPrefillKey) {return}
    handledQuery.current = queryKey
    // Sin permiso no se abre el formulario: se limpia la selección y la dirección.
    const raw = canOperation('createPurchaseOrder') ? sessionStorage.getItem(catalogPrefillKey) : null
    if (raw) {
      try {
        const value = JSON.parse(raw) as { flow?: unknown, thirdPartyId?: unknown, unitIds?: unknown }
        // La selección para compra directa pertenece a otro formulario.
        if (value.flow === 'ORDER' && typeof value.thirdPartyId === 'string' && Array.isArray(value.unitIds) && value.unitIds.every(id => typeof id === 'string')) {
          setEditing({ order: null, prefill: { thirdPartyId: value.thirdPartyId, unitIds: value.unitIds as string[] } })
          return
        }
      } catch {
        sendNotification({ title: 'No se pudo recuperar la selección', description: 'Abre la orden de compra y agrega los productos nuevamente.', backgroundColor: 'warning' })
      }
    }
    sessionStorage.removeItem(catalogPrefillKey)
    router.replace('/purchases/orders')
  }, [canOperation, catalogPrefillKey, queryKey, ready, router, searchParams, sendNotification])

  const notify = (
    result: {
      success: boolean
      message: string | null
    } | undefined,
    ok: string
  ): boolean => {
    sendNotification({
      title: result?.success
        ? 'Compras'
        : 'No se pudo completar',

      description: result?.success
        ? ok
        : result?.message ?? 'Error inesperado',

      backgroundColor: result?.success
        ? 'success'
        : 'error'
    })

    return Boolean(result?.success)
  }

  const save = async (
    input: PurchaseOrderInput,
    key: string,
    order: PurchaseOrder | null
  ): Promise<boolean> => {
    const result = order
      ? await mutations.updatePurchaseOrder(
          order.id,
          input,
          order.updatedAt
        )
      : await mutations.createPurchaseOrder(
          key,
          input
        )

    return notify(
      result,
      order
        ? 'Orden actualizada'
        : 'Orden creada en borrador'
    )
  }

  const closeDetail = (): void => {
    showDetail(null)
    setReason('')
    setEnding(null)
  }

  const act = async (
    action: PurchaseOrderAction,
    order: PurchaseOrder
  ): Promise<void> => {
    // `saving` llega un render tarde: el ref bloquea el doble clic antes de que el botón se deshabilite.
    if (mutations.saving || acting.current || !permissions[action]) {return}

    if (action !== 'approve' && !reason.trim()) {return}

    acting.current = true
    let result: { success: boolean, message: string | null } | undefined
    try {
      result = action === 'approve'
        ? await mutations.approvePurchaseOrder(order.id, order.updatedAt)
        : action === 'cancel'
          ? await mutations.cancelPurchaseOrder(
              order.id,
              reason.trim()
            )
          : await mutations.closePurchaseOrder(
              order.id,
              reason.trim(),
              order.updatedAt
            )
    } catch {
      result = { success: false, message: 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.' }
    } finally {
      acting.current = false
    }

    const messages: Record<PurchaseOrderAction, string> = {
      approve: 'Orden aprobada',
      cancel: 'Orden cancelada',
      close: 'Orden cerrada'
    }

    if (notify(result, messages[action])) {
      closeDetail()
    }
  }
  if (!ready) {
    return (
      <section aria-label='Cargando órdenes de compra' className={ui.page} role='status'>
        <Skeleton borderRadius='12px' height={72} width='100%' />
        <Skeleton borderRadius='12px' height={240} width='100%' />
      </section>
    )
  }
  if (!canRead) {return <p className={ui.notice} role='alert'>No tienes permiso para consultar órdenes de compra.</p>}

  const canCancel = detail && ['DRAFT', 'APPROVED'].includes(detail.status) && permissions.cancel
  const canClose = detail && ['PARTIALLY_RECEIVED', 'RECEIVED'].includes(detail.status) && permissions.close
  const create = () => setEditing({ order: null })
  const empty = !list.loading && !list.errorMessage && !model.filtered && list.total === 0
  const guideAction = permissions.create && !mutations.saving
    ? { label: 'Crear una orden', description: 'Guárdala como borrador y revisa los precios antes de aprobar.', onClick: create }
    : undefined

  return (
    <section aria-busy={list.loading} aria-label='Órdenes de compra' className={ui.page}>
      <header className={ui.header}>
        <PurchaseGuide compact current='orders' pageAction={guideAction} />
        {permissions.create && !empty && (
          <Button
            borderRadius='9px'
            disabled={mutations.saving}
            iconName='IconPlus'
            iconSize={16}
            onClick={create}
            padding='0 16px'
            primary
            type='button'
          >
            Nueva orden
          </Button>
        )}
      </header>
      {!empty && <OrdersSummary model={model} canReceive={permissions.receive} />}
      {view.orderId && !detail && linked.errorMessage && (
        <div className={ui.notice} role='alert'>
          No se pudo abrir la orden. {linked.errorMessage}
          <button onClick={closeDetail} type='button'>Volver al listado</button>
        </div>
      )}
      <div className={ui.card}>
        {!empty && <OrdersToolbar model={model} />}
        {list.items.length > 0 && !list.errorMessage
          ? (
            <>
              <OrdersTable
                model={model}
                onEdit={order => setEditing({ order })}
                onEnd={(order, action) => { setReason(''); setEnding(action); showDetail(order.id) }}
                onReceive={setReceiving}
                permissions={permissions}
                saving={mutations.saving}
                verifying={verifyingReceipt}
              />
              <OrdersPager model={model} />
            </>
          )
          : <OrderListState model={model} onCreate={permissions.create && !mutations.saving ? create : undefined} />}
      </div>

      {/* En <body>: el `container` de la página atrapa el `position: fixed` y el fondo no cubre la pantalla. */}
      {typeof document !== 'undefined' && createPortal(
        <div className={ui.dialogs}>
          {/* Creación y edición */}

          {editing && <PurchaseOrderForm
            onClose={() => {
              setEditing(null)
              if (editing.prefill) {
                if (catalogPrefillKey) {sessionStorage.removeItem(catalogPrefillKey)}
                router.replace('/purchases/orders')
              }
            }}
            onSubmit={save}
            order={editing.order}
            prefill={editing.prefill}
            show
            submitting={mutations.saving}
          />}

          {/* Recepción de mercancía */}

          <ReceiveDialog
            onClose={() => setReceiving(null)}
            onUncertainOutcome={() => {
              setVerifyingReceipt(true)
              void Promise.allSettled([list.refetch(), model.counts.refetch()]).finally(() => setVerifyingReceipt(false))
            }}
            order={receiving}
          />

          {/* Detalle de la orden */}

          <AwesomeModal
            btnCancel
            btnConfirm={false}
            cancel='Volver'
            customHeight='auto'
            header
            onHide={closeDetail}
            preventClose={mutations.saving}
            padding={0}
            show={detail !== null}
            size={styles.dialog}
            title={detail ? `Orden #${detail.number}` : ''}
          >
            {detail && (
              <div className={`${styles.dialogBody} ${ui.detail}`}>

                {/* Encabezado del detalle */}

                <div className={styles.detailHeader}>
                  <div className={`${styles.detailHeading} ${ui.heading}`}>
                    <Text
                      size='xl'
                      weight='bold'
                    >
                      {detail.supplierName}
                    </Text>

                    <Text color='gray-dark' size='sm'>
                      Emitida el {mediumDate(detail.issueDate)}
                    </Text>

                    {detail.expectedDate && (
                      <Text color='gray-dark' size='sm'>
                        Entrega prevista el {mediumDate(detail.expectedDate)}
                      </Text>
                    )}
                  </div>

                  <OrderTag full status={detail.status} />
                </div>

                <p className={styles.statusHelp}>
                  {ORDER_STATUS[detail.status].help}
                  {awaitingGoods(detail.status) && units && (
                    <strong> Recibido {formatNumber(units.received)} de {formatNumber(units.ordered)} {units.ordered === 1 ? 'unidad' : 'unidades'}. {units.remaining === 1 ? 'Falta' : 'Faltan'} {formatNumber(units.remaining)}.</strong>
                  )}
                </p>
                {detail.notes && <p className={ui.notes}>{detail.notes}</p>}
                <div className={ui.related}>
                  <button
                    aria-expanded={view.history}
                    onClick={() => showDetail(detail.id, !view.history)}
                    type='button'
                  >
                    <Icon color='currentColor' icon='IconHistory' size={17} />
                    {view.history ? 'Ocultar historial' : 'Ver historial'}
                  </button>
                  {links.length > 0 && (
                    <details className={ui.documents}>
                      <summary>
                        <Icon color='currentColor' icon='IconBoxes' size={17} />
                        Proveedor y documentos
                        <Icon color='currentColor' icon='IconChevronDown' size={16} />
                      </summary>
                      <nav aria-label='Enlaces de la orden'>
                        {links.map(link => (
                          <Link href={link.href} key={link.key} prefetch={false}>
                            <Icon color='currentColor' icon={link.icon} size={17} />
                            {link.label}
                          </Link>
                        ))}
                      </nav>
                    </details>
                  )}
                </div>
                {view.history && <OrderHistory canRead={permissions.receipts} order={detail} />}
                <OrderLines order={detail} saving={mutations.saving} />

                {/* Resumen financiero */}

                <div className={styles.financialSummary}>
                  <div className={styles.summaryRow}>
                    <Text color='gray-dark'>
                      Subtotal
                    </Text>

                    <span className={styles.numericValue}>
                      {money(detail.subtotal)}
                    </span>
                  </div>

                  <div className={styles.summaryRow}>
                    <Text color='gray-dark'>
                      Impuestos
                    </Text>

                    <span className={styles.numericValue}>
                      {money(detail.tax)}
                    </span>
                  </div>

                  <div className={styles.summaryTotal}>
                    <Text weight='bold'>
                      Total estimado
                    </Text>

                    <span className={styles.numericValue}>
                      <Text size='xl' weight='bold'>
                        {money(detail.total)}
                      </Text>
                    </span>
                  </div>

                  <Text color='gray-dark' size='sm'>
                    Con los costos de la orden. El valor final lo define la factura del proveedor.
                  </Text>
                </div>

                {/* Motivo registrado */}

                {detail.closeReason && (!view.history || !detail.closedAt) && (
                  <div className={styles.reasonContainer}>
                    <Text size='sm' weight='bold'>
                      Motivo registrado
                    </Text>

                    <Text color='gray-dark'>
                      {detail.closeReason}
                    </Text>
                  </div>
                )}

                {/* Confirmación de cancelar o cerrar: motivo obligatorio y consecuencia explícita */}

                {ending && (
                  <div className={styles.endPanel} role='group' aria-label={END_ACTION_COPY[ending].title}>
                    <Text weight='bold'>{END_ACTION_COPY[ending].title}</Text>
                    <Text color='gray-dark' size='sm'>{END_ACTION_COPY[ending].consequence}</Text>
                    <label className={styles.field} htmlFor='purchase-order-reason'>
                      <span>Motivo (obligatorio)</span>
                      <input
                        autoFocus
                        className={styles.reason}
                        disabled={mutations.saving}
                        id='purchase-order-reason'
                        maxLength={300}
                        onChange={event => {
                          setReason(event.target.value)
                        }}
                        placeholder={ending === 'cancel' ? 'Ej. El proveedor no tiene el producto' : 'Ej. El proveedor no enviará lo que falta'}
                        value={reason}
                      />
                    </label>
                    <div className={`${styles.actionsRow} ${styles.detailActions}`}>
                      <Button
                        disabled={mutations.saving}
                        onClick={() => {
                          restoreEndFocus.current = true
                          setEnding(null)
                          setReason('')
                        }}
                      >
                        No, mantenerla
                      </Button>
                      <Button
                        disabled={!reason.trim() || mutations.saving}
                        onClick={() => {
                          void act(ending, detail)
                        }}
                        primary
                      >
                        {mutations.saving ? 'Guardando…' : END_ACTION_COPY[ending].confirm}
                      </Button>
                    </div>
                  </div>
                )}

                {/* Acciones: una principal según el estado */}

                {!ending && (
                  <div className={`${styles.actionsRow} ${styles.detailActions}`}>
                    {(canCancel || canClose) && (
                      <button
                        className={styles.dangerLink}
                        disabled={mutations.saving}
                        ref={endTrigger}
                        onClick={() => {
                          setEnding(canCancel ? 'cancel' : 'close')
                        }}
                        type='button'
                      >
                        {canCancel ? 'Cancelar orden' : 'Cerrar orden'}
                      </button>
                    )}

                    {detail.status === 'DRAFT' &&
                      permissions.edit && (
                        <Button
                          disabled={mutations.saving}
                          onClick={() => {
                            setEditing({ order: detail })
                            closeDetail()
                          }}
                        >
                          Editar
                        </Button>
                      )}

                    {awaitingGoods(detail.status) && !!units?.remaining && permissions.receive && (
                        <Button
                          primary
                          disabled={mutations.saving || verifyingReceipt}
                          onClick={() => {
                            setReceiving(detail)
                            closeDetail()
                          }}
                        >
                          {detail.status === 'PARTIALLY_RECEIVED' ? 'Completar recepción' : 'Recibir mercancía'}
                        </Button>
                      )}

                    {detail.status === 'DRAFT' &&
                      permissions.approve && (
                        <Button
                          primary
                          disabled={mutations.saving}
                          onClick={() => {
                            void act('approve', detail)
                          }}
                        >
                          {mutations.saving ? 'Aprobando…' : 'Aprobar orden'}
                        </Button>
                      )}
                  </div>
                )}
              </div>
            )}
          </AwesomeModal>
        </div>,
        document.body
      )}
    </section>
  )
}
