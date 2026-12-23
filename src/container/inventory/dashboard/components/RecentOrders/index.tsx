'use client'

import { useApolloClient } from '@apollo/client'
import { type RecentOrderRow, useOrderStatusTypes, useRecentOrders } from 'npm-pkg-hook'
import {
  CursorPagination,
  formatNumber,
  SearchBar,
  Section,
  SegmentedControl,
  Skeleton,
  StatusTag,
  Table,
  TableCell,
  Text,
  useElementWidth
} from 'pkg-components'
import {
  useEffect,
  useMemo,
  useState
} from 'react'

import { useAccess } from '../../../../../context/AccessContext'
import { useRefreshOnSales } from '../../../../../hooks/useRefreshOnSales'
import { formatCount, formatCurrency, formatDate } from '../../utils/format'
import { WidgetError } from '../WidgetError'
import {
  COLUMNS,
  discountMetaOf,
  errorKindOf,
  layoutFor,
  type OrderStatusTypeLike,
  rangeLabelOf,
  type RecentOrdersColumn,
  type RecentOrdersLayout,
  statesOf,
  STATUS_FILTERS,
  type StatusFilterId,
  statusTagOf
} from './recentOrders'
import styles from './styles.module.css'

const PAGE_SIZE = 6
const DEBOUNCE_MS = 300

interface RecentOrdersProps {
  /** DashboardFilterInput of the active period (preset/dates/timezone). */
  baseFilter: { timezone?: string } & Record<string, unknown>
  /** ISO currency code. */
  currency?: string
}

const percent = (value: number): string => formatNumber(value, { maximumFractionDigits: 2 })

/**
 * «Pedidos recientes»: last sales of the period with server-side status filter, debounced code
 * search and keyset pagination. Column set follows the widget's own width (no horizontal scroll);
 * amounts come computed from the backend and are only formatted here.
 */
export const RecentOrders = ({ baseFilter, currency }: RecentOrdersProps) => {
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilterId>('all')
  const [measureRef, width] = useElementWidth()
  const layout: RecentOrdersLayout = layoutFor(width)

  // States come from the store's status table (order_status_types), never from a fixed list.
  const { data: statusData, error: statusError, refetch: refetchStatuses } = useOrderStatusTypes()
  const statusTypes: OrderStatusTypeLike[] = useMemo(() => statusData ?? [], [statusData])
  const statusesReady = statusData != null
  const statusStates = useMemo(() => statesOf(status, statusTypes), [status, statusTypes])
  // A filter with no state in the table has nothing to ask the server for.
  const noStates = statusesReady && statusStates.length === 0

  useEffect(() => {
    const handle = setTimeout(() => setSearch(searchInput.trim()), DEBOUNCE_MS)
    return () => clearTimeout(handle)
  }, [searchInput])

  // Cursor trail of the current (period, status, search). A new combination starts at page 1 in the
  // same render, so no request is ever sent with a cursor of the previous combination.
  const scopeKey = JSON.stringify([baseFilter, status, search])
  const [paging, setPaging] = useState<{ key: string, trail: string[] }>({ key: scopeKey, trail: [] })
  const trail = paging.key === scopeKey ? paging.trail : []
  const after = trail[trail.length - 1]

  const filter = useMemo(() => ({
    ...baseFilter,
    pageSize: PAGE_SIZE,
    sortBy: 'createdAt',
    sortDirection: 'DESC' as const,
    statusStates,
    ...(search ? { search } : {}),
    ...(after ? { after } : {})
  }), [baseFilter, statusStates, search, after])

  const [page, { loading, refreshing, stale, error, refetch }] = useRecentOrders(filter, { skip: !statusesReady || noStates })

  // A committed sale, refund or cancellation: drop every cached page of this widget (other filters
  // and pages included) and reload the one on screen. Other dashboard widgets are not touched.
  const client = useApolloClient()
  const { storeId } = useAccess()
  useRefreshOnSales(storeId, true, () => {
    client.cache.evict({ id: 'ROOT_QUERY', fieldName: 'getDashboardRecentOrders', broadcast: false })
    return refetch()
  })

  const columns = COLUMNS[layout]
  const titles = useMemo(() => columns.map(column => ({
    id: column.id,
    name: column.name,
    width: column.width,
    minWidth: column.minWidth,
    justify: column.justify,
    sortable: false,
    draggable: false,
    resizable: false
  })), [columns])

  const rows: RecentOrderRow[] = page?.rows ?? []
  const errorKind = errorKindOf(error ?? (statusesReady ? undefined : statusError))
  const failed = errorKind !== null && (stale || page === undefined)
  // Typed text not yet applied (debounce) or the applied search still loading.
  const searching = searchInput.trim() !== search || (Boolean(search) && loading)
  const statusLabel = STATUS_FILTERS.find(option => option.value === status)?.label ?? ''

  const goTo = (next: string[]) => setPaging({ key: scopeKey, trail: next })

  const dateOf = (row: RecentOrderRow) => ({
    day: formatDate(row.createdAt, { timezone: baseFilter.timezone, dateStyleOptions: { day: '2-digit', month: 'short' } }),
    time: formatDate(row.createdAt, { timezone: baseFilter.timezone, dateStyleOptions: { hour: 'numeric', minute: '2-digit' } }),
    full: formatDate(row.createdAt, { timezone: baseFilter.timezone, dateStyleOptions: { dateStyle: 'full', timeStyle: 'short' } })
  })

  const cell = (row: RecentOrderRow, column: RecentOrdersColumn) => {
    const tag = statusTagOf(row.statusState, statusTypes)
    const discount = discountMetaOf(row, percent)
    const net = row.netTotal ?? row.total
    const date = dateOf(row)
    const extra = row.extraItems > 0 ? `+${row.extraItems} ${row.extraItems === 1 ? 'producto' : 'productos'}` : ''
    const product = row.productSummary || 'Producto sin nombre'

    switch (column) {
      case 'order':
        return (
          <div className={styles.stack}>
            <span className={styles.code} title={row.code}>{row.code}</span>
            {layout === 'compact' && (
              <span className={styles.secondary} title={extra ? `${product} ${extra}` : product}>
                {product}{extra ? ` · ${extra}` : ''}
              </span>
            )}
            {layout !== 'wide' && (
              <time className={styles.muted} dateTime={row.createdAt} title={date.full}>{date.day} · {date.time}</time>
            )}
          </div>
        )
      case 'product':
        return (
          <div className={styles.stack}>
            <span className={styles.product} title={product}>{product}</span>
            {extra && <span className={styles.muted}>{extra}</span>}
          </div>
        )
      case 'date':
        return (
          <time className={styles.stack} dateTime={row.createdAt} title={date.full}>
            <span className={styles.primaryNumber}>{date.day}</span>
            <span className={styles.muted}>{date.time}</span>
          </time>
        )
      case 'status':
        return <StatusTag label={tag.label} size='sm' tone={tag.tone} />
      case 'discount':
        return discount
          ? (
            <div className={`${styles.stack} ${styles.end}`}>
              <span className={styles.discount}>-{formatCurrency(discount.amount, { currency })}</span>
              <span className={styles.muted}>{discount.kind}</span>
            </div>
            )
          : <span aria-label='Sin descuento' className={styles.none}>—</span>
      case 'total':
        return (
          <div className={`${styles.stack} ${styles.end}`}>
            <span className={styles.amount}>{formatCurrency(net, { currency })}</span>
            {layout !== 'wide' && discount && (
              <span className={styles.muted}>
                <span className={styles.discount}>-{formatCurrency(discount.amount, { currency })}</span> desc.
              </span>
            )}
          </div>
        )
    }
  }

  const renderEmpty = () => {
    if (search) {
      return (
        <div className={styles.empty} role='status'>
          <Text as='p' className={styles.emptyTitle} size='md' weight={600}>Ningún pedido coincide con «{search}»</Text>
          <Text as='p' className={styles.emptyText} size='sm'>Revisa el código o busca en otro periodo o estado.</Text>
          <button className={styles.linkButton} onClick={() => setSearchInput('')} type='button'>Limpiar búsqueda</button>
        </div>
      )
    }

    return (
      <div className={styles.empty} role='status'>
        <Text as='p' className={styles.emptyTitle} size='md' weight={600}>
          {status === 'all' ? 'Aún no hay pedidos en este periodo' : `No hay pedidos «${statusLabel}» en este periodo`}
        </Text>
        <Text as='p' className={styles.emptyText} size='sm'>
          {status === 'all' ? 'Las ventas que registres aparecerán aquí.' : 'Prueba con otro estado o amplía el periodo.'}
        </Text>
      </div>
    )
  }

  const renderBody = () => {
    if (failed) {
      return (
        <WidgetError
          message={errorKind === 'network'
            ? 'Sin conexión con el servidor. Revisa la red e intenta de nuevo.'
            : 'El servidor no pudo cargar los pedidos. Intenta nuevamente.'}
          onRetry={() => { void (statusesReady ? refetch() : refetchStatuses()) }}
        />
      )
    }
    if (noStates) return renderEmpty()
    if (page === undefined) {
      return (
        <div aria-busy='true' aria-label='Cargando pedidos' className={styles.skeleton} role='status'>
          <Skeleton borderRadius='6px' height={40} margin='0 0 8px' numberObject={PAGE_SIZE} />
        </div>
      )
    }
    if (rows.length === 0 && !stale) return renderEmpty()

    return (
      <div className={`${styles.tableWrap} ${stale || refreshing ? styles.updating : ''}`}>
        <Table
          autoDetectColumnTypes={false}
          bordered={false}
          className={styles.table}
          data={rows}
          enableColumnDrag={false}
          enableColumnFormatting={false}
          enableColumnResize={false}
          key={layout}
          loading={loading}
          renderBody={(data: RecentOrderRow[], runtimeTitles, firstIndex) => data.map((row, index) => (
            <Section className={styles.row} columnWidth={runtimeTitles} key={row.orderId} padding='0'>
              {columns.map((column, col) => (
                <TableCell
                  className={column.justify === 'flex-end' ? `${styles.cell} ${styles.end}` : styles.cell}
                  col={col}
                  key={column.id}
                  row={firstIndex + index}
                >
                  {cell(row, column.id)}
                </TableCell>
              ))}
            </Section>
          ))}
          titles={titles}
        />
      </div>
    )
  }

  const rangeLabel = page && !stale ? rangeLabelOf(trail.length, PAGE_SIZE, rows.length, page.total, formatCount) : ''

  return (
    <section aria-busy={loading} aria-labelledby='recent-orders-title' className={layout === 'compact' ? `${styles.panel} ${styles.compact}` : styles.panel} ref={measureRef}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <Text as='h2' className={styles.title} id='recent-orders-title' size='lg' weight={700}>
            Pedidos recientes
          </Text>
          <Text as='p' className={styles.subtitle} size='sm'>
            Últimas ventas del periodo
          </Text>
        </div>
        <div className={styles.toolbar}>
          <SegmentedControl
            ariaLabel='Filtrar por estado'
            className={styles.segments}
            onChange={setStatus}
            options={STATUS_FILTERS.map(({ value, label }) => ({ value, label }))}
            size='sm'
            value={status}
          />
          <div className={styles.search}>
            <SearchBar
              ariaLabel='Buscar por código de pedido'
              clearLabel='Limpiar búsqueda'
              handleChange={value => setSearchInput(value)}
              handleSubmit={value => setSearch(value.trim())}
              loading={searching}
              maxLength={120}
              onClear={() => setSearchInput('')}
              padding='0'
              placeholder='Buscar código…'
              value={searchInput}
            />
          </div>
        </div>
      </header>

      {renderBody()}

      {!failed && !noStates && page !== undefined && (
        <CursorPagination
          ariaLabel='Paginación de pedidos recientes'
          className={styles.pager}
          hasNext={Boolean(page.hasMore && page.nextCursor) && !stale}
          hasPrevious={trail.length > 0}
          label={rangeLabel}
          loading={loading}
          onNext={() => { if (page.nextCursor) goTo([...trail, page.nextCursor]) }}
          onPrevious={() => goTo(trail.slice(0, -1))}
        />
      )}
    </section>
  )
}
