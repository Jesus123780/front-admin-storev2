import { renderHook } from '@testing-library/react'

import { useSaleParamSync } from './useSaleParamSync'

const setup = (initial: string | null, openCode = '', panelOpen = openCode !== '') => {
  const openSale = jest.fn().mockResolvedValue(undefined)
  const view = renderHook(({ param, code, isOpen }: { param: string | null, code: string, isOpen: boolean }) => { useSaleParamSync(param, code, isOpen, openSale) }, { initialProps: { param: initial, code: openCode, isOpen: panelOpen } })
  return { openSale, rerender: (param: string | null, code = openCode, isOpen = panelOpen) => { view.rerender({ param, code, isOpen }) } }
}

it('el valor inicial no abre nada (lo hace el enlace directo)', () => {
  const { openSale } = setup('T-1')
  expect(openSale).not.toHaveBeenCalled()
})

it('navegar a otra venta con el tablero abierto la abre sin reescribir la URL', () => {
  const { openSale, rerender } = setup(null)
  rerender('T-61449539')
  expect(openSale).toHaveBeenCalledWith('T-61449539', false)
  rerender('T-61449539')
  expect(openSale).toHaveBeenCalledTimes(1)
})

it('no recarga la venta ya abierta ni actúa al quitar el parámetro', () => {
  const { openSale, rerender } = setup(null, 'T-1')
  rerender('T-1')
  rerender(null)
  expect(openSale).not.toHaveBeenCalled()
})

it('tras cerrar el panel, navegar de nuevo a la misma venta la reabre', () => {
  const { openSale, rerender } = setup(null, '')
  rerender('T-1', 'T-1', true)
  // hideSale deja el código de la última venta con el panel cerrado.
  rerender(null, 'T-1', false)
  rerender('T-1', 'T-1', false)
  expect(openSale).toHaveBeenCalledTimes(1)
  expect(openSale).toHaveBeenCalledWith('T-1', false)
})
