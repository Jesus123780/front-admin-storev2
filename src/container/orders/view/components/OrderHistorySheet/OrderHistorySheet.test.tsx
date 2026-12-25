import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import { OrderHistorySheet } from './index'

jest.mock('pkg-components', () => ({
  Icon: () => null,
  LateralModal: ({ open, children, style }: { open: boolean, children: React.ReactNode, style: React.CSSProperties & { translate?: string } }) =>
    open ? <div role="dialog" data-translate={style.translate ?? ''}>{children}</div> : null
}))
jest.mock('../ViewOrder/refund-view/StatusHistory', () => ({
  StatusHistory: ({ saleReference, collapsible }: { saleReference: string, collapsible: boolean }) => <p>{`${saleReference}:${String(collapsible)}`}</p>
}))

// jsdom no implementa PointerEvent con coordenadas.
const pointer = (type: string, clientY: number) => new MouseEvent(type, { bubbles: true, clientY })
const drag = (to: number, end = 'pointerup') => {
  const header = screen.getByText('Historial de movimientos').closest('header')!
  fireEvent(header, pointer('pointerdown', 100))
  fireEvent(header, pointer('pointermove', to))
  const during = screen.getByRole('dialog').dataset.translate
  fireEvent(header, pointer(end, to))

  return during
}

describe('OrderHistorySheet', () => {
  it('cerrado no consulta nada; abierto muestra el historial desplegado del pedido', () => {
    const view = render(<OrderHistorySheet code="A1" open={false} onClose={jest.fn()} />)
    expect(screen.queryByText(/A1/)).toBeNull()
    view.rerender(<OrderHistorySheet code="A1" open onClose={jest.fn()} />)
    expect(screen.getByText('A1:false')).toBeInTheDocument()
    expect(screen.getByText('Pedido A1')).toBeInTheDocument()
  })

  it('arrastrar hacia abajo lo cierra; un arrastre corto, hacia arriba o interrumpido vuelve a su sitio', () => {
    const onClose = jest.fn()
    render(<OrderHistorySheet code="A1" open onClose={onClose} />)
    expect(drag(195)).toBe('0 95px')
    expect(drag(20)).toBe('')
    drag(400, 'pointercancel')
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog').dataset.translate).toBe('')
    drag(196)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('enfoca «Cerrar» al abrir y devuelve el foco al cerrar', () => {
    const tree = (open: boolean) => <><button type="button">Historial</button><OrderHistorySheet code="A1" open={open} onClose={jest.fn()} /></>
    const view = render(tree(false))
    screen.getByText('Historial').focus()
    view.rerender(tree(true))
    expect(screen.getByRole('button', { name: 'Cerrar historial' })).toHaveFocus()
    view.rerender(tree(false))
    expect(screen.getByText('Historial')).toHaveFocus()
  })
})
