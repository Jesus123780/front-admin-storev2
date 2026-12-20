import {
  ActionSummary, Button, EmptyData, formatNumber, Icon, InputQuery, Pagination, SegmentedControl, Skeleton, type SummaryAction
} from 'pkg-components'

import { buildPaginationItems } from '../../management/helpers'
import { mediumDate } from '../invoices/invoice-format'
import {
  ORDER_FILTERS, type OrderFilter, orderUnits, PAGE_SIZE
} from './order-list'
import styles from './orders.module.css'
import type { OrdersList } from './useOrdersList'

interface OverviewProps { model: OrdersList }

export const OrdersSummary = ({ model, canReceive }: OverviewProps & { canReceive: boolean }) => {
  const { counts, view, select, list, showDetail } = model
  const totals = counts.summary
  if (counts.errorMessage) {
    return <div className={styles.notice} role='alert'>No se pudo actualizar el resumen.<button type='button' onClick={() => { void counts.refetch().catch(() => undefined) }}>Reintentar</button></div>
  }
  if (!totals || !totals.total) {return null}
  const { approved, partiallyReceived: partial, overdue, draft } = totals
  const awaiting = approved + partial
  if (!awaiting && !draft) {return null}
  const filterAction = (id: OrderFilter, label: string, count: number, icon: string): SummaryAction => ({
    id, label, count, icon, pressed: view.filter === id, urgent: id === 'OVERDUE',
    onClick: () => select(view.filter === id ? 'ALL' : id)
  })
  const actions: SummaryAction[] = []
  const only = awaiting === 1 || (!awaiting && draft === 1)
    ? list.items.find(order => awaiting ? ['APPROVED', 'PARTIALLY_RECEIVED'].includes(order.status) : order.status === 'DRAFT')
    : null
  if (only && !overdue) {
    actions.push({ id: 'detail', label: `Ver orden #${only.number}`, onClick: () => showDetail(only.id) })
  } else if (!awaiting) {
    actions.push(filterAction('DRAFT', draft === 1 ? 'Borrador' : 'Borradores', draft, 'IconPurchaseOrder'))
  } else {
    if (approved) {actions.push(filterAction('APPROVED', 'Sin recibir', approved, 'IconDelivery'))}
    if (partial) {actions.push(filterAction('PARTIALLY_RECEIVED', partial === 1 ? 'Parcial' : 'Parciales', partial, 'IconPartialReceipt'))}
    if (overdue) {actions.push(filterAction('OVERDUE', 'Con retraso', overdue, 'IconCalendarAlert'))}
  }
  const pendingTitle = partial && !approved
    ? (partial === 1 ? '1 orden con entrega parcial' : `${formatNumber(partial)} órdenes con entrega parcial`)
    : (awaiting === 1 ? '1 orden por recibir' : `${formatNumber(awaiting)} órdenes por recibir`)
  const draftTitle = draft === 1 ? '1 borrador por revisar' : `${formatNumber(draft)} borradores por revisar`
  const units = only && orderUnits(only)
  const singleDelivery = only && awaiting && units
    ? [
        only.supplierName,
        `${formatNumber(units.remaining)} ${units.remaining === 1 ? 'unidad pendiente' : 'unidades pendientes'}`,
        only.expectedDate ? `Entrega prevista el ${mediumDate(only.expectedDate)}` : 'Sin fecha programada'
      ].filter(Boolean).join(' · ')
    : null
  const pendingText = overdue
    ? `${overdue === 1 ? 'Ya pasó la fecha prevista de 1 orden' : `Ya pasó la fecha prevista de ${formatNumber(overdue)} órdenes`}. Confirma la entrega con el proveedor.`
    : singleDelivery ?? (canReceive
      ? 'Registra solo las unidades que llegaron. El resto quedará pendiente.'
      : 'Consulta las cantidades pendientes y la fecha prevista de cada entrega.')
  return (
    <ActionSummary
      actions={actions}
      description={awaiting ? pendingText : 'Revisa las cantidades y los precios. La aprobación habilita la recepción.'}
      icon={overdue ? 'IconCalendarAlert' : awaiting ? 'IconDelivery' : 'IconPurchaseOrder'}
      label='Pendientes de compras'
      title={awaiting ? pendingTitle : draftTitle}
      tone={overdue ? 'attention' : awaiting ? 'info' : 'neutral'}
    />
  )
}

export const OrdersToolbar = ({ model }: OverviewProps) => {
  const { view, input, setInput, counts, select, list } = model
  const overdue = view.filter === 'OVERDUE'
  return (
    <>
      <div className={styles.toolbar}>
        <SegmentedControl
          ariaLabel='Estado de la orden'
          className={styles.filters}
          onChange={select}
          options={ORDER_FILTERS.map(([value, label, key]) => ({ value, label, count: counts.summary?.[key] }))}
          value={overdue ? null : view.filter}
          variant='underline'
        />
        <InputQuery
          aria-label='Buscar orden o proveedor'
          className={styles.search}
          dataForm={{ search: input }}
          handleChange={event => setInput(event.target.value)}
          loading={model.pending || (list.loading && !!view.search)}
          maxLength={80}
          onKeyDown={event => { if (event.key === 'Escape') {setInput('')} }}
          placeholder='N.º de orden o proveedor'
          type='search'
        />
      </div>
      {overdue && (
        <div className={styles.scope}>
          <button className={styles.chip} onClick={() => select('ALL')} type='button' aria-label='Quitar filtro de retrasos'>
            Solo con retraso <Icon color='currentColor' icon='IconClose' size={14} />
          </button>
          Aprobadas o parciales con entrega prevista antes de hoy.
        </div>
      )}
    </>
  )
}

export const OrdersPager = ({ model: { view, list, pages, setPage } }: OverviewProps) => {
  if (pages <= 1) {return null}
  const first = (view.page - 1) * PAGE_SIZE + 1
  const last = Math.min(view.page * PAGE_SIZE, list.total)
  return (
    <footer className={styles.pager}>
      <span>{formatNumber(first)}{last > first && `–${formatNumber(last)}`} de {formatNumber(list.total)} órdenes</span>
      <Pagination
        currentPage={view.page}
        handleNextPage={() => setPage(view.page + 1)}
        handleOnClick={setPage}
        handlePrevPage={() => setPage(view.page - 1)}
        isVisableButtonLeft={view.page > 1}
        isVisableButtonRight={view.page < pages}
        isVisableButtons
        items={buildPaginationItems(pages)}
        loading={list.loading}
      />
    </footer>
  )
}

const EMPTY_TEXT: Record<OrderFilter, string> = {
  ALL: 'Prueba con otro número de orden o nombre de proveedor.',
  DRAFT: 'Las nuevas órdenes se guardan como borradores hasta que las apruebes.',
  APPROVED: 'Al aprobar un borrador podrás registrar la primera entrega.',
  PARTIALLY_RECEIVED: 'Aquí aparecerán las órdenes en las que aún falte parte de la mercancía.',
  RECEIVED: 'Cuando recibas todas las unidades, podrás consultar aquí cada entrega.',
  CLOSED: 'Aquí podrás consultar el historial de las órdenes que cierres.',
  CANCELLED: 'Las órdenes canceladas conservan el motivo y los productos solicitados.',
  OVERDUE: 'No hay entregas pendientes con una fecha prevista anterior a hoy.'
}

export const OrderListState = ({ model, onCreate }: OverviewProps & { onCreate?: () => void }) => {
  const { list, view, filtered, counts } = model
  if (list.errorMessage) {
    return (
      <div className={styles.empty} role='alert'>
        <Icon color='currentColor' icon='IconWarning' size={28} />
        <h2>No se pudieron cargar las órdenes</h2>
        <p>{list.errorMessage}</p>
        <button type='button' className={styles.action} onClick={() => { void Promise.allSettled([list.refetch(), counts.refetch()]) }}>Reintentar</button>
      </div>
    )
  }
  if (list.loading || model.pending || view.page > model.pages) {
    return (
      <div aria-label='Cargando órdenes' className={styles.skeleton} role='status'>
        {[0, 1, 2].map(item => <Skeleton borderRadius='8px' height={44} key={item} width='100%' />)}
      </div>
    )
  }
  if (filtered) {
    return (
      <div className={styles.noResults}>
        <EmptyData
          actionLabel='Limpiar filtros'
          compact
          description={EMPTY_TEXT[view.search ? 'ALL' : view.filter]}
          height={100}
          onClick={model.clear}
          showAction
          title='No hay órdenes con estos filtros'
          variant='surprised'
          width={100}
        />
      </div>
    )
  }
  return (
    <div className={styles.empty}>
      <span aria-hidden='true' className={styles.emptyIcon}><Icon icon='IconPurchaseOrder' color='currentColor' size={32} /></span>
      <h2>Aún no hay órdenes de compra</h2>
      <p>Organiza los pedidos a tus proveedores y lleva el control de las entregas, aunque lleguen por partes.</p>
      <ol className={styles.steps}>
        <li><strong>1. Crea un borrador</strong>Elige al proveedor y añade productos, cantidades y precios. Puedes editarlo antes de aprobar.</li>
        <li><strong>2. Aprueba la orden</strong>La aprobación permite recibir mercancía. Tus existencias y tu saldo siguen iguales.</li>
        <li><strong>3. Registra lo recibido</strong>Solo las unidades que llegaron se suman al inventario. La cuenta por pagar se crea con la factura.</li>
      </ol>
      {onCreate
        ? <Button borderRadius='9px' iconName='IconPlus' iconSize={16} onClick={onCreate} primary type='button'>Crear primera orden</Button>
        : <p>Pide a alguien con permiso de creación que registre la primera orden.</p>}
    </div>
  )
}
