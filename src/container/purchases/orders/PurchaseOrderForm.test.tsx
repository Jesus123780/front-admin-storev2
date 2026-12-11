import {
 fireEvent, render, screen, waitFor 
} from '@testing-library/react'
import React from 'react'

import { lineSubtotal } from './purchase-order-preview'
import { PurchaseOrderForm } from './PurchaseOrderForm'

jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => 'order-request-0001',
  useThirdParties: () => ({ items: [{ id: 'supplier-1', name: 'Proveedor de prueba', docType: 'NIT', docNumber: '123' }] }),
  useProductsFood: () => [[{ pId: 'product-1', pName: 'Arroz', taxCode: 'IVA_19' }], { loading: false }]
}))
jest.mock('pkg-components', () => ({
  AwesomeModal: ({ children, show }: { children: React.ReactNode, show: boolean }) => show ? <div>{children}</div> : null,
  Button: ({ children, primary, loading, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean, loading?: boolean }) => {
    void primary
    void loading
    return <button {...props}>{children}</button>
  },
  NumberFormat: ({ value }: { value: bigint | null }) => <span>{value === null ? '—' : String(value)}</span>,
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>
}))

const setup = () => {
  const onSubmit = jest.fn(async () => true)
  const onClose = jest.fn()
  render(<PurchaseOrderForm order={null} show submitting={false} onSubmit={onSubmit} onClose={onClose} />)
  return { onSubmit, onClose }
}
const addRice = async () => {
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Arroz' } })
  fireEvent.click(await screen.findByRole('button', { name: 'Arroz + Agregar' }))
}

describe('Orden de compra', () => {
  it('permite cancelar cuando faltan proveedor y productos', () => {
    const { onClose } = setup()
    expect((screen.getByRole('button', { name: 'Crear orden' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('guarda cantidad, precio normalizado, impuesto y nota por producto', async () => {
    const { onSubmit, onClose } = setup()
    fireEvent.change(screen.getByRole('combobox', { name: /Proveedor/ }), { target: { value: 'supplier-1' } })
    await addRice()
    fireEvent.change(screen.getByLabelText('Cantidad de Arroz'), { target: { value: '3' } })
    fireEvent.change(screen.getByLabelText('Precio de Arroz'), { target: { value: '12,35' } })
    fireEvent.change(screen.getByLabelText('Descripción para Arroz'), { target: { value: 'Bolsa de 1 kg' } })
    expect(screen.getAllByText('3705').length).toBe(2)
    fireEvent.click(screen.getByRole('button', { name: 'Crear orden' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ thirdPartyId: 'supplier-1', lines: [{ unitType: 'PRODUCT', unitId: 'product-1', qty: 3, unitPrice: '12.35', taxCode: 'IVA_19', description: 'Bolsa de 1 kg' }] }), 'order-request-0001', null))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('sumar el mismo producto incrementa la cantidad y quitarlo vacía la orden', async () => {
    setup()
    await addRice()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Arroz' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Arroz + 1 unidad' }))
    expect((screen.getByLabelText('Cantidad de Arroz') as HTMLInputElement).value).toBe('2')
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Arroz' }))
    expect(screen.getByText('Tu orden empieza aquí')).toBeTruthy()
  })
  it('rechaza precios inválidos sin enviar la orden', async () => {
    const { onSubmit } = setup()
    fireEvent.change(screen.getByRole('combobox', { name: /Proveedor/ }), { target: { value: 'supplier-1' } })
    await addRice()
    fireEvent.change(screen.getByLabelText('Precio de Arroz'), { target: { value: '-12' } })
    expect((screen.getByRole('button', { name: 'Crear orden' }) as HTMLButtonElement).disabled).toBe(true)
    expect(onSubmit).not.toHaveBeenCalled()
  })
  it('calcula centavos exactos y aplica los límites del dominio', () => {
    expect(lineSubtotal({ qty: 3, unitPrice: '0.10' })).toBe(BigInt(30))
    expect(lineSubtotal({ qty: 1, unitPrice: '0' })).toBe(BigInt(0))
    for (const line of [{ qty: 1.5, unitPrice: '1' }, { qty: 1000001, unitPrice: '1' }, { qty: 0, unitPrice: '1' }, { qty: 1, unitPrice: '1.001' }]) {
      expect(lineSubtotal(line)).toBeNull()
    }
  })
})
