import {
 fireEvent, render, screen, waitFor
} from '@testing-library/react'
import type { ComponentProps } from 'react'
import React from 'react'

import { SupplierInvoicesView } from './index'
import { InvoiceForm } from './InvoiceForm'

const pending = [
  { receiptLineId: 'line-1', receiptId: 'receipt-1', receiptNumber: 1, unitName: 'Arroz', pending: 2, unitCost: '1250' },
  { receiptLineId: 'line-2', receiptId: 'receipt-2', receiptNumber: 2, unitName: 'Café', pending: 3, unitCost: '4000' }
]

let prefillLookup: { loading: boolean, errorMessage: string | null } = { loading: false, errorMessage: null }
const refetchPrefill = jest.fn()
const listSupplierProducts = jest.fn()
const catalogItems = [{ id: 'sp-1', unitType: 'PRODUCT', unitId: 'product-1', unitName: 'Arroz', lastCost: '999' }]

const registerDirect = jest.fn()
const registerInvoice = jest.fn()
const replaceRoute = jest.fn()
let keyCount = 0
let query = ''
let deniedOperations: string[] = []
const PREFILL_KEY = 'supplier-catalog-purchase-prefill:store-1:user-1'

beforeEach(() => {
  jest.clearAllMocks()
  sessionStorage.clear()
  prefillLookup = { loading: false, errorMessage: null }
  query = ''
  deniedOperations = []
})

// Identidades nuevas en cada render: es lo que no debe reiniciar el formulario.
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: replaceRoute }), useSearchParams: () => new URLSearchParams(query) }))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: (name: string) => !deniedOperations.includes(name), ready: true, storeId: 'store-1' }) }))
jest.mock('../PurchaseTrend', () => ({ PurchaseTrend: () => null }))
jest.mock('./CreditNoteForm', () => ({ CreditNoteForm: () => null }))

const supplierLookup: Record<string, { id: string, name: string, status: string, isSupplier: boolean }> = {
  'supplier-far': { id: 'supplier-far', name: 'Proveedor lejano', status: 'ACTIVE', isSupplier: true },
  'supplier-archived': { id: 'supplier-archived', name: 'Proveedor archivado', status: 'ARCHIVED', isSupplier: true }
}
jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => `direct-purchase-${++keyCount}`,
  DEDUCT_REASON_LABEL: {},
  useUser: () => [{ id: 'user-1' }],
  useSupplierInvoices: () => ({ items: [], loading: false, errorMessage: null }),
  SUPPLIER_DOC_KIND_LABEL: { ELECTRONIC_INVOICE: 'Factura electrónica' },
  useThirdParties: () => ({ items: [{ id: 'supplier-1', name: 'Proveedor de prueba' }], loading: false, errorMessage: null }),
  useThirdParty: (id?: string | null) => ({ thirdParty: id ? supplierLookup[id] ?? null : null, loading: false }),
  useProductsFood: () => [[], { loading: false }],
  useSupplierProducts: (filter: { unitIds?: string[] }, skip?: boolean) => {
    listSupplierProducts(filter, skip)
    if (!filter.unitIds) {return { items: catalogItems, loading: false }}
    const failed = prefillLookup.loading || Boolean(prefillLookup.errorMessage)
    return { items: failed ? [] : catalogItems.filter(item => filter.unitIds?.includes(item.unitId)), ...prefillLookup, refetch: refetchPrefill }
  },
  usePendingReceiptLines: () => ({ items: pending, loading: false }),
  useSupplierInvoiceMutations: () => ({ registerSupplierInvoice: registerInvoice, registerDirectPurchase: registerDirect, voidSupplierInvoice: jest.fn(), saving: false })
}))

jest.mock('pkg-components', () => ({
  AwesomeModal: ({ children, show, disabled, confirm }: { children: React.ReactNode, show: boolean, disabled?: boolean, confirm?: string }) => show ? <div>{children}<button disabled={disabled}>{confirm}</button></div> : null,
  Button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props}>{children}</button>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>
}))

describe('Compra directa iniciada desde el catálogo del proveedor', () => {
  it('confirma por identificador un proveedor activo fuera de la lista y distingue el archivado', async () => {
    const fill = async () => {
      fireEvent.change(await screen.findByLabelText('Precio de Arroz'), { target: { value: '1250' } })
      fireEvent.change(screen.getByLabelText('Destinación de Arroz'), { target: { value: 'TAXED' } })
      fireEvent.change(screen.getByLabelText('Número*'), { target: { value: 'F-1' } })
      fireEvent.change(screen.getByLabelText('Fecha de emisión*'), { target: { value: '2026-12-01' } })
    }
    const far = render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-far', unitIds: ['product-1'] }} show />)
    await fill()
    expect(screen.getByRole('option', { name: 'Proveedor lejano' })).toBeInTheDocument()
    expect((screen.getByRole('button', { name: 'Registrar factura' }) as HTMLButtonElement).disabled).toBe(false)
    far.unmount()
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-archived', unitIds: ['product-1'] }} show />)
    await fill()
    expect(screen.getByRole('alert')).toHaveTextContent('está archivado')
    expect((screen.getByRole('button', { name: 'Registrar factura' }) as HTMLButtonElement).disabled).toBe(true)
  })
  it('precarga proveedor y producto, pero exige precio y destinación sin inferirlos', async () => {
    render(<InvoiceForm
      onClose={jest.fn()}
      prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }}
      show
    />)

    expect((screen.getByLabelText('Proveedor*') as HTMLSelectElement).value).toBe('supplier-1')
    expect((screen.getByLabelText('Flujo de compra') as HTMLSelectElement).value).toBe('DIRECT')
    expect((await screen.findByLabelText('Cantidad de Arroz') as HTMLInputElement).value).toBe('1')
    expect((screen.getByLabelText('Precio de Arroz') as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('Destinación de Arroz') as HTMLSelectElement).value).toBe('')
    expect((screen.getByRole('button', { name: 'Registrar factura' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Precio de Arroz'), { target: { value: '1250' } })
    expect((screen.getByLabelText('Precio de Arroz') as HTMLInputElement).value).toBe('1250')
  })

  it('resuelve la selección con una consulta específica y quita lo que ya no está en el catálogo', async () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1', 'product-gone'] }} show />)
    expect(await screen.findByLabelText('Cantidad de Arroz')).toBeInTheDocument()
    expect(listSupplierProducts).toHaveBeenCalledWith({ thirdPartyId: 'supplier-1', unitType: 'PRODUCT', unitIds: ['product-1', 'product-gone'] }, false)
    expect(screen.queryByLabelText('Cantidad de product-gone')).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('Se quitó 1 producto de la selección')
  })

  it('no permite registrar mientras la selección precargada no se confirma y ofrece reintento', async () => {
    prefillLookup = { loading: false, errorMessage: 'Sin conexión' }
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron confirmar los productos seleccionados')
    expect(screen.queryByLabelText('Cantidad de product-1')).toBeNull()
    // Aun con una línea agregada a mano y el documento completo, la compra queda bloqueada.
    fireEvent.change(screen.getByLabelText('Agregar producto a compra directa'), { target: { value: 'PRODUCT:product-1' } })
    fireEvent.change(screen.getByLabelText('Precio de Arroz'), { target: { value: '1250' } })
    fireEvent.change(screen.getByLabelText('Destinación de Arroz'), { target: { value: 'TAXED' } })
    fireEvent.change(screen.getByLabelText('Número*'), { target: { value: 'F-1' } })
    fireEvent.change(screen.getByLabelText('Fecha de emisión*'), { target: { value: '2026-12-01' } })
    expect((screen.getByRole('button', { name: 'Registrar factura' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refetchPrefill).toHaveBeenCalledTimes(1)
  })

  it('un prefill de igual contenido y distinta identidad no reinicia lo escrito', async () => {
    const props: ComponentProps<typeof InvoiceForm> = { onClose: jest.fn(), prefill: { thirdPartyId: 'supplier-1', unitIds: ['product-1'] }, show: true }
    const view = render(<InvoiceForm {...props} />)
    fireEvent.change(await screen.findByLabelText('Precio de Arroz'), { target: { value: '1250' } })
    fireEvent.change(screen.getByLabelText('Número*'), { target: { value: 'F-1' } })
    view.rerender(<InvoiceForm {...props} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} />)
    expect(screen.getByLabelText('Precio de Arroz')).toHaveValue('1250')
    expect(screen.getByLabelText('Número*')).toHaveValue('F-1')
  })

  it('si la red falla avisa y el reintento envía la misma clave', async () => {
    registerDirect.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ success: true, invoice: { total: '1250', deductible: '0' } })
    const onClose = jest.fn()
    const { container } = render(<InvoiceForm onClose={onClose} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fireEvent.change(await screen.findByLabelText('Precio de Arroz'), { target: { value: '1250' } })
    fireEvent.change(screen.getByLabelText('Destinación de Arroz'), { target: { value: 'TAXED' } })
    fireEvent.change(screen.getByLabelText('Número*'), { target: { value: 'F-1' } })
    fireEvent.change(screen.getByLabelText('Fecha de emisión*'), { target: { value: '2026-12-01' } })
    const form = container.querySelector('form') as HTMLFormElement
    fireEvent.submit(form)
    expect(await screen.findByRole('alert')).toHaveTextContent('el reintento no duplica la operación')
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.submit(form)
    await waitFor(() => expect(registerDirect).toHaveBeenCalledTimes(2))
    expect(registerDirect.mock.calls[1][0]).toBe(registerDirect.mock.calls[0][0])
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('bloquea la compra si el proveedor precargado no se confirma como activo', async () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-unknown', unitIds: ['product-1'] }} show />)
    fireEvent.change(await screen.findByLabelText('Precio de Arroz'), { target: { value: '1250' } })
    fireEvent.change(screen.getByLabelText('Destinación de Arroz'), { target: { value: 'TAXED' } })
    fireEvent.change(screen.getByLabelText('Número*'), { target: { value: 'F-1' } })
    fireEvent.change(screen.getByLabelText('Fecha de emisión*'), { target: { value: '2026-12-01' } })
    expect(screen.getByRole('alert')).toHaveTextContent('El proveedor seleccionado no se pudo confirmar como activo')
    expect((screen.getByLabelText('Proveedor*') as HTMLSelectElement).value).toBe('supplier-unknown')
    expect((screen.getByRole('button', { name: 'Registrar factura' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('recupera las recepciones pendientes al cambiar el flujo precargado', async () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fireEvent.change(screen.getByLabelText('Flujo de compra'), { target: { value: 'RECEIVED' } })
    expect(await screen.findByLabelText('Cantidad de Arroz · recepción #1')).toHaveValue(2)
  })

  it('al facturar una recepción solo incluye sus líneas pendientes', async () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', receiptId: 'receipt-2' }} show />)
    expect(await screen.findByLabelText('Cantidad de Café · recepción #2')).toHaveValue(3)
    expect(screen.queryByLabelText('Cantidad de Arroz · recepción #1')).toBeNull()
  })
})

describe('Facturas: llegada desde el catálogo del proveedor', () => {
  const stored = JSON.stringify({ flow: 'DIRECT', thirdPartyId: 'supplier-1', unitIds: ['product-1'] })

  it('abre la compra directa con la selección del mismo comercio y usuario, y la lee una sola vez', async () => {
    query = 'catalog=1'
    sessionStorage.setItem(PREFILL_KEY, stored)
    const read = jest.spyOn(Storage.prototype, 'getItem')
    const view = render(<SupplierInvoicesView />)
    fireEvent.change(await screen.findByLabelText('Precio de Arroz'), { target: { value: '1250' } })
    view.rerender(<SupplierInvoicesView />)
    expect(screen.getByLabelText('Precio de Arroz')).toHaveValue('1250')
    expect(read.mock.calls.filter(([key]) => key === PREFILL_KEY)).toHaveLength(1)
    read.mockRestore()
  })

  it('sin permiso de compra directa no abre el formulario y limpia la selección y la dirección', () => {
    query = 'catalog=1'
    deniedOperations = ['registerDirectPurchase']
    sessionStorage.setItem(PREFILL_KEY, stored)
    render(<SupplierInvoicesView />)
    expect(screen.queryByLabelText('Flujo de compra')).toBeNull()
    expect(sessionStorage.getItem(PREFILL_KEY)).toBeNull()
    expect(replaceRoute).toHaveBeenCalledWith('/purchases/invoices')
  })

  it('no usa la selección guardada por otro usuario', () => {
    query = 'catalog=1'
    sessionStorage.setItem('supplier-catalog-purchase-prefill:store-1:user-2', stored)
    render(<SupplierInvoicesView />)
    expect(screen.queryByLabelText('Flujo de compra')).toBeNull()
    expect(replaceRoute).toHaveBeenCalledWith('/purchases/invoices')
  })
})
