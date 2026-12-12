'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import {
  PURCHASE_ORDER_STATUS_LABEL,
  type PurchaseOrder,
  type PurchaseOrderInput,
  type PurchaseOrderStatus,
  usePurchaseOrderMutations,
  usePurchaseOrders,
  useUser
} from 'npm-pkg-hook'
import {
  AwesomeModal,
  Button,
  Section,
  StatusTag,
  Table,
  TableCell,
  Text
} from 'pkg-components'
import {
  type ComponentProps,
  type JSX,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import styles from '../styles.module.css'
import { PurchaseOrderForm } from './PurchaseOrderForm'
import { ReceiveDialog } from './ReceiveDialog'

type TableColumn = ComponentProps<typeof Table>['titles'][number]
type PurchaseOrderLine = PurchaseOrder['lines'][number]
type PurchaseOrderAction = 'approve' | 'cancel' | 'close'

const STATUS_TONE: Record<
  PurchaseOrderStatus,
  'success' | 'pending' | 'progress' | 'review' | 'failed'
> = {
  DRAFT: 'pending',
  APPROVED: 'progress',
  PARTIALLY_RECEIVED: 'review',
  RECEIVED: 'success',
  CLOSED: 'success',
  CANCELLED: 'failed'
}

const STATUS_FILTERS = [
  null,
  'DRAFT',
  'APPROVED',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CLOSED',
  'CANCELLED'
] as const

const ORDER_COLUMNS: TableColumn[] = [
  {
    id: 'number',
    key: 'number',
    name: '# Orden',
    width: '120px',
    minWidth: 100,
    maxWidth: 200,
    justify: 'flex-start',
    dataType: 'text',
    sortable: false
  },
  {
    id: 'supplierName',
    key: 'supplierName',
    name: 'Proveedor',
    width: '1.5fr',
    minWidth: 180,
    maxWidth: 500,
    justify: 'flex-start',
    dataType: 'text',
    sortable: false
  },
  {
    id: 'issueDate',
    key: 'issueDate',
    name: 'Fecha de emisión',
    width: '160px',
    minWidth: 140,
    maxWidth: 300,
    justify: 'center',
    dataType: 'date',
    displayFormat: 'auto',
    sortable: false
  },
  {
    id: 'expectedDate',
    key: 'expectedDate',
    name: 'Fecha esperada',
    width: '160px',
    minWidth: 140,
    maxWidth: 300,
    justify: 'center',
    dataType: 'date',
    displayFormat: 'auto',
    sortable: false
  },
  {
    id: 'total',
    key: 'total',
    name: 'Total estimado',
    width: '170px',
    minWidth: 150,
    maxWidth: 300,
    justify: 'flex-end',
    dataType: 'number',
    sortable: false
  },
  {
    id: 'status',
    key: 'status',
    name: 'Estado',
    width: '190px',
    minWidth: 160,
    maxWidth: 300,
    justify: 'center',
    dataType: 'text',
    sortable: false
  }
]

const LINE_COLUMNS: TableColumn[] = [
  {
    id: 'unitName',
    key: 'unitName',
    name: 'Producto',
    width: '1.5fr',
    minWidth: 180,
    maxWidth: 500,
    justify: 'flex-start',
    dataType: 'text'
  },
  {
    id: 'qtyOrdered',
    key: 'qtyOrdered',
    name: 'Pedido',
    width: '100px',
    minWidth: 80,
    maxWidth: 180,
    justify: 'center',
    dataType: 'number'
  },
  {
    id: 'qtyReceived',
    key: 'qtyReceived',
    name: 'Recibido',
    width: '100px',
    minWidth: 80,
    maxWidth: 180,
    justify: 'center',
    dataType: 'number'
  },
  {
    id: 'unitPrice',
    key: 'unitPrice',
    name: 'Precio unitario',
    width: '150px',
    minWidth: 130,
    maxWidth: 250,
    justify: 'flex-end',
    dataType: 'number'
  },
  {
    id: 'base',
    key: 'base',
    name: 'Base gravable',
    width: '150px',
    minWidth: 130,
    maxWidth: 250,
    justify: 'flex-end',
    dataType: 'number'
  },
  {
    id: 'tax',
    key: 'tax',
    name: 'Impuesto',
    width: '140px',
    minWidth: 120,
    maxWidth: 250,
    justify: 'flex-end',
    dataType: 'number'
  }
]

const moneyFormatter = new Intl.NumberFormat('es-CO', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2
})

const money = (value: string): string => {
  return `$ ${moneyFormatter.format(Number(value))}`
}

/**
 * Renderiza una celda del detalle de productos.
 */
const renderLineCell = (
  column: TableColumn,
  line: PurchaseOrderLine
): ReactNode => {
  switch (column.id ?? column.key) {
    case 'unitName':
      return (
        <Text weight='bold'>
          {line.unitName}
        </Text>
      )

    case 'qtyOrdered':
      return (
        <span className={styles.numericValue}>
          {line.qtyOrdered}
        </span>
      )

    case 'qtyReceived':
      return (
        <span className={styles.numericValue}>
          {line.qtyReceived}
        </span>
      )

    case 'unitPrice':
      return (
        <span className={styles.numericValue}>
          {money(line.unitPrice)}
        </span>
      )

    case 'base':
      return (
        <span className={styles.numericValue}>
          {money(line.base)}
        </span>
      )

    case 'tax':
      return (
        <span className={styles.numericValue}>
          {money(line.tax)}
        </span>
      )

    default:
      return '—'
  }
}

/**
 * Renderiza las filas del detalle de la orden.
 * Las columnas se recorren en su orden visual.
 */
const renderOrderLines = (
  data: PurchaseOrderLine[],
  tableTitles: TableColumn[],
  indexFirstElem: number
): JSX.Element[] => {
  return data.map((line, index) => (
    <Section
      columnWidth={tableTitles}
      key={line.id}
      odd
    >
      {tableTitles.map((column, columnIndex) => (
        <TableCell
          key={column.id ?? column.key ?? columnIndex}
          row={indexFirstElem + index}
          col={columnIndex}
          className={styles.purchaseCell}
          style={{
            justifyContent: column.justify ?? 'flex-start'
          }}
        >
          {renderLineCell(column, line)}
        </TableCell>
      ))}
    </Section>
  ))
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
  const { canOperation, ready, storeId } = useAccess()
  const [sessionUser] = useUser('')
  const sessionUserId = (sessionUser as { id?: string | null } | null | undefined)?.id
  // Mismo ámbito con que lo escribe el catálogo del proveedor: comercio y usuario de la sesión.
  const catalogPrefillKey = storeId && sessionUserId ? `supplier-catalog-purchase-prefill:${storeId}:${sessionUserId}` : null

  const [status, setStatus] =
    useState<PurchaseOrderStatus | null>(null)

  const [editing, setEditing] =
    useState<{ order: PurchaseOrder | null, prefill?: { thirdPartyId: string, unitIds: string[] } } | null>(null)

  const [detail, setDetail] =
    useState<PurchaseOrder | null>(null)

  const [reason, setReason] = useState('')

  const [receiving, setReceiving] =
    useState<PurchaseOrder | null>(null)

  const list = usePurchaseOrders({ status })
  const mutations = usePurchaseOrderMutations()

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

  const blocked = list.loading || mutations.saving

  /**
   * Conserva las órdenes originales.
   *
   * Table puede transformar las fechas cuando el usuario
   * modifica el formato visual de una columna.
   *
   * Las mutaciones y los formularios deben trabajar
   * siempre con los datos originales.
   */
  const ordersById = useMemo(() => {
    return new Map(
      list.items.map(order => [order.id, order])
    )
  }, [list.items])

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
          input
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
    setDetail(null)
    setReason('')
  }

  const openDetail = (order: PurchaseOrder): void => {
    setReason('')
    setDetail(order)
  }

  const act = async (
    action: PurchaseOrderAction,
    order: PurchaseOrder
  ): Promise<void> => {
    if (mutations.saving) {return}

    if (action !== 'approve' && !reason.trim()) {return}

    const result = action === 'approve'
      ? await mutations.approvePurchaseOrder(order.id)
      : action === 'cancel'
        ? await mutations.cancelPurchaseOrder(
            order.id,
            reason.trim()
          )
        : await mutations.closePurchaseOrder(
            order.id,
            reason.trim()
          )

    const messages: Record<PurchaseOrderAction, string> = {
      approve: 'Orden aprobada',
      cancel: 'Orden cancelada',
      close: 'Orden cerrada'
    }

    if (notify(result, messages[action])) {
      closeDetail()
    }
  }

  /**
   * Renderiza las celdas de la tabla principal.
   */
  const renderCell = (
    column: TableColumn,
    order: PurchaseOrder,
    formattedOrder: PurchaseOrder
  ): ReactNode => {
    switch (column.id ?? column.key) {
      case 'number':
        return (
          <button
            aria-label={`Ver orden de compra ${order.number}`}
            className={styles.orderReference}
            onClick={event => {
              event.stopPropagation()
              openDetail(order)
            }}
            type='button'
          >
            {order.number}
          </button>
        )

      case 'supplierName':
        return (
          <Text weight='bold'>
            {order.supplierName}
          </Text>
        )

      case 'issueDate':
        return (
          <span
            className={styles.dateValue}
            title={order.issueDate}
          >
            {formattedOrder.issueDate ?? '—'}
          </span>
        )

      case 'expectedDate':
        return (
          <span
            className={styles.dateValue}
            title={order.expectedDate ?? undefined}
          >
            {formattedOrder.expectedDate ?? '—'}
          </span>
        )

      case 'total':
        return (
          <span className={styles.numericValue}>
            <Text weight='bold'>
              {money(order.total)}
            </Text>
          </span>
        )

      case 'status':
        return (
          <StatusTag
            label={PURCHASE_ORDER_STATUS_LABEL[order.status]}
            size='sm'
            tone={STATUS_TONE[order.status]}
          />
        )

      default:
        return '—'
    }
  }

  /**
   * Renderiza las filas utilizando Section.
   *
   * Table entrega las columnas en su orden visual
   * porque reorderBodyChildren está deshabilitado.
   */
  const renderBody = (
    data: PurchaseOrder[],
    tableTitles: TableColumn[],
    indexFirstElem: number
  ): JSX.Element[] => {
    return data.map((formattedOrder, index) => {
      const order = ordersById.get(formattedOrder.id)
        ?? formattedOrder

      return (
        <Section
          className={styles.purchaseOrderRow}
          columnWidth={tableTitles}
          key={order.id}
          odd
          onClick={() => {
            openDetail(order)
          }}
        >
          {tableTitles.map((column, columnIndex) => (
            <TableCell
              key={column.id ?? column.key ?? columnIndex}
              row={indexFirstElem + index}
              col={columnIndex}
              className={styles.purchaseCell}
              style={{
                justifyContent:
                  column.justify ?? 'flex-start'
              }}
            >
              {renderCell(
                column,
                order,
                formattedOrder
              )}
            </TableCell>
          ))}
        </Section>
      )
    })
  }

  const canCancel = Boolean(
    detail &&
    ['DRAFT', 'APPROVED'].includes(detail.status) &&
    canOperation('cancelPurchaseOrder')
  )

  const canClose = Boolean(
    detail &&
    ['PARTIALLY_RECEIVED', 'RECEIVED'].includes(
      detail.status
    ) &&
    canOperation('cancelPurchaseOrder')
  )

  return (
    <section
      aria-busy={list.loading}
      className={styles.page}
    >
      <header className={styles.header}>
        <div>
          <Text
            as='h1'
            size='xl'
            weight='bold'
          >
            Órdenes de compra
          </Text>

          <Text color='gray-dark'>
            Lo que pides a tus proveedores.
            La mercancía entra al inventario solo al recibirla.
          </Text>
        </div>

        {canOperation('createPurchaseOrder') && (
          <Button
            primary
            disabled={mutations.saving}
            onClick={() => {
              setEditing({ order: null })
            }}
          >
            Nueva orden
          </Button>
        )}
      </header>

      {/* Filtros de estado */}

      <div className={styles.toolbar}>
        <div
          aria-label='Estado de la orden'
          className={styles.tabs}
          role='group'
        >
          {STATUS_FILTERS.map(value => (
            <button
              aria-pressed={status === value}
              className={styles.tab}
              key={value ?? 'all'}
              onClick={() => {
                setStatus(value)
              }}
              type='button'
            >
              {value
                ? PURCHASE_ORDER_STATUS_LABEL[value]
                : 'Todas'}
            </button>
          ))}
        </div>

        <Text color='gray-dark' size='sm'>
          {list.items.length}
          {' '}
          {list.items.length === 1 ? 'orden' : 'órdenes'}
        </Text>
      </div>

      {list.errorMessage && (
        <p
          className={styles.error}
          role='alert'
        >
          {list.errorMessage}
        </p>
      )}

      {/* Tabla principal */}

      <div className={styles.tableContainer}>
        <Table
          data={list.items}
          titles={ORDER_COLUMNS}
          loading={list.loading}
          renderBody={renderBody}

          header
          pointer
          checkbox={false}

          enableColumnDrag={!blocked}
          enableColumnResize={!blocked}
          enableKeyboardNav
          enableColumnFormatting

          autoDetectColumnTypes={false}
          multiColumnSort={false}

          minColumnWidth={72}
          maxColumnWidth={600}

          columnStorageKey='purchase.orders.columns.v1'

          reorderBodyChildren={false}
        />

        {!list.loading &&
          !list.errorMessage &&
          list.items.length === 0 && (
            <div
              className={styles.tableEmpty}
              role='status'
            >
              <Text weight='bold'>
                No hay órdenes de compra
              </Text>

              <Text color='gray-dark' size='sm'>
                {status
                  ? 'No hay órdenes disponibles para este estado.'
                  : 'Las órdenes que registres aparecerán aquí.'}
              </Text>
            </div>
          )}
      </div>

      {/* Creación y edición */}

      <PurchaseOrderForm
        onClose={() => {
          setEditing(null)
          if (editing?.prefill) {
            if (catalogPrefillKey) {sessionStorage.removeItem(catalogPrefillKey)}
            router.replace('/purchases/orders')
          }
        }}
        onSubmit={save}
        order={editing?.order ?? null}
        prefill={editing?.prefill}
        show={editing !== null}
        submitting={mutations.saving}
      />

      {/* Recepción de mercancía */}

      <ReceiveDialog
        onClose={() => setReceiving(null)}
        order={receiving}
      />

      {/* Detalle de la orden */}

      <AwesomeModal
        btnCancel
        btnConfirm={false}
        cancel='Cerrar'
        customHeight='auto'
        header
        onHide={closeDetail}
        padding={0}
        show={detail !== null}
        size={styles.dialog}
        title={detail ? `Orden #${detail.number}` : ''}
      >
        {detail && (
          <div className={styles.dialogBody}>

            {/* Encabezado del detalle */}

            <div className={styles.detailHeader}>
              <div className={styles.detailHeading}>
                <Text
                  size='xl'
                  weight='bold'
                >
                  {detail.supplierName}
                </Text>

                <Text color='gray-dark' size='sm'>
                  Emitida el {detail.issueDate}
                </Text>

                {detail.expectedDate && (
                  <Text color='gray-dark' size='sm'>
                    Recepción esperada: {detail.expectedDate}
                  </Text>
                )}
              </div>

              <StatusTag
                label={PURCHASE_ORDER_STATUS_LABEL[detail.status]}
                size='sm'
                tone={STATUS_TONE[detail.status]}
              />
            </div>

            {/* Productos de la orden */}

            <div className={styles.tableContainer}>
              <Text weight='bold'>
                Productos de la orden
              </Text>

              <Table
                data={detail.lines}
                titles={LINE_COLUMNS}
                renderBody={renderOrderLines}

                header
                checkbox={false}
                pointer={false}

                enableColumnDrag={!mutations.saving}
                enableColumnResize={!mutations.saving}
                enableKeyboardNav
                enableColumnFormatting={false}

                autoDetectColumnTypes={false}
                multiColumnSort={false}

                minColumnWidth={72}
                maxColumnWidth={600}

                columnStorageKey='purchase.order.lines.columns.v1'

                reorderBodyChildren={false}
              />
            </div>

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
                Importe estimado de la orden de compra.
              </Text>
            </div>

            {/* Motivo registrado */}

            {detail.closeReason && (
              <div className={styles.reasonContainer}>
                <Text size='sm' weight='bold'>
                  Motivo registrado
                </Text>

                <Text color='gray-dark'>
                  {detail.closeReason}
                </Text>
              </div>
            )}

            {/* Motivo de cancelación o cierre */}

            {(canCancel || canClose) && (
              <div className={styles.reasonContainer}>
                <label htmlFor='purchase-order-reason'>
                  <Text size='sm' weight='bold'>
                    {canCancel
                      ? 'Motivo de cancelación'
                      : 'Motivo de cierre'}
                  </Text>
                </label>

                <input
                  id='purchase-order-reason'
                  className={styles.reason}
                  disabled={mutations.saving}
                  onChange={event => {
                    setReason(event.target.value)
                  }}
                  placeholder='Describe el motivo'
                  value={reason}
                />
              </div>
            )}

            {/* Acciones */}

            <div className={styles.actionsRow}>
              {detail.status === 'DRAFT' &&
                canOperation('updatePurchaseOrder') && (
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

              {['APPROVED', 'PARTIALLY_RECEIVED'].includes(
                detail.status
              ) &&
                canOperation('receiveGoods') && (
                  <Button
                    primary
                    disabled={mutations.saving}
                    onClick={() => {
                      setReceiving(detail)
                      closeDetail()
                    }}
                  >
                    Recibir mercancía
                  </Button>
                )}

              {detail.status === 'DRAFT' &&
                canOperation('approvePurchaseOrder') && (
                  <Button
                    primary
                    disabled={mutations.saving}
                    onClick={() => {
                      void act('approve', detail)
                    }}
                  >
                    Aprobar
                  </Button>
                )}

              {canCancel && (
                <Button
                  disabled={
                    !reason.trim() ||
                    mutations.saving
                  }
                  onClick={() => {
                    void act('cancel', detail)
                  }}
                >
                  Cancelar orden
                </Button>
              )}

              {canClose && (
                <Button
                  disabled={
                    !reason.trim() ||
                    mutations.saving
                  }
                  onClick={() => {
                    void act('close', detail)
                  }}
                >
                  Cerrar orden
                </Button>
              )}
            </div>
          </div>
        )}
      </AwesomeModal>
    </section>
  )
}
