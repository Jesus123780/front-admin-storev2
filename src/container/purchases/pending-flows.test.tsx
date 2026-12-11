import {
 fireEvent, render, screen, waitFor 
} from '@testing-library/react'
import React from 'react'

import { SupplierProductsDialog } from '../suppliers/SupplierProductsDialog'
import { ApplyAdvanceDialog } from './payables/ApplyAdvanceDialog'

const upsert = jest.fn()
const remove = jest.fn()
const apply = jest.fn()
const refresh = jest.fn(async () => undefined)
let permitted = true
const supplier = { id: 'supplier-1', name: 'Proveedor', status: 'ACTIVE' }
const payment = { id: 'payment-1', number: 1, thirdPartyId: 'supplier-1', supplierName: 'Proveedor', unapplied: '10.00' }
jest.mock('../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => permitted }) }))
jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => 'advance-ui-001',
  useSupplierProducts: () => ({ items: [{ id: 'sp-1', unitType: 'PRODUCT', unitId: 'product-1', unitName: 'Arroz', supplierSku: 'AR-1', purchaseUnit: 'Caja', conversionFactor: 12, preferred: true, lastCost: '100' }], loading: false, refetch: refresh }),
  usePurchaseOrderMutations: () => ({ upsertSupplierProduct: upsert, removeSupplierProduct: remove, saving: false }),
  useProductsFood: () => [[{ pId: 'product-1', pName: 'Arroz' }], {}],
  useExtProductFoodsAll: () => [jest.fn(), { data: [], loading: false }],
  useSupplierInvoices: () => ({ items: [{ id: 'invoice-1', number: 1, thirdPartyId: 'supplier-1', balance: '6.00' }], loading: false, errorMessage: null }),
  useSupplierPaymentMutations: () => ({ applySupplierAdvance: apply, saving: false })
}))
jest.mock('pkg-components', () => ({
  AwesomeModal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Button: ({ children, primary, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) => { void primary; return <button {...props}>{children}</button> },
  NumberFormat: ({ value }: { value: string | bigint | null }) => <span>{String(value)}</span>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>
}))

beforeEach(() => { jest.clearAllMocks(); permitted = true; upsert.mockResolvedValue({ success: true }); remove.mockResolvedValue({ success: true }); apply.mockResolvedValue({ success: true }) })

describe('Catálogo por proveedor', () => {
  it('actualiza presentación y factor usando la API existente', async () => {
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    fireEvent.change(screen.getByLabelText('Unidades por presentación'), { target: { value: '24' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar relación' }))
    await waitFor(() => expect(upsert).toHaveBeenCalledWith({ thirdPartyId: 'supplier-1', unitType: 'PRODUCT', unitId: 'product-1', supplierSku: 'AR-1', purchaseUnit: 'Caja', conversionFactor: 24, preferred: true }))
    expect(refresh).toHaveBeenCalled()
  })
  it('requiere confirmación para desvincular sin eliminar compras', async () => {
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Desvincular' }))
    expect(remove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Desvincular producto' }))
    await waitFor(() => expect(remove).toHaveBeenCalledWith('sp-1'))
  })
  it('oculta acciones de escritura sin permiso', () => {
    permitted = false
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    expect(screen.queryByRole('button', { name: 'Guardar relación' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Desvincular' })).toBeNull()
  })
})
describe('Aplicación de anticipo', () => {
  it('envía la aplicación con clave de reintento y cierra solo tras éxito', async () => {
    const close = jest.fn()
    render(<ApplyAdvanceDialog payment={payment as Parameters<typeof ApplyAdvanceDialog>[0]['payment']} onClose={close} />)
    fireEvent.change(screen.getByLabelText('Aplicar a factura 1'), { target: { value: '5,25' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar anticipo' }))
    await waitFor(() => expect(apply).toHaveBeenCalledWith('payment-1', [{ invoiceId: 'invoice-1', amount: '5.25' }], 'advance-ui-001'))
    expect(close).toHaveBeenCalledTimes(1)
  })
  it('no envía abonos mayores al saldo', () => {
    render(<ApplyAdvanceDialog payment={payment as Parameters<typeof ApplyAdvanceDialog>[0]['payment']} onClose={jest.fn()} />)
    fireEvent.change(screen.getByLabelText('Aplicar a factura 1'), { target: { value: '6.01' } })
    expect((screen.getByRole('button', { name: 'Aplicar anticipo' }) as HTMLButtonElement).disabled).toBe(true)
    expect(apply).not.toHaveBeenCalled()
  })
})
