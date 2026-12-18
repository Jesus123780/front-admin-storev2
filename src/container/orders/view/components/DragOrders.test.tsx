import {
 render, screen, within 
} from '@testing-library/react'

import { buildOrderBoard } from '../model/orderBoard'
import {
 BOARD_COLUMNS, BOARD_STATUSES, REGRESSION_ORDERS 
} from '../model/orderBoard.fixtures'
import { DragOrders } from './DragOrders'

// jsdom has no ResizeObserver (used by the horizontal-scroll minimap).
beforeAll(() => {
  globalThis.ResizeObserver = class { observe () {} unobserve () {} disconnect () {} } as unknown as typeof ResizeObserver
})

const noop = jest.fn()
const renderBoard = (columns = BOARD_COLUMNS, onManageStatuses?: () => void, orders = REGRESSION_ORDERS) => render(
  <DragOrders
    model={buildOrderBoard(orders, columns, BOARD_STATUSES)}
    allColumns={columns}
    onOpen={noop}
    onCopy={noop}
    onPrint={noop}
    onPdf={noop}
    onMove={noop}
    onManageStatuses={onManageStatuses}
  />
)
const region = (name: string) => screen.getByRole('heading', { name }).closest('[data-placement]') as HTMLElement

describe('DragOrders: seguimiento y situación financiera separados', () => {
  it('las etapas del comercio y los carriles financieros viven en regiones distintas', () => {
    renderBoard()
    const flow = region('Seguimiento del pedido')
    const money = region('Situación financiera')
    expect(flow).toHaveAttribute('data-placement', 'main')
    expect(money).toHaveAttribute('data-placement', 'aside')
    // Headings read in sentence case; the column names (regions) keep the configured title.
    for (const title of ['Espera', 'Aceptada', 'En proceso', 'Listos']) { expect(within(flow).getByText(title)).toBeInTheDocument() }
    for (const title of ['Concluida', 'Devueltas', 'Rechazada']) {
      expect(within(money).getByText(title)).toBeInTheDocument()
      expect(within(flow).queryByText(title)).toBeNull()
    }
  })

  it('una venta cobrada en una etapa operativa muestra su situación financiera', () => {
    renderBoard()
    const accepted = screen.getByRole('region', { name: /ACEPTADA, 1 elementos/ })
    expect(within(accepted).getByText('Cobrada')).toBeInTheDocument()
    const refunded = screen.getByRole('region', { name: /DEVUELTAS, 1 elementos/ })
    expect(within(refunded).getByText('Devuelta')).toBeInTheDocument()
    expect(screen.getByText('Reembolso pendiente')).toBeInTheDocument()
  })

  it('sin etapas personalizadas explica cómo empezar y ofrece configurarlas', () => {
    const manage = jest.fn()
    const financial = BOARD_COLUMNS.filter(c => c.category === 'FINANCIAL')
    renderBoard(financial, manage, REGRESSION_ORDERS.filter(o => financial.some(c => c.id === o.boardColumnId)))
    expect(screen.getByText('Tu comercio aún no tiene etapas de seguimiento')).toBeInTheDocument()
    screen.getByRole('button', { name: 'Crear etapas' }).click()
    expect(manage).toHaveBeenCalled()
  })

  it('pedidos en una etapa que ya no existe quedan visibles en el seguimiento', () => {
    renderBoard(BOARD_COLUMNS.filter(c => c.id !== 'st-accepted'))
    const flow = region('Seguimiento del pedido')
    expect(within(flow).getByText('Sin etapa válida')).toBeInTheDocument()
    expect(within(flow).getByText('#T-11203789')).toBeInTheDocument()
  })

  it('sin permiso para configurar no ofrece la acción', () => {
    renderBoard()
    expect(screen.queryByRole('button', { name: 'Configurar etapas' })).toBeNull()
  })

  it('avisa cuando el flujo está activo sin transiciones (ninguna etapa puede cambiar)', () => {
    const blocked = BOARD_COLUMNS.map(c => (c.category === 'INTERNAL' ? { ...c, allowedTargets: [] } : c))
    renderBoard(blocked, jest.fn())
    expect(screen.getByText(/ningún pedido puede cambiar de etapa/)).toHaveAttribute('role', 'status')
  })

  it('sin aviso cuando el flujo tiene transiciones o está apagado', () => {
    renderBoard()
    expect(screen.queryByText(/ningún pedido puede cambiar de etapa/)).toBeNull()
  })
})
