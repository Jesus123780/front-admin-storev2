import {
  fireEvent, render, screen
} from '@testing-library/react'
import type { ThirdParty } from 'npm-pkg-hook'

import { SupplierDetailsPanel } from './SupplierDetailsPanel'

const mockProducts = jest.fn()
const mockOrders = jest.fn()
const mockInvoices = jest.fn()
const mockAllowed = jest.fn()
const mockRetry = jest.fn(async () => undefined)
const empty = { items: [], total: 0, loading: false, errorMessage: null, refetch: mockRetry }

jest.mock('../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: mockAllowed }) }))
jest.mock('npm-pkg-hook', () => ({
  PURCHASE_ORDER_STATUS_LABEL: { RECEIVED: 'Recibida' },
  useMunicipality: () => ({ municipality: null }),
  useSupplierProducts: (args: unknown) => mockProducts(args),
  usePurchaseOrders: (args: unknown) => mockOrders(args),
  useSupplierInvoices: (args: unknown) => mockInvoices(args)
}))

const supplier: ThirdParty = {
  id: 's-1', name: 'Trigo SAS', tradeName: 'Trigo', kind: 'JURIDICA', docType: 'NIT', docNumber: '900123456', dv: '8',
  isCustomer: false, isSupplier: true, phone: null, email: null, contactName: null, address: null, municipalityCode: null,
  notes: null, paymentTermDays: 1, status: 'ACTIVE', createdAt: '', updatedAt: '', currentProfile: null
}
const setup = (item = supplier) => {
  const onEdit = jest.fn()
  const onProducts = jest.fn()
  render(<SupplierDetailsPanel supplier={item} onClose={jest.fn()} onEdit={onEdit} onProducts={onProducts} />)
  return { onEdit, onProducts }
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  mockAllowed.mockReturnValue(true)
  mockProducts.mockReturnValue(empty)
  mockOrders.mockReturnValue(empty)
  mockInvoices.mockReturnValue(empty)
})

describe('Consulta rápida del proveedor', () => {
  it('usa los datos del listado y no deduce responsabilidades por ser NIT', () => {
    const { onEdit } = setup()
    expect(screen.getByRole('dialog', { name: 'Información del proveedor' })).toBeInTheDocument()
    expect(screen.getByText('Trigo')).toBeInTheDocument()
    expect(screen.getByText('Trigo SAS')).toBeInTheDocument()
    expect(screen.getByText('NIT 900123456-8')).toBeInTheDocument()
    expect(screen.getByText('1 día')).toBeInTheDocument()
    expect(screen.getByText('Sin perfil tributario.')).toBeInTheDocument()
    expect(screen.queryByText(/IVA/)).toBeNull()
    expect(mockProducts).not.toHaveBeenCalled()
    expect(mockOrders).not.toHaveBeenCalled()
    expect(mockInvoices).not.toHaveBeenCalled()
    click('Editar proveedor')
    expect(onEdit).toHaveBeenCalledTimes(1)
  })

  it('expone cada responsabilidad vigente para copiar por separado', () => {
    setup({
      ...supplier, status: 'ARCHIVED', tradeName: 'Trigo SAS',
      currentProfile: {
        id: 'tax-1', validFrom: '2026-11-18', validTo: null, actorId: 'u-1', reason: 'Alta', createdAt: '',
        vatResponsible: false, incResponsible: true, invoicingObligation: true, largeTaxpayer: false, selfWithholder: false, simpleRegime: false
      }
    })
    expect(screen.getAllByText('Trigo SAS')).toHaveLength(1)
    expect(screen.getByText('Archivado')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copiar No responsable de IVA' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copiar Responsable de INC' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copiar Obligado a facturar' })).toBeInTheDocument()
    expect(screen.queryByText(/Gran contribuyente/)).toBeNull()
  })

  it('oculta las secciones restringidas y solo abre el catálogo con permiso', () => {
    mockAllowed.mockImplementation((operation, type) => operation === 'supplierProducts' && type === 'QUERY')
    const { onProducts } = setup()
    expect(screen.queryByRole('button', { name: 'Editar proveedor' })).toBeNull()
    expect(screen.queryByText('Facturas y saldos pendientes')).toBeNull()
    expect(screen.queryByText(/Historial de órdenes/)).toBeNull()
    click('Productos asociados')
    expect(mockProducts).toHaveBeenCalledWith({ thirdPartyId: 's-1', limit: 5, offset: 0 })
    expect(screen.getByText('Todavía no hay productos asociados.')).toBeInTheDocument()
    click('Abrir catálogo')
    expect(onProducts).toHaveBeenCalledTimes(1)
    expect(mockInvoices).not.toHaveBeenCalled()
    expect(mockOrders).not.toHaveBeenCalled()
  })

  it('pagina facturas por proveedor y no muestra datos ajenos de la caché', () => {
    mockInvoices.mockReturnValue({
      ...empty, total: 6,
      items: [
        { id: 'i-1', thirdPartyId: 's-1', docNumber: 'FE-100', balance: '10.00', total: '20.00', status: 'POSTED', dueDate: '2026-11-18', issueDate: '2026-10-18' },
        { id: 'i-2', thirdPartyId: 's-2', docNumber: 'FE-200' }
      ]
    })
    setup()
    click('Facturas y saldos pendientes')
    expect(mockInvoices).toHaveBeenCalledWith({ thirdPartyId: 's-1', onlyOpen: true, limit: 5, offset: 0, sortBy: 'dueDate', sortDir: 'ASC' })
    expect(screen.getByText('FE-100')).toBeInTheDocument()
    expect(screen.queryByText('FE-200')).toBeNull()
    click('Siguiente')
    expect(mockInvoices).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 5 }))
    fireEvent.click(screen.getByRole('radio', { name: 'Todas' }))
    expect(mockInvoices).toHaveBeenLastCalledWith(expect.objectContaining({ onlyOpen: false, offset: 0, sortBy: 'issueDate' }))
    expect(mockOrders).not.toHaveBeenCalled()
  })

  it('permite reintentar al fallar el historial de órdenes', () => {
    mockOrders.mockReturnValue({ ...empty, errorMessage: 'Offline' })
    setup()
    click('Historial de órdenes de compra')
    expect(mockOrders).toHaveBeenCalledWith({ thirdPartyId: 's-1', limit: 5, offset: 0 })
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron cargar los datos.')
    click('Reintentar')
    expect(mockRetry).toHaveBeenCalledTimes(1)
  })
})
