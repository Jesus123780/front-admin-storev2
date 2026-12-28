import {
 fireEvent, render, screen, within 
} from '@testing-library/react'

import { buildOrderBoard } from '../model/orderBoard'
import {
 BOARD_COLUMNS, BOARD_STATUSES, REGRESSION_ORDERS 
} from '../model/orderBoard.fixtures'
import { DragOrders, FINANCIAL_PANEL_KEY } from './DragOrders'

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
  beforeEach(() => { window.localStorage.setItem(FINANCIAL_PANEL_KEY, 'open') })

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

  it('la versión reemplazada va a CORREGIDAS y no dice «Devuelta»', () => {
    const [first, ...rest] = REGRESSION_ORDERS.filter(o => o.boardColumnId === 'REFUNDED')
    renderBoard(BOARD_COLUMNS, undefined, [{ ...first, boardColumnId: 'CORRECTED' }, ...rest])
    const corrected = screen.getByRole('region', { name: /CORREGIDAS, 1 elementos/ })
    expect(within(corrected).getByText('Corregida')).toBeInTheDocument()
    expect(within(corrected).getByText(/Versión reemplazada/)).toBeInTheDocument()
    expect(within(corrected).queryByText(/Devuel/)).toBeNull()
  })

  it('CORREGIDAS vacía habla de correcciones, no de devoluciones', () => {
    renderBoard()
    expect(within(screen.getByRole('region', { name: /CORREGIDAS, 0 elementos/ })).getByText('Ninguna venta corregida')).toBeInTheDocument()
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

  /** Evalúa la consulta como un navegador de ese ancho y puntero; lo que no conoce no coincide. */
  const matches = (query: string, width: number, coarse: boolean) => query.split(',').some(part => {
    const max = /^\(max-width: (\d+)px\)$/.exec(part.trim())

    return max ? width <= Number(max[1]) : part.trim() === '(pointer: coarse)' && coarse
  })

  it.each([
    ['escritorio', 1440, false, false],
    ['ventana de 961 px con ratón', 961, false, false],
    ['ventana de 960 px con ratón', 960, false, true],
    ['móvil', 390, true, true],
    ['tableta en horizontal', 1180, true, true]
  ])('%s: el deslizamiento de la tarjeta solo existe en escritorio', (_, width, coarse, touch) => {
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({ matches: matches(query, width, coarse), addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia
    try {
      renderBoard()
      expect(screen.queryAllByLabelText(/^Acciones rápidas de la orden/).length > 0).toBe(!touch)
      expect(screen.getByRole('button', { name: 'Ver detalle de la orden T-11203789' })).toBeInTheDocument()
    } finally { window.matchMedia = original }
  })

  it('sin aviso cuando el flujo tiene transiciones o está apagado', () => {
    renderBoard()
    expect(screen.queryByText(/ningún pedido puede cambiar de etapa/)).toBeNull()
  })
})

describe('DragOrders: panel financiero plegable', () => {
  beforeEach(() => { window.localStorage.clear() })

  it('empieza plegado y conserva a la vista el total de Concluida, Devueltas y Rechazada', () => {
    renderBoard()
    const rail = region('Situación financiera')
    expect(rail).toHaveAttribute('data-collapsed')
    for (const title of ['Concluida', 'Devueltas', 'Rechazada']) {
      expect(within(rail).getByRole('button', { name: new RegExp(`^Ver ${title}, \\d+ elementos$`) })).toBeInTheDocument()
    }
  })

  it('pulsar Concluida abre el panel y la preferencia se recuerda', () => {
    const { unmount } = renderBoard()
    fireEvent.click(screen.getByRole('button', { name: /^Ver Concluida/ }))
    expect(screen.getByRole('region', { name: /^CONCLUIDA/ })).toBeInTheDocument()
    unmount()
    renderBoard()
    expect(screen.getByRole('region', { name: /^CONCLUIDA/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar panel' }))
    expect(window.localStorage.getItem(FINANCIAL_PANEL_KEY)).toBe('collapsed')
    expect(screen.queryByRole('region', { name: /^CONCLUIDA/ })).toBeNull()
  })

  it('si solo se ven carriles financieros, o el comercio no tiene etapas, no se pliega', () => {
    renderBoard(BOARD_COLUMNS.filter(c => c.category === 'FINANCIAL'))
    expect(screen.getByRole('region', { name: /^CONCLUIDA/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ocultar panel' })).toBeNull()
  })
})
