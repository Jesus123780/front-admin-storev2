import {
 act, fireEvent, render, screen, within
} from '@testing-library/react'
import React from 'react'

import { unitsIn } from '@/components/UnitIdentity/__mocks__'

import {
 evidenceStatus, lineStatus, stockText 
} from './inventory/inventoryStatus'
import { RefundInventoryDetails, type RefundOrderSummaryView } from './OrderRefundView'

// Table simplificada: pinta encabezado y cuerpo con renderBody, como la real, sin medir el layout.
jest.mock('@/components/UnitIdentity')
jest.mock('pkg-components', () => ({
  Icon: () => null,
  Skeleton: () => <span data-testid="skeleton" />,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TableCell: ({ children }: { children: React.ReactNode }) => <div role="gridcell">{children}</div>,
  Section: ({ children, onClick, className }: { children: React.ReactNode, onClick?: () => void, className?: string }) => <div role="row" className={className} onClick={onClick}>{children}</div>,
  Table: ({ titles, data, renderBody }: { titles: Array<{ name: string }>, data: unknown[], renderBody: (rows: unknown[], titles: unknown[], first: number) => React.ReactNode }) => (
    <div role="grid">
      <div role="row">{titles.map(title => <span role="columnheader" key={title.name}>{title.name}</span>)}</div>
      {renderBody(data, titles, 0)}
    </div>
  )
}))

const line = (over: Record<string, unknown> = {}) => ({
  shoppingCartId: 'l1', productName: 'Bandeja', soldQuantity: 2, returnedQuantity: 1, reservedQuantity: 0, remainingQuantity: 1,
  expectedRestockedQuantity: 1, restockedQuantity: 1, wasRestocked: true, restockVerified: true, extras: [], ...over
})
const extra = (over: Record<string, unknown> = {}) => ({
  catalogId: 'e1', name: 'Salsa', soldQuantity: 2, expectedRestockedQuantity: 0, restockedQuantity: 0,
  wasRestocked: false, restockVerified: true, manageStock: false, ...over
})
const summary = (over: Partial<RefundOrderSummaryView> = {}): RefundOrderSummaryView => ({
  commercialStatus: 'PARTIALLY_REFUNDED', originalMerchandiseMinor: '7200000', confirmedRefundMinor: '3600000',
  pendingRefundMinor: '0', effectiveMerchandiseMinor: '3600000', verified: true, issues: [], kardexVerified: true,
  stockIssues: [], lines: [line() as never], ...over
})

const trigger = () => screen.getByRole('button', { name: /Devoluciones e inventario/ })
const flush = () => act(() => { jest.runOnlyPendingTimers() })

beforeAll(() => { jest.useFakeTimers() })
afterAll(() => { jest.useRealTimers() })

it('venta corregida: las unidades se revirtieron, no las devolvió el cliente', () => {
  render(<RefundInventoryDetails corrected summary={summary({ commercialStatus: 'FULLY_REFUNDED' })} />)
  fireEvent.click(screen.getByRole('button', { name: /Corrección e inventario/ }))
  expect(screen.getByRole('columnheader', { name: 'Revertidas' })).toBeInTheDocument()
  expect(document.body.textContent).toMatch(/de 2 revertidas/)
  expect(document.body.textContent).not.toMatch(/devuel|devoluc/i)
})

describe('estado de inventario derivado (sin inventar estados)', () => {
  it('esperado 0 y registrado 0 verificado: sin reintegro requerido (válido)', () => {
    expect(evidenceStatus({ expectedRestockedQuantity: 0, restockedQuantity: 0, restockVerified: true }, true)).toBe('not-required')
  })
  it('no verificado: en revisión si el kardex global cuadra; discrepancia si no', () => {
    const item = { expectedRestockedQuantity: 1, restockedQuantity: 0, restockVerified: false }
    expect(evidenceStatus(item, true)).toBe('review')
    expect(evidenceStatus(item, false)).toBe('discrepancy')
  })
  it('la fila toma el peor estado entre el producto y sus complementos', () => {
    expect(lineStatus(line({ extras: [extra({ restockVerified: false })] }) as never, false)).toBe('discrepancy')
    expect(lineStatus(line({ expectedRestockedQuantity: 0, restockedQuantity: 0, extras: [extra()] }) as never, true)).toBe('not-required')
  })
  it('stock desconocido no se interpreta como cero', () => {
    expect(stockText({ currentStock: null })).toBe('—')
    expect(stockText({ currentStock: 0 })).toBe('0')
    expect(stockText({ manageStock: false, currentStock: 5 })).toBe('No aplica')
  })
})

describe('Devoluciones e inventario', () => {
  it('encabezado compacto: unidades devueltas y estado del kardex; arranca plegada', () => {
    render(<RefundInventoryDetails summary={summary()} />)
    expect(trigger()).toHaveTextContent('1 de 2 devueltas')
    expect(trigger()).toHaveTextContent('Kardex verificado')
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('region', { name: 'Devoluciones e inventario' })).toBeTruthy()
  })

  it('al abrir muestra la tabla; las filas arrancan cerradas y el detalle se monta solo al expandir', () => {
    render(<RefundInventoryDetails summary={summary({ lines: [line({ extras: [extra()] }) as never] })} />)
    fireEvent.click(trigger())
    expect(trigger()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Bandeja')).toBeTruthy()
    expect(screen.getByText('Todos los movimientos coinciden con el kardex.')).toBeTruthy()
    const rowToggle = screen.getByRole('button', { name: 'Ver auditoría de Bandeja' })
    expect(rowToggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('table', { name: /Auditoría de inventario/ })).toBeNull()

    fireEvent.click(rowToggle)
    flush()
    const audit = screen.getByRole('table', { name: 'Auditoría de inventario de Bandeja' })
    expect(within(audit).getByText('Producto principal')).toBeTruthy()
    expect(within(audit).getByText('Salsa')).toBeTruthy()
    expect(within(audit).getByText('No maneja inventario')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Ocultar auditoría de Bandeja' }))
    flush()
    expect(screen.queryByRole('table', { name: /Auditoría de inventario/ })).toBeNull()
  })

  it('la miniatura sale del producto del catálogo, no de la línea del pedido', () => {
    render(<RefundInventoryDetails summary={summary({ lines: [line({ catalogProductId: 'cat-1' }) as never] })} />)
    fireEvent.click(trigger())
    expect(unitsIn()).toEqual({ loaded: ['PRODUCT:cat-1'], shown: ['PRODUCT:cat-1'] })
  })

  it('discrepancias: abierta desde el inicio, alerta visible y la fila afectada primero', () => {
    render(<RefundInventoryDetails summary={summary({
      kardexVerified: false,
      lines: [line({ shoppingCartId: 'ok', productName: 'Correcto' }) as never, line({ shoppingCartId: 'bad', productName: 'Con diferencia', restockVerified: false }) as never]
    })} />)
    expect(trigger()).toHaveAttribute('aria-expanded', 'true')
    expect(trigger()).toHaveTextContent('Revisar kardex')
    expect(screen.getByRole('alert')).toHaveTextContent('Se detectaron diferencias')
    const names = screen.getAllByText(/^(Correcto|Con diferencia)$/).map(node => node.textContent)
    expect(names).toEqual(['Con diferencia', 'Correcto'])
    expect(screen.getByText('Discrepancia')).toBeTruthy()
  })

  it('sin reintegro requerido y unidades pendientes se resumen en una sola línea', () => {
    render(<RefundInventoryDetails summary={summary({
      lines: [line({ expectedRestockedQuantity: 0, restockedQuantity: 0, reservedQuantity: 1 }) as never]
    })} />)
    fireEvent.click(trigger())
    expect(screen.getByText(/1 sin reintegro requerido\. 1 unidad pendiente de confirmar\./)).toBeTruthy()
  })

  it('con muchos productos muestra una tanda y carga el resto bajo demanda', () => {
    const lines = Array.from({ length: 60 }, (_, index) => line({ shoppingCartId: `l${index}`, productName: `P${index}` }) as never)
    render(<RefundInventoryDetails summary={summary({ lines })} />)
    fireEvent.click(trigger())
    expect(screen.getAllByRole('button', { name: /^Ver auditoría de/ })).toHaveLength(25)
    fireEvent.click(screen.getByRole('button', { name: /Mostrar 25 más · quedan 35/ }))
    expect(screen.getAllByRole('button', { name: /^Ver auditoría de/ })).toHaveLength(50)
  })

  it('sin devoluciones no se muestra', () => {
    const { container } = render(<RefundInventoryDetails summary={summary({ commercialStatus: 'NOT_REFUNDED' })} />)
    expect(container.firstChild).toBeNull()
  })
})
