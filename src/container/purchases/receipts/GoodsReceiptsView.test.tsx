import {
  act, cleanup, fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import type { TableSortChange } from 'pkg-components'
import React from 'react'

import { GoodsReceiptsView } from './index'

const push = jest.fn()
const refetch = jest.fn(() => Promise.resolve())
const summaryRefetch = jest.fn(() => Promise.resolve())
const mockSendNotification = jest.fn()
const returnGoods = jest.fn()
const loadGoodsReceipt = jest.fn()
let keySeq = 0
const listCalls: Array<Record<string, unknown>> = []
let listState: Record<string, unknown> = {}
let summaryState: Record<string, unknown> = {}
let denied: string[] = []
let movementItems: unknown[] = []

const receipt = {
  id: 'r12', number: 12, thirdPartyId: 'tp-1', supplierName: 'Distribuidora Andina', purchaseOrderId: 'po-7', purchaseOrderNumber: 7,
  status: 'POSTED', units: 36, invoicedUnits: 0, returnedUnits: 2, pendingUnits: 34, pendingValue: '79900.00', billingStatus: 'NOT_INVOICED',
  receivedAt: '2026-12-17T15:20:00.000Z', accountingDate: '2026-12-17', notes: null, cost: '163206.00', createdBy: 'u1',
  reversedBy: null, reversedAt: null, reverseReason: null,
  lines: [{ id: 'l1', lineNo: 1, purchaseOrderLineId: 'pol-1', unitType: 'PRODUCT', unitId: 'p1', unitName: 'Arroz', qty: 24, qtyOrdered: 30, unitCost: '2350.00', cost: '56400.00', qtyInvoiced: 0, qtyReturned: 0, qtyPending: 24, pendingValue: '56400.00', lotCode: null, expiresAt: null }]
}

jest.mock('next/navigation', () => ({ useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams(window.location.search) }))
jest.mock('next/link', () => ({ __esModule: true, default: ({ children, href, ...props }: { children: React.ReactNode, href: string }) => <a href={href} {...props}>{children}</a> }))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: (name: string) => !denied.includes(name), ready: true, storeId: 'store-a' }) }))
jest.mock('../../../context/Context', () => {
  const { createContext } = jest.requireActual('react')
  return { Context: createContext({ sendNotification: (...args: unknown[]) => mockSendNotification(...args) }) }
})
jest.mock('../../management/helpers', () => ({ buildPaginationItems: (total: number) => Array.from({ length: total }, (_, index) => index + 1) }))
jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => `key-${++keySeq}`,
  useGoodsReceipts: (args: Record<string, unknown>) => { listCalls.push(args); return { items: [], total: 0, loading: false, initialLoading: false, errorMessage: null, refetch, ...listState } },
  useGoodsReceiptsSummary: () => ({ summary: null, loading: false, errorMessage: null, refetch: summaryRefetch, ...summaryState }),
  useGoodsReceiptLoader: () => ({ loadGoodsReceipt, loading: false }),
  useGoodsReceiptMovements: () => ({ items: movementItems, loading: false, errorMessage: null }),
  useGoodsReceiptMutations: () => ({ reverseGoodsReceipt: jest.fn(), saving: false }),
  useSupplierCreditMutations: () => ({ returnGoodsToSupplier: returnGoods, saving: false }),
  useThirdParties: () => ({ items: [], loading: false })
}))
jest.mock('pkg-components', () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => <>{children}</>
  return {
    ActivityTimeline: ({ items, label }: { items: Array<{ id: string, title: React.ReactNode, meta?: React.ReactNode, aside?: React.ReactNode, action?: React.ReactNode }>, label: string }) => (
      <ol aria-label={label}>{items.map(item => <li key={item.id}>{item.title} {item.meta} {item.aside} {item.action}</li>)}</ol>
    ),
    ContextualGuide: Pass,
    CollapsibleSection: ({ title, children }: { title: string, children: React.ReactNode }) => <section aria-label={title}>{children}</section>,
    ProgressMeter: ({ label, value, max, caption }: { label: string, value: number, max: number, caption?: string }) => <div aria-label={label} aria-valuemax={max} aria-valuenow={value} role='progressbar'>{caption}</div>,
    AwesomeModal: ({ children, show }: { children: React.ReactNode, show: boolean }) => show ? <div role='dialog'>{children}</div> : null,
    Button: ({ children, primary, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) => { void primary; return <button {...props}>{children}</button> },
    EmptyData: ({ title, description, actionLabel, showAction, onClick }: { title: string, description: string, actionLabel: string, showAction: boolean, onClick?: () => void }) => (
      <div><h2>{title}</h2><p>{description}</p>{showAction && <button onClick={onClick}>{actionLabel}</button>}</div>
    ),
    formatExactMoney: (value: string) => `$ ${String(value)}`,
    formatNumber: (value: number) => String(value),
    FilterBar: ({ views, toggles, search, fields, activeFilters = [], onClearAll, resultCount }: { views?: React.ReactNode, toggles?: React.ReactNode, search?: React.ReactNode, fields?: React.ReactNode, activeFilters?: Array<{ id: string, label: string, value: string, onRemove?: () => void }>, onClearAll?: () => void, resultCount?: number | null }) => (
      <section aria-label='Filtros de recepciones'>
        {views}{toggles}{search}{fields}
        {activeFilters.map(item => <button aria-label={`Quitar filtro ${item.label}: ${item.value}`} key={item.id} onClick={item.onRemove} type='button' />)}
        {activeFilters.length > 1 && onClearAll && <button onClick={onClearAll} type='button'>Limpiar filtros</button>}
        {resultCount !== null && resultCount !== undefined && <span>{resultCount} resultados</span>}
      </section>
    ),
    FilterToggle: ({ label, checked, disabled, onChange }: { label: string, checked: boolean, disabled?: boolean, onChange: (checked: boolean) => void }) => (
      <label><input checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)} type='checkbox' />{label}</label>
    ),
    inferReportPreset: () => 'custom',
    reportPresetLabel: (key: string) => key,
    getGlobalStyle: () => '#000',
    Icon: () => null,
    InputHooks: ({ title, value, onChange }: { title: string, value: string, onChange: (event: React.ChangeEvent<HTMLInputElement>) => void }) => <input aria-label={title} onChange={onChange} value={value} />,
    InputQuery: ({ dataForm, handleChange, placeholder }: { dataForm: { search: string }, handleChange: (event: React.ChangeEvent<HTMLInputElement>) => void, placeholder: string }) => <input aria-label={placeholder} onChange={handleChange} value={dataForm.search} />,
    LateralModal: ({ children, open }: { children: React.ReactNode, open: boolean }) => open ? <aside>{children}</aside> : null,
    NewSelect: () => null,
    Pagination: ({ handleNextPage }: { handleNextPage: () => void }) => <button onClick={handleNextPage} type='button'>Página siguiente</button>,
    ReportDateRangePicker: () => null,
    SegmentedControl: ({ options, onChange }: { options: Array<{ value: string, label: string, count?: number | null }>, onChange: (value: string) => void }) => (
      <div>{options.map(option => <button key={option.value} onClick={() => onChange(option.value)} role='radio' aria-checked={false}>{option.label} {option.count ?? ''}</button>)}</div>
    ),
    Section: Pass,
    Skeleton: () => <span />,
    StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
    Table: ({ data, titles, renderBody, onSortChange, enableColumnDrag }: { data: unknown[], titles: unknown[], renderBody: (rows: unknown[], titles: unknown[], first: number) => React.ReactNode, onSortChange: (sort: TableSortChange[]) => void, enableColumnDrag?: boolean }) => (
      <div data-column-drag={String(Boolean(enableColumnDrag))} role='table'>
        <button onClick={() => onSortChange([{ id: 'cost', key: 'cost', direction: 0 }])} type='button'>Ordenar por costo</button>
        {renderBody(data, titles, 0)}
      </div>
    ),
    TableCell: Pass,
    Text: ({ children, as: Tag = 'span' }: { children: React.ReactNode, as?: 'span' | 'p' | 'h2' | 'h3' }) => <Tag>{children}</Tag>,
    Tooltip: Pass,
    useDateFormatter: () => ({ formatDate: (date: Date) => date.toISOString().slice(0, 10), formatDateTime: (value: string) => value })
  }
})

const cleanupAndReopen = (deny: string[]) => {
  cleanup()
  window.history.replaceState(null, '', '/purchases/receipts')
  denied = deny
  render(<GoodsReceiptsView />)
  fireEvent.click(screen.getByRole('button', { name: 'Ver detalle de la recepción 12' }))
}

const summary = (total: number) => ({ summary: { total, posted: total, reversed: 0, receivedValue: '0', pendingUnits: 0, pendingValue: '0' } })

beforeEach(() => {
  // El panel abierto viaja en ?receipt=: cada prueba arranca sin él.
  window.history.replaceState(null, '', '/purchases/receipts')
  // Los filtros se guardan por comercio en sessionStorage: cada prueba arranca sin ellos.
  window.sessionStorage.clear()
  push.mockClear()
  refetch.mockClear()
  summaryRefetch.mockClear()
  listCalls.length = 0
  listState = {}
  summaryState = {}
  denied = []
  movementItems = []
  keySeq = 0
  mockSendNotification.mockClear()
  returnGoods.mockReset()
  loadGoodsReceipt.mockReset()
})

afterEach(() => {
  jest.useRealTimers()
})

describe('Recepciones de mercancía — estados de la vista', () => {
  it('carga inicial: esqueleto, no «vacío»', () => {
    listState = { initialLoading: true, loading: true }
    render(<GoodsReceiptsView />)
    expect(screen.getByRole('status', { name: 'Cargando recepciones' })).toBeInTheDocument()
    expect(screen.queryByText('Aún no tienes recepciones')).not.toBeInTheDocument()
  })

  it('comercio sin recepciones: estado vacío que lleva a órdenes de compra', () => {
    summaryState = summary(0)
    render(<GoodsReceiptsView />)
    expect(screen.getByText('Aún no tienes recepciones')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /órdenes de compra/i }).at(-1) as HTMLElement)
    expect(push).toHaveBeenCalledWith('/purchases/orders')
  })

  it('sin permiso de órdenes: estado vacío sin acción', () => {
    summaryState = summary(0)
    denied = ['purchaseOrders']
    render(<GoodsReceiptsView />)
    expect(screen.getByText('Aún no tienes recepciones')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /órdenes de compra/i })).not.toBeInTheDocument()
  })

  it('hay recepciones pero ninguna coincide: «No encontramos recepciones» con limpiar filtros', () => {
    jest.useFakeTimers()
    summaryState = summary(5)
    render(<GoodsReceiptsView />)
    fireEvent.change(screen.getByLabelText('Buscar recepción, orden o proveedor'), { target: { value: 'zzz' } })
    act(() => { jest.advanceTimersByTime(350) })
    expect(listCalls.at(-1)).toMatchObject({ search: 'zzz', offset: 0 })
    expect(screen.getByText('No encontramos recepciones')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Limpiar filtros' })[0])
    expect(listCalls.at(-1)).toMatchObject({ search: '' })
  })

  it('error: mensaje y reintento, distinto de vacío', () => {
    listState = { errorMessage: 'Sin conexión con el servidor local' }
    render(<GoodsReceiptsView />)
    expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión con el servidor local')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('filas: abre el detalle sin perder la lista y factura con proveedor y recepción', () => {
    listState = { items: [receipt], total: 1 }
    summaryState = summary(1)
    render(<GoodsReceiptsView />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalle de la recepción 12' }))
    expect(screen.getByText('Recepción #12')).toBeInTheDocument()
    expect(screen.getByRole('table')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Facturar 34 unidades pendientes/ }))
    expect(push).toHaveBeenCalledWith('/purchases/invoices?supplier=tp-1&receipt=r12')
  })

  it('el estado viaja al servidor y vuelve a la página 1', () => {
    listState = { items: [receipt], total: 1 }
    summaryState = summary(1)
    render(<GoodsReceiptsView />)
    fireEvent.click(screen.getByRole('radio', { name: /Revertidas/ }))
    expect(listCalls.at(-1)).toMatchObject({ status: 'REVERSED', offset: 0, pendingInvoice: false })
  })

  it('«Por facturar» se combina con el estado y no aplica a revertidas', () => {
    listState = { items: [receipt], total: 1 }
    summaryState = summary(1)
    render(<GoodsReceiptsView />)
    fireEvent.click(screen.getByRole('radio', { name: /Registradas/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Por facturar' }))
    expect(listCalls.at(-1)).toMatchObject({ status: 'POSTED', pendingInvoice: true, offset: 0 })
    fireEvent.click(screen.getByRole('radio', { name: /Revertidas/ }))
    expect(listCalls.at(-1)).toMatchObject({ status: 'REVERSED', pendingInvoice: false })
    expect(screen.getByRole('checkbox', { name: 'Por facturar' })).toBeDisabled()
  })

  it('los filtros se conservan al salir de la pantalla y volver', () => {
    jest.useFakeTimers()
    listState = { items: [receipt], total: 1 }
    summaryState = summary(1)
    const first = render(<GoodsReceiptsView />)
    fireEvent.change(screen.getByLabelText('Buscar recepción, orden o proveedor'), { target: { value: 'OC 7' } })
    act(() => { jest.advanceTimersByTime(350) })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Por facturar' }))
    first.unmount()
    listCalls.length = 0
    render(<GoodsReceiptsView />)
    expect(screen.getByLabelText('Buscar recepción, orden o proveedor')).toHaveValue('OC 7')
    expect(screen.getByRole('checkbox', { name: 'Por facturar' })).toBeChecked()
    // La primera consulta ya lleva los filtros restaurados: nunca se pide la vista sin filtros.
    expect(listCalls.filter(call => !call.skip)[0]).toMatchObject({ search: 'OC 7', pendingInvoice: true })
  })

  it('ordenar por columna: costo ascendente en el servidor desde la página 1', () => {
    listState = { items: [receipt], total: 1 }
    summaryState = summary(1)
    render(<GoodsReceiptsView />)
    fireEvent.click(screen.getByRole('button', { name: 'Ordenar por costo' }))
    expect(listCalls.at(-1)).toMatchObject({ sort: 'COST', direction: 'ASC', offset: 0 })
    expect(screen.getByRole('table')).toHaveAttribute('data-column-drag', 'true')
  })

  it('error con filas: aviso visible encima de la tabla con reintento', () => {
    listState = { items: [receipt], total: 1, errorMessage: 'Sin conexión con el servidor local' }
    summaryState = { errorMessage: 'Tiempo de espera agotado' }
    render(<GoodsReceiptsView />)
    expect(screen.getByText(/No se pudo actualizar la lista/)).toHaveAttribute('role', 'alert')
    expect(screen.getByText(/No se pudieron cargar los indicadores: Tiempo de espera agotado/)).toHaveAttribute('role', 'alert')
    expect(screen.getByRole('table')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('devolución: error de red notifica, el reintento reusa la clave y el panel se relee del servidor', async () => {
    listState = { items: [receipt], total: 1 }
    summaryState = summary(1)
    const view = render(<GoodsReceiptsView />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalle de la recepción 12' }))
    fireEvent.click(screen.getByRole('button', { name: 'Devolver al proveedor' }))
    fireEvent.change(screen.getByLabelText('Unidades (máx. 24)'), { target: { value: '24' } })
    fireEvent.change(screen.getByLabelText('Motivo de la devolución'), { target: { value: 'Dañada' } })
    expect(screen.getByText(/la devolución no se puede deshacer/)).toBeInTheDocument()
    expect(returnGoods).not.toHaveBeenCalled()

    returnGoods.mockRejectedValueOnce(new Error('Failed to fetch'))
    fireEvent.click(screen.getByRole('button', { name: 'Devolver' }))
    await waitFor(() => expect(mockSendNotification).toHaveBeenCalledWith(expect.objectContaining({
      title: 'No se pudo devolver',
      description: 'No pudimos confirmar la devolución. Revisa las cantidades actualizadas antes de intentarlo de nuevo.',
      backgroundColor: 'error'
    })))
    // Sin respuesta, el servidor pudo haberla registrado: se releen recepción, lista e indicadores.
    expect(loadGoodsReceipt).toHaveBeenCalledWith('r12')
    expect(refetch).toHaveBeenCalled()
    expect(summaryRefetch).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Devolver' })).toBeInTheDocument()

    // La recepción sale del filtro tras devolver todo lo pendiente; el panel debe mostrar la versión del servidor.
    returnGoods.mockResolvedValueOnce({ success: true, id: 'cn1', number: 1, cost: '56400.00' })
    loadGoodsReceipt.mockResolvedValueOnce({
      ...receipt, returnedUnits: 26, pendingUnits: 10,
      lines: [{ ...receipt.lines[0], qtyReturned: 24, qtyPending: 0 }]
    })
    listState = { items: [], total: 0 }
    fireEvent.click(screen.getByRole('button', { name: 'Devolver' }))
    await waitFor(() => expect(loadGoodsReceipt).toHaveBeenCalledTimes(2))
    view.rerender(<GoodsReceiptsView />)
    await waitFor(() => expect(screen.getByRole('button', { name: /Facturar 10 unidades pendientes/ })).toBeInTheDocument())
    expect(returnGoods).toHaveBeenCalledTimes(2)
    expect(returnGoods.mock.calls[0]).toEqual(['key-1', 'l1', 24, 'Dañada'])
    expect(returnGoods.mock.calls[1]).toEqual(['key-1', 'l1', 24, 'Dañada'])
    expect(screen.queryByRole('button', { name: 'Devolver al proveedor' })).not.toBeInTheDocument()
  })

  it('devolución: cantidades no enteras no se aceptan', () => {
    listState = { items: [receipt], total: 1 }
    summaryState = summary(1)
    render(<GoodsReceiptsView />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalle de la recepción 12' }))
    fireEvent.click(screen.getByRole('button', { name: 'Devolver al proveedor' }))
    fireEvent.change(screen.getByLabelText('Motivo de la devolución'), { target: { value: 'Dañada' } })
    fireEvent.change(screen.getByLabelText('Unidades (máx. 24)'), { target: { value: '2.7' } })
    expect(screen.getByRole('button', { name: 'Devolver' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Unidades (máx. 24)'), { target: { value: '1e1' } })
    expect(screen.getByRole('button', { name: 'Devolver' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Unidades (máx. 24)'), { target: { value: '2' } })
    expect(screen.getByRole('button', { name: 'Devolver' })).toBeEnabled()
  })

  it('el valor por facturar del detalle es el del servidor', () => {
    listState = { items: [receipt], total: 1 }
    summaryState = summary(1)
    render(<GoodsReceiptsView />)
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalle de la recepción 12' }))
    expect((screen.getByText(/Pendiente por facturar/).closest('footer') as HTMLElement)).toHaveTextContent('$ 79900.00')
  })

  it('con error no se cambia de página: Reintentar recarga la misma', () => {
    listState = { items: [receipt], total: 200 }
    summaryState = summary(200)
    const view = render(<GoodsReceiptsView />)
    fireEvent.click(screen.getByRole('button', { name: 'Página siguiente' }))
    const offset = listCalls.at(-1)?.offset
    expect(offset).toBeGreaterThan(0)
    listState = { items: [], total: 0, errorMessage: 'Sin conexión con el servidor local' }
    view.rerender(<GoodsReceiptsView />)
    expect(listCalls.at(-1)).toMatchObject({ offset })
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refetch).toHaveBeenCalled()
  })
  describe('detalle: navegación y siguiente paso', () => {
    const open = () => {
      listState = { items: [receipt], total: 1 }
      summaryState = summary(1)
      render(<GoodsReceiptsView />)
      fireEvent.click(screen.getByRole('button', { name: 'Ver detalle de la recepción 12' }))
    }

    it('enlaza proveedor, orden y producto con sus rutas reales', () => {
      open()
      expect(screen.getByRole('link', { name: 'Ver proveedor Distribuidora Andina' })).toHaveAttribute('href', '/suppliers?supplier=tp-1')
      expect(screen.getByRole('link', { name: 'Ver ficha e inventario de Arroz' })).toHaveAttribute('href', '/products/edit?pId=p1')
      fireEvent.click(screen.getByRole('button', { name: /OC #7/ }))
      expect(push).toHaveBeenCalledWith('/purchases/orders?order=po-7')
    })

    it('sin permiso de proveedores ni productos muestra el texto sin enlace', () => {
      denied = ['thirdParties', 'productFoodsAll']
      open()
      expect(screen.queryByRole('link', { name: /Ver proveedor/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('link', { name: /Ver ficha/ })).not.toBeInTheDocument()
      expect(screen.getAllByText('Distribuidora Andina').length).toBeGreaterThan(0)
    })

    it('recomienda facturar y explica el bloqueo si el rol no puede', () => {
      open()
      expect(screen.getByRole('note')).toHaveTextContent('Siguiente pasoRegistra la factura del proveedor')
      expect(screen.queryByText(/Tu rol no puede registrar facturas/)).not.toBeInTheDocument()
      cleanupAndReopen(['registerSupplierInvoice'])
      expect(screen.getByText(/Tu rol no puede registrar facturas/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Facturar/ })).not.toBeInTheDocument()
    })

    it('el avance de facturación excluye lo devuelto y el pie resume el pendiente', () => {
      open()
      const meter = screen.getByRole('progressbar', { name: 'Facturación' })
      expect(meter).toHaveAttribute('aria-valuenow', '0')
      expect(meter).toHaveAttribute('aria-valuemax', '34')
      expect(meter).toHaveTextContent('0 de 34 unidades facturables · 2 unidades devueltas al proveedor')
      const footer = screen.getByText(/Pendiente por facturar/).closest('footer') as HTMLElement
      expect(footer).toHaveTextContent('$ 79900.00')
      expect(within(footer).getByRole('button', { name: 'Facturar 34 unidades pendientes' })).toBeInTheDocument()
    })

    it('el producto muestra cantidad × costo y estado; cantidades y lote a demanda', () => {
      listState = { items: [{ ...receipt, lines: [{ ...receipt.lines[0], lotCode: 'L-9', expiresAt: '2027-01-31' }] }], total: 1 }
      summaryState = summary(1)
      render(<GoodsReceiptsView />)
      fireEvent.click(screen.getByRole('button', { name: 'Ver detalle de la recepción 12' }))
      const products = screen.getByRole('region', { name: 'Productos recibidos' })
      expect(products).toHaveTextContent('24 × $ 2350.00')
      // Un solo producto: su estado ya está en el encabezado y no se repite.
      expect(products).not.toHaveTextContent('Por facturar')
      expect(products).not.toHaveTextContent('L-9')
      const toggle = within(products).getByRole('button', { name: 'Ver detalle de Arroz' })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      fireEvent.click(toggle)
      expect(within(products).getByRole('button', { name: 'Ocultar detalle de Arroz' })).toHaveAttribute('aria-expanded', 'true')
      expect(products).toHaveTextContent('Pedidas30')
      expect(products).toHaveTextContent('LoteL-9')
      expect(products).toHaveTextContent('Vence2027-01-31')
    })

    it('la línea de tiempo enlaza cada movimiento con el kardex del producto', () => {
      movementItems = [{ id: 'm1', kind: 'RECEIPT', unitType: 'PRODUCT', unitId: 'p1', unitName: 'Arroz', delta: 24, unitCost: '2350.00', value: '56400.00', createdAt: '2026-12-17T15:20:00.000Z', reference: 12, note: null }]
      open()
      const timeline = screen.getByRole('list', { name: 'Movimientos de inventario' })
      expect(timeline).toHaveTextContent('Entrada por recepción #12')
      expect(timeline).toHaveTextContent('+24')
      expect(screen.getByRole('link', { name: /Ver kardex de Arroz/ })).toHaveAttribute('href', '/products/edit?pId=p1')
    })

    it('las correcciones viven en la sección desplegable', () => {
      open()
      const corrections = screen.getByRole('region', { name: 'Corregir esta recepción' })
      expect(corrections).toContainElement(screen.getByRole('button', { name: 'Devolver al proveedor' }))
      expect(corrections).toHaveTextContent('Revertir recepción')
    })

    it('la recepción abierta viaja en la URL y se reabre al volver', async () => {
      open()
      expect(window.location.search).toBe('?receipt=r12')
      fireEvent.click(screen.getByRole('button', { name: 'Cerrar detalle' }))
      expect(window.location.search).toBe('')
    })

    it('al llegar con ?receipt= se carga y abre esa recepción', async () => {
      window.history.replaceState(null, '', '/purchases/receipts?receipt=r12')
      loadGoodsReceipt.mockResolvedValueOnce(receipt)
      render(<GoodsReceiptsView />)
      await waitFor(() => expect(screen.getByText('Recepción #12')).toBeInTheDocument())
      expect(loadGoodsReceipt).toHaveBeenCalledWith('r12')
    })

    it('si la recepción de la URL no existe, no abre nada y limpia la URL', async () => {
      window.history.replaceState(null, '', '/purchases/receipts?receipt=nope')
      loadGoodsReceipt.mockResolvedValueOnce(null)
      render(<GoodsReceiptsView />)
      await waitFor(() => expect(window.location.search).toBe(''))
      expect(screen.queryByText(/Recepción #/)).not.toBeInTheDocument()
    })
  })
})

describe('Recepciones desde una orden', () => {
  it('usa el id exacto, abre la única entrega y permite cerrarla sin perder el filtro', () => {
    window.history.replaceState(null, '', '/purchases/receipts?order=po-7&number=7')
    listState = { items: [receipt], total: 1 }
    summaryState = summary(1)
    render(<GoodsReceiptsView />)
    expect(listCalls.filter(call => !call.skip)[0]).toMatchObject({ purchaseOrderId: 'po-7', offset: 0 })
    expect(screen.getByText('Recepción #12')).toBeVisible()
    expect(window.location.search).toContain('receipt=r12')
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar detalle' }))
    expect(window.location.search).toBe('?order=po-7&number=7')
    expect(screen.getByRole('button', { name: 'Quitar filtro de Orden #7' })).toBeVisible()
    expect(loadGoodsReceipt).not.toHaveBeenCalled()
  })

  it('si hay varias entregas permite elegir y respeta el permiso de movimientos', () => {
    denied = ['goodsReceiptMovements']
    window.history.replaceState(null, '', '/purchases/receipts?order=po-7&number=7&focus=movements')
    listState = { items: [receipt, { ...receipt, number: 13, id: 'r13' }], total: 2 }
    summaryState = summary(2)
    render(<GoodsReceiptsView />)
    expect(screen.queryByText('Recepción #12')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalle de la recepción 12' }))
    expect(screen.getByText('Recepción #12')).toBeVisible()
    expect(screen.queryByText('Movimientos de inventario')).toBeNull()
  })
})
