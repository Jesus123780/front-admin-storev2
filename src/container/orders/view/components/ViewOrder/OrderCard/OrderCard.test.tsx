import { render, screen } from '@testing-library/react'

import { REGRESSION_ORDERS } from '../../../model/orderBoard.fixtures'
import { OrderCard } from './index'

const order = REGRESSION_ORDERS[0]
const card = (pending: boolean) => (
  <OrderCard order={order} onOpen={jest.fn()} onCopy={jest.fn()} onPrint={jest.fn()} onPdf={jest.fn()} pending={pending} />
)

describe('OrderCard · guardando un movimiento', () => {
  it('muestra el loader en el hueco del menú y no añade filas (sin salto de layout)', () => {
    const { container, rerender } = render(card(false))
    const rows = container.querySelector('article')?.childElementCount
    const menu = screen.getByRole('button', { name: `Acciones de la orden ${order.pCodeRef}` })

    rerender(card(true))
    expect(container.querySelector('article')?.childElementCount).toBe(rows)
    expect(screen.getByRole('button', { name: `Acciones de la orden ${order.pCodeRef}` })).toBe(menu)
    expect(screen.queryByText('Guardando…')).toBeNull()
    // Announced to assistive tech only.
    expect(screen.getByRole('status')).toHaveTextContent(`Guardando ${order.pCodeRef}…`)
    expect(container.querySelector('article')).toHaveAttribute('aria-busy', 'true')
    expect(container.querySelector('article')).toHaveAttribute('data-rainbow', 'process')
  })
})

describe('OrderCard · layout de lista', () => {
  it('nombra la etapa junto a la situación financiera; en el tablero la columna ya la dice', () => {
    const props = { order, onOpen: jest.fn(), onCopy: jest.fn(), onPrint: jest.fn(), onPdf: jest.fn(), stage: { title: 'En cocina', color: '#f90' } }
    const { container, rerender } = render(<OrderCard {...props} />)
    expect(screen.queryByText('En cocina')).toBeNull()

    rerender(<OrderCard {...props} layout="list" />)
    expect(container.querySelector('article')).toHaveAttribute('data-layout', 'list')
    expect(screen.getByText('En cocina')).toBeTruthy()
    expect(screen.getByText('Seguimiento:')).toBeTruthy()
    expect(screen.getByRole('button', { name: `Acciones de la orden ${order.pCodeRef}` })).toBeTruthy()
  })
})
