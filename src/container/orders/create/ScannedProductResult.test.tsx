import '@testing-library/jest-dom'

import {
 fireEvent, render, screen 
} from '@testing-library/react'
import React from 'react'

import {
 remainingUnits, ScannedProductResult, scannedQuantity 
} from './ScannedProductResult'

const money = (value: number): string => `$ ${value}`
const product = { pId: 'p1', pName: 'Pepsi 400 ml', ProPrice: 3500, manageStock: true, stock: 3 }
const handlers = () => ({ onIncrement: jest.fn(), onDecrement: jest.fn(), onCreate: jest.fn(), onDismiss: jest.fn() })

describe('scannedQuantity', () => {
  it('lee las unidades del producto en el carrito', () => {
    const cart = [{ pId: 'p1', ProQuantity: 2 }, { pId: 7, ProQuantity: '4' }]
    expect(scannedQuantity(cart, 'p1')).toBe(2)
    expect(scannedQuantity(cart, '7')).toBe(4)
    expect(scannedQuantity(cart, 'otro')).toBe(0)
    expect(scannedQuantity(null, 'p1')).toBe(0)
    expect(scannedQuantity(cart, null)).toBe(0)
    expect(scannedQuantity([{ pId: 'p1', ProQuantity: 'x' }], 'p1')).toBe(0)
  })
})

describe('remainingUnits', () => {
  it('solo limita cuando el producto controla inventario y se conoce su saldo', () => {
    expect(remainingUnits({ manageStock: true, stock: 3 }, 1)).toBe(2)
    expect(remainingUnits({ manageStock: true, stock: 3 }, 5)).toBe(0)
    // Lo disponible para vender (descontadas las mesas abiertas) manda sobre el saldo.
    expect(remainingUnits({ manageStock: true, stock: 10, availableStock: 4 }, 1)).toBe(3)
    expect(remainingUnits({ manageStock: false, stock: 0 }, 9)).toBeNull()
    expect(remainingUnits({}, 1)).toBeNull()
  })
})

describe('ScannedProductResult', () => {
  it('sin lectura no muestra nada', () => {
    const { container } = render(<ScannedProductResult result={null} cart={[]} formatMoney={money} {...handlers()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('producto leído: cantidad del carrito, precio, existencias y ajuste de unidades', () => {
    const h = handlers()
    render(
      <ScannedProductResult
        result={{ status: 'found', code: '123', product }} cart={[{ pId: 'p1', ProQuantity: 2 }]} formatMoney={money} {...h}
      />
    )
    expect(screen.getByRole('group', { name: 'Cantidad de Pepsi 400 ml' })).toHaveTextContent('2')
    expect(screen.getByText('$ 3500')).toBeInTheDocument()
    expect(screen.getByText('1 disponible más')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sumar una unidad' }))
    expect(h.onIncrement).toHaveBeenCalledWith(product)
    fireEvent.click(screen.getByRole('button', { name: 'Quitar una unidad' }))
    expect(h.onDecrement).toHaveBeenCalledWith(product)
    expect(h.onDismiss).not.toHaveBeenCalled()
  })

  it('al quitar la última unidad cierra la tarjeta', () => {
    const h = handlers()
    render(
      <ScannedProductResult
        result={{ status: 'found', code: '123', product }} cart={[{ pId: 'p1', ProQuantity: 1 }]} formatMoney={money} {...h}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Quitar del carrito' }))
    expect(h.onDecrement).toHaveBeenCalledTimes(1)
    expect(h.onDismiss).toHaveBeenCalledTimes(1)
  })

  it('sin más existencias bloquea sumar', () => {
    render(
      <ScannedProductResult
        result={{ status: 'found', code: '123', product }} cart={[{ pId: 'p1', ProQuantity: 3 }]} formatMoney={money} {...handlers()}
      />
    )
    expect(screen.getByText('Sin más existencias')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sumar una unidad' })).toBeDisabled()
  })

  it('código sin producto: crea con ese código solo si hay permiso', () => {
    const h = handlers()
    const { rerender } = render(
      <ScannedProductResult result={{ status: 'not_found', code: '23423423' }} cart={[]} formatMoney={money} {...h} />
    )
    fireEvent.click(screen.getByRole('button', { name: /Crear producto/ }))
    expect(h.onCreate).toHaveBeenCalledWith('23423423')
    rerender(
      <ScannedProductResult result={{ status: 'not_found', code: '23423423' }} cart={[]} formatMoney={money} {...h} onCreate={undefined} />
    )
    expect(screen.queryByRole('button', { name: /Crear producto/ })).toBeNull()
  })

  it('mientras busca muestra el código leído', () => {
    render(<ScannedProductResult result={{ status: 'loading', code: '999' }} cart={[]} formatMoney={money} {...handlers()} />)
    expect(screen.getByText('Código 999')).toBeInTheDocument()
  })
})
