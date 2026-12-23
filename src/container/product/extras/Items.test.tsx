import {
 fireEvent, render, screen 
} from '@testing-library/react'
import type { ComponentProps } from 'react'

import Items from './Items'

jest.mock('pkg-components', () => ({
  QuantityButton: jest.requireActual('pkg-components/stories/molecules/QuantityButton').QuantityButton,
  numberFormat: String,
  RippleButton: ({ children, onClick, 'aria-label': label }: ComponentProps<'button'>) => (
    <button aria-label={label} onClick={onClick}>{children}</button>
  ),
  Text: ({ children }: ComponentProps<'span'>) => <span>{children}</span>,
  Icon: () => null
}))

it('selects the quantity when the card is clicked and keeps its remove action independent', () => {
  const setQuantity = jest.fn()
  const remove = jest.fn()
  render(
    <Items
      dataExtra={[{ exPid: 'mini', extraName: 'Hamburguesa mini', quantity: 12, manageStock: false }]}
      editing={false}
      handleRemoveExtra={remove}
      handleSetExtraQuantity={setQuantity}
    />
  )

  fireEvent.click(screen.getByRole('heading', { name: 'Hamburguesa mini' }))
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Cantidad de Hamburguesa mini' })
  expect(input).toHaveFocus()
  expect(input.selectionStart).toBe(0)
  expect(input.selectionEnd).toBe(2)

  fireEvent.keyDown(input, { key: 'ArrowUp' })
  expect(setQuantity).toHaveBeenCalledWith('mini', 13)

  input.blur()
  fireEvent.click(screen.getByRole('button', { name: 'Quitar Hamburguesa mini del producto' }))
  expect(remove).toHaveBeenCalledTimes(1)
  expect(input).not.toHaveFocus()
})

it('applies the typed quantity while typing, capped by the available stock', () => {
  const setQuantity = jest.fn()
  render(
    <Items
      dataExtra={[{ exPid: 'mini', extraName: 'Hamburguesa mini', quantity: 1, manageStock: true, availableStock: 4, stock: 4 }]}
      editing={false}
      handleSetExtraQuantity={setQuantity}
    />
  )
  const input = screen.getByRole<HTMLInputElement>('textbox', { name: 'Cantidad de Hamburguesa mini' })

  fireEvent.change(input, { target: { value: '3' } })
  expect(setQuantity).toHaveBeenLastCalledWith('mini', 3)

  fireEvent.change(input, { target: { value: '30' } })
  expect(setQuantity).toHaveBeenLastCalledWith('mini', 4)
  expect(input).toHaveValue('4')
})

it('sin el dato de control de inventario respeta el límite, como el servidor', () => {
  const setQuantity = jest.fn()
  render(
    <Items
      dataExtra={[{ exPid: 'mini', extraName: 'Hamburguesa mini', quantity: 1, manageStock: null, availableStock: 4, stock: 4 }]}
      editing={false}
      handleSetExtraQuantity={setQuantity}
    />
  )
  fireEvent.change(screen.getByRole('textbox', { name: 'Cantidad de Hamburguesa mini' }), { target: { value: '30' } })
  expect(setQuantity).toHaveBeenLastCalledWith('mini', 4)
})
