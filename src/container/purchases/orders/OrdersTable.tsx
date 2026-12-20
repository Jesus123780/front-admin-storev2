'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { PURCHASE_ORDER_STATUS_LABEL, type PurchaseOrder } from 'npm-pkg-hook'
import {
  DropdownMenu, formatExactMoney, formatNumber, Icon, ProgressMeter, Section, StatusTag, Table, TableCell, type TableTitleColumn
} from 'pkg-components'
import {
  type ComponentProps, type ReactNode, useMemo, useRef, useState
} from 'react'

import { mediumDate } from '../invoices/invoice-format'
import {
  deliveryHint, ORDER_STATUS, type OrderPermissions, orderUnits, PAGE_SIZE, primaryAction, relatedLinks
} from './order-list'
import styles from './orders.module.css'
import type { OrdersList } from './useOrdersList'

const COLUMNS: TableTitleColumn[] = [
  { id: 'number', key: 'number', name: 'Orden', width: '0.59fr', minWidth: 72, maxWidth: 160 },
  { id: 'supplier', key: 'supplierName', name: 'Proveedor', width: '1.28fr', minWidth: 108 },
  { id: 'issue', key: 'issueDate', name: 'Emisión', width: '0.96fr', minWidth: 108, dataType: 'date', displayFormat: 'auto' },
  { id: 'expected', key: 'expectedDate', name: 'Fecha prevista', width: '1fr', minWidth: 148, dataType: 'date', displayFormat: 'auto' },
  { id: 'progress', name: 'Recepción', width: '0.94fr', minWidth: 98 },
  { id: 'total', key: 'total', name: 'Estimado', width: '1.12fr', minWidth: 108, justify: 'flex-end', dataType: 'number' },
  { id: 'status', key: 'status', name: 'Estado', width: '0.96fr', minWidth: 108, justify: 'center' },
  { id: 'actions', name: 'Acciones', width: '1.61fr', minWidth: 190, maxWidth: 238, justify: 'center', draggable: false }
]

interface TableProps {
  model: OrdersList
  permissions: OrderPermissions
  saving: boolean
  verifying: boolean
  onEdit: (order: PurchaseOrder) => void
  onReceive: (order: PurchaseOrder) => void
  onEnd: (order: PurchaseOrder, action: 'cancel' | 'close') => void
}

interface MenuAnchor {
  id: string
  position: { x: number, y: number }
}

export const OrderTag = ({ status, full = false }: { status: PurchaseOrder['status'], full?: boolean }) => (
  <StatusTag
    icon={ORDER_STATUS[status].icon}
    tone={ORDER_STATUS[status].tone}
    className={styles.tag}
    label={!full && status === 'PARTIALLY_RECEIVED' ? 'Parcial' : PURCHASE_ORDER_STATUS_LABEL[status]}
    title={PURCHASE_ORDER_STATUS_LABEL[status]}
  />
)

const ReceiptProgress = ({ order }: { order: PurchaseOrder }) => {
  const units = orderUnits(order)
  if (!units) {return <span className={styles.muted}>Sin cantidades</span>}
  const { ordered, received } = units
  if (order.status === 'CANCELLED' || order.status === 'DRAFT') {
    return <span className={styles.muted}>{order.status === 'DRAFT' ? 'Sin aprobar' : 'No aplica'}</span>
  }
  const label = `${formatNumber(received)} de ${formatNumber(ordered)}`
  return (
    <div className={styles.meter} title={`${label} unidades recibidas`}>
      <ProgressMeter
        completeTone={order.status === 'CLOSED' ? 'neutral' : 'success'}
        label={label}
        max={ordered}
        value={received}
      />
    </div>
  )
}

const OrderDate = ({ order, formatted, today, expected }: { order: PurchaseOrder, formatted: PurchaseOrder, today: string, expected?: boolean }) => {
  const day = expected ? order.expectedDate : order.issueDate
  if (!day) {return <span className={styles.muted}>{expected ? 'Sin programar' : 'Sin fecha'}</span>}
  const custom = expected ? formatted.expectedDate : formatted.issueDate
  const hint = expected ? deliveryHint(order, today) : null
  return (
    <span className={styles.stack}>
      <time dateTime={day} title={mediumDate(day)}>{custom && custom !== day ? custom : mediumDate(day)}</time>
      {hint && <span className={styles.hint} data-tone={hint.tone}><Icon color='currentColor' icon={hint.icon} size={14} />{hint.label}</span>}
    </span>
  )
}

export const OrdersTable = ({ model, permissions: can, saving, verifying, onEdit, onEnd, onReceive }: TableProps) => {
  const { list, view, today, showDetail } = model
  const router = useRouter()
  const [menu, setMenu] = useState<MenuAnchor | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  // El formato elegido en Table solo cambia la presentación. Los formularios reciben la orden original.
  const orders = useMemo(() => new Map(list.items.map(order => [order.id, order])), [list.items])
  // Reservar espacio para el importe completo, incluidos los centavos. La tabla calcula el ancho en píxeles.
  const totals = useMemo(() => new Map(list.items.map(order => [
    order.id, formatExactMoney(order.total, { currency: order.currency, hideZeroCents: true })
  ])), [list.items])
  const longest = Math.max(0, ...Array.from(totals.values(), value => value.length))
  const titles = useMemo(() => {
    if (longest <= 13) {return COLUMNS}
    const minWidth = 126 + Math.max(0, longest - 16) * 8
    return COLUMNS.map(column => column.id === 'total' ? { ...column, minWidth } : column)
  }, [longest])
  const selected = menu && orders.get(menu.id)
  const closeMenu = () => {
    setMenu(null)
    trigger.current?.focus({ preventScroll: true })
  }
  const menuItems = (order: PurchaseOrder): ComponentProps<typeof DropdownMenu>['options'] => {
    const links = relatedLinks(order, can)
    const canCancel = can.cancel && (order.status === 'DRAFT' || order.status === 'APPROVED')
    const canClose = can.close && (order.status === 'RECEIVED' || order.status === 'PARTIALLY_RECEIVED')
    return [
      { optionName: 'Ver detalle', icon: 'IconShowEye', action: () => showDetail(order.id) },
      { optionName: 'Ver historial', icon: 'IconHistory', action: () => showDetail(order.id, true) },
      ...links.map((link, index) => ({
        optionName: link.label,
        icon: link.icon,
        separatorBefore: index === 0 || link.key === 'receipts',
        action: () => router.push(link.href)
      })),
      ...(canCancel || canClose ? [{
        optionName: canCancel ? 'Cancelar orden' : 'Cerrar orden',
        icon: canCancel ? 'IconCancel' : 'IconArchive',
        action: () => onEnd(order, canCancel ? 'cancel' : 'close'),
        destructive: true,
        separatorBefore: true,
        disabled: saving
      }] : [])
    ]
  }

  const actions = (order: PurchaseOrder) => {
    const { kind, label } = primaryAction(order, can)
    const receive = kind === 'receive'
    const run = () => {
      if (kind === 'edit') {onEdit(order)}
      else if (kind === 'receive') {onReceive(order)}
      else if (kind === 'receipts') {
        const destination = relatedLinks(order, can).find(link => link.key === 'receipts')
        if (destination) {router.push(destination.href)}
      } else {showDetail(order.id, kind === 'history')}
    }
    return (
      <div className={styles.actions} role='group' aria-label={`Acciones de la orden ${order.number}`}>
        <button
          className={styles.action}
          data-priority={receive || kind === 'edit' ? 'active' : 'read'}
          disabled={saving || ((receive || kind === 'edit') && list.loading) || (receive && verifying)}
          onClick={run}
          type='button'
        >
          {label}
        </button>
        <button
          aria-expanded={menu?.id === order.id}
          aria-haspopup='menu'
          aria-label={`Más acciones de la orden ${order.number}`}
          className={styles.more}
          onClick={event => {
            const button = event.currentTarget
            const rect = button.getBoundingClientRect()
            trigger.current = button
            setMenu({ id: order.id, position: { x: rect.right, y: rect.bottom + 4 } })
          }}
          type='button'
        >
          <Icon color='currentColor' icon='IconDotsVertical' size={20} />
        </button>
      </div>
    )
  }

  const cell = (column: TableTitleColumn, order: PurchaseOrder, formatted: PurchaseOrder): ReactNode => {
    switch (column.id) {
      case 'number':
        return (
          <button
            aria-label={`Ver orden de compra ${order.number}`}
            className={styles.reference}
            onClick={() => showDetail(order.id)}
            type='button'
          >
            #{order.number}
          </button>
        )
      case 'supplier': {
        const name = order.supplierName || 'Proveedor sin nombre'
        const products = order.lines.length
        return (
          <span className={styles.stack}>
            {can.supplier
              ? <Link aria-label={`Ver proveedor ${name}`} className={styles.supplier} href={`/suppliers?${new URLSearchParams({ supplier: order.thirdPartyId })}`} prefetch={false} title={name}>{name}</Link>
              : <strong className={styles.supplier} title={name}>{name}</strong>}
            {products > 0 && <span className={styles.small}>{formatNumber(products)} {products === 1 ? 'producto' : 'productos'}</span>}
          </span>
        )
      }
      case 'issue':
      case 'expected':
        return <OrderDate expected={column.id === 'expected'} formatted={formatted} order={order} today={today} />
      case 'progress':
        return <ReceiptProgress order={order} />
      case 'total': {
        const value = totals.get(order.id) ?? ''
        return <span className={styles.amount} data-long={value.length > 13} data-wide={value.length > 16} title={value}>{value}</span>
      }
      case 'status':
        return <OrderTag status={order.status} />
      case 'actions':
        return actions(order)
      default:
        return null
    }
  }

  return (
    <>
      <Table
        autoDetectColumnTypes={false}
        checkbox={false}
        className={styles.table}
        columnStorageKey='purchase.orders.columns.v3'
        data={list.items}
        enableColumnDrag={!saving && !list.loading}
        enableColumnFormatting
        enableColumnResize={!saving && !list.loading}
        enableKeyboardNav
        header
        loading={list.loading}
        maxColumnWidth={600}
        minColumnWidth={72}
        pagination={{ currentPage: view.page, totalPages: model.pages, pageSize: PAGE_SIZE, mode: 'server' }}
        pointer
        renderBody={(rows: PurchaseOrder[], titles: TableTitleColumn[], first: number) => rows.map((formatted, index) => {
          const order = orders.get(formatted.id) ?? formatted
          return (
            <Section
              className={styles.row}
              columnWidth={titles}
              key={order.id}
              onClick={event => {
                if ((event.target as HTMLElement).closest('button, a') || window.getSelection()?.toString()) {return}
                showDetail(order.id)
              }}
            >
              {titles.map((column, col) => (
                <TableCell
                  className={`${styles.cell} ${styles[`col_${column.id}`]}`}
                  col={col}
                  key={column.id}
                  row={first + index}
                >
                  <span className={styles.mobileLabel}>{column.id === 'total' ? 'Total estimado' : column.name}</span>
                  {cell(column, order, formatted)}
                </TableCell>
              ))}
            </Section>
          )
        })}
        reorderBodyChildren={false}
        titles={titles}
      />
      {selected && (
        <DropdownMenu
          ariaLabel={`Acciones de la orden ${selected.number}`}
          heading={`Orden #${selected.number}`}
          onClose={closeMenu}
          options={menuItems(selected)}
          position={menu.position}
          show
        />
      )}
    </>
  )
}
