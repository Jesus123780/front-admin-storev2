import {
 fireEvent, render, screen, waitFor 
} from '@testing-library/react'
import React from 'react'

import { lineSubtotal } from './purchase-order-preview'
import { PurchaseOrderForm } from './PurchaseOrderForm'

let mockSupplierCatalog: Array<{ unitType: string, unitId: string, unitName: string, supplierSku?: string | null, lastCost?: string | null }> = [{ unitType: 'PRODUCT', unitId: 'product-1', unitName: 'Arroz' }]
const mockSupplier = { id: 'supplier-1', name: 'Proveedor de prueba', tradeName: null, docType: 'NIT', docNumber: '123', dv: '4', contactName: 'Ana', phone: '3001234567', email: null, paymentTermDays: 30 }
let mockPrefillLookup: { loading: boolean, errorMessage: string | null } = { loading: false, errorMessage: null }
const mockRefetchPrefill = jest.fn()
const mockListSupplierProducts = jest.fn()

beforeEach(() => {
  jest.clearAllMocks()
  mockPrefillLookup = { loading: false, errorMessage: null }
  mockSupplierCatalog = [{ unitType: 'PRODUCT', unitId: 'product-1', unitName: 'Arroz' }]
})

jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => 'order-request-0001',
  useThirdParties: () => ({ items: [mockSupplier], loading: false, errorMessage: null }),
  useThirdParty: (id: string | null) => ({ thirdParty: id === mockSupplier.id ? mockSupplier : null, loading: false }),
  useSupplierProductCounts: () => ({ counts: new Map([['supplier-1', 1]]), loading: false }),
  useThirdPartyMutations: () => ({ saving: false }),
  useProductsFood: () => [[{ pId: 'product-1', pName: 'Arroz', taxCode: 'IVA_19' }], { loading: false }],
  useSupplierProducts: (filter: { unitIds?: string[] }, skip?: boolean) => {
    mockListSupplierProducts(filter, skip)
    if (!filter.unitIds) {return { items: mockSupplierCatalog, total: mockSupplierCatalog.length, loading: false, errorMessage: null }}
    const failed = mockPrefillLookup.loading || Boolean(mockPrefillLookup.errorMessage)
    return { items: failed ? [] : mockSupplierCatalog.filter(item => filter.unitIds?.includes(item.unitId)), ...mockPrefillLookup, refetch: mockRefetchPrefill }
  }
}))
jest.mock('pkg-components', () => ({
  AwesomeModal: ({ children, show }: { children: React.ReactNode, show: boolean }) => show ? <div>{children}</div> : null,
  Button: ({ children, primary, loading, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean, loading?: boolean }) => {
    void primary
    void loading
    return <button aria-label={props.title} {...props}>{children}</button>
  },
  Icon: () => null,
  InputDate: () => null,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  AmountInput: ({ onValueChange, value, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { onValueChange: (value: string) => void }) => <input aria-label={props['aria-label']} onChange={event => onValueChange(event.target.value)} value={value} />,
  getCurrencySymbol: () => '$',
  InputHooks: (props: React.InputHTMLAttributes<HTMLInputElement>) => <input aria-label={props['aria-label']} onChange={props.onChange} value={props.value} />,
  QuantityButton: ({ inputAriaLabel, quantity, onChangeQuantity }: { inputAriaLabel: string, quantity: number, onChangeQuantity: (value: number) => void }) => <input aria-label={inputAriaLabel} onChange={event => onChangeQuantity(Number(event.target.value))} value={quantity} />,
  Options: ({ active, children, handleClick, label }: { active: boolean, children: React.ReactNode, handleClick: () => void, label: string }) => <div><button type='button' onClick={handleClick}>{label}</button>{active && children}</div>,
  NewSelect: ({ ariaLabel, title, value, options, getOptionLabel, getOptionValue, onValueChange }: {
    ariaLabel?: string, title: string, value: string, options: unknown[], getOptionValue: (option: unknown) => string, getOptionLabel: (option: unknown) => string, onValueChange: (value: string, option: unknown) => void
  }) => <select aria-label={ariaLabel ?? title} value={value} onChange={event => {
    const next = event.target.value
    onValueChange(next, options.find(option => getOptionValue(option) === next) ?? null)
  }}><option value='' />{options.map(option => <option key={getOptionValue(option)} value={getOptionValue(option)}>{getOptionLabel(option)}</option>)}</select>,
  NumberFormat: ({ value }: { value: bigint | string | null }) => <span>{value === null ? '—' : String(value)}</span>,
  HighlightMatch: ({ text }: { text: string }) => <span>{text}</span>,
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>
}))

const setup = () => {
  const onSubmit = jest.fn(async () => true)
  const onClose = jest.fn()
  render(<PurchaseOrderForm order={null} show submitting={false} onSubmit={onSubmit} onClose={onClose} />)
  return { onSubmit, onClose }
}
const addRice = () => fireEvent.change(screen.getByRole('combobox', { name: 'Agregar producto' }), { target: { value: 'PRODUCT:product-1' } })

describe('Orden de compra', () => {
  it('precarga proveedor y productos del catálogo sin inventar el precio de compra', async () => {
    render(<PurchaseOrderForm
      order={null}
      prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }}
      show
      submitting={false}
      onSubmit={jest.fn(async () => true)}
      onClose={jest.fn()}
    />)
    await screen.findByLabelText('Cantidad de Arroz')
    expect((screen.getByRole('combobox', { name: /Proveedor/ }) as HTMLSelectElement).value).toBe('supplier-1')
    expect((screen.getByLabelText('Cantidad de Arroz') as HTMLInputElement).value).toBe('1')
    expect((screen.getByLabelText('Precio de Arroz') as HTMLInputElement).value).toBe('')
    expect((screen.getByRole('button', { name: 'Crear orden' }) as HTMLButtonElement).disabled).toBe(true)
  })
  it('resuelve la selección con una consulta específica y quita lo que ya no está en el catálogo', async () => {
    render(<PurchaseOrderForm order={null} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1', 'product-gone'] }} show submitting={false} onSubmit={jest.fn(async () => true)} onClose={jest.fn()} />)
    await screen.findByLabelText('Cantidad de Arroz')
    expect(mockListSupplierProducts).toHaveBeenCalledWith({ thirdPartyId: 'supplier-1', unitType: 'PRODUCT', unitIds: ['product-1', 'product-gone'] }, false)
    expect(screen.queryByLabelText('Cantidad de product-gone')).toBeNull()
    expect(screen.getByText(/Se quitó 1 producto de la selección/)).toBeInTheDocument()
  })
  it('no permite crear la orden mientras la selección precargada no se confirma y ofrece reintento', () => {
    mockPrefillLookup = { loading: false, errorMessage: 'Sin conexión' }
    const onSubmit = jest.fn(async () => true)
    render(<PurchaseOrderForm order={null} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show submitting={false} onSubmit={onSubmit} onClose={jest.fn()} />)
    expect(screen.getByText(/No se pudieron confirmar los productos seleccionados/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Cantidad de product-1')).toBeNull()
    // Aun con una línea agregada a mano y su precio, la orden queda bloqueada.
    addRice()
    fireEvent.change(screen.getByLabelText('Precio de Arroz'), { target: { value: '10' } })
    expect((screen.getByRole('button', { name: 'Crear orden' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(mockRefetchPrefill).toHaveBeenCalledTimes(1)
    expect(onSubmit).not.toHaveBeenCalled()
  })
  it('un prefill de igual contenido y distinta identidad no reinicia lo escrito', async () => {
    const props = { order: null, show: true, submitting: false, onSubmit: jest.fn(async () => true), onClose: jest.fn() }
    const view = render(<PurchaseOrderForm {...props} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} />)
    fireEvent.change(await screen.findByLabelText('Precio de Arroz'), { target: { value: '10' } })
    view.rerender(<PurchaseOrderForm {...props} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} />)
    expect(screen.getByLabelText('Precio de Arroz')).toHaveValue('10')
  })
  it('permite cancelar cuando faltan proveedor y productos', () => {
    const { onClose } = setup()
    expect((screen.getByRole('button', { name: 'Crear orden' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('guarda cantidad, precio normalizado, impuesto y nota por producto', async () => {
    const { onSubmit, onClose } = setup()
    fireEvent.change(screen.getByRole('combobox', { name: /Proveedor/ }), { target: { value: 'supplier-1' } })
    addRice()
    expect(screen.getByLabelText('Precio de Arroz')).toHaveValue('')
    expect(screen.getByLabelText('Impuesto de compra de Arroz')).toHaveValue('')
    fireEvent.change(screen.getByLabelText('Cantidad de Arroz'), { target: { value: '3' } })
    fireEvent.change(screen.getByLabelText('Precio de Arroz'), { target: { value: '12.35' } })
    fireEvent.change(screen.getByLabelText('Impuesto de compra de Arroz'), { target: { value: 'IVA_19' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar nota de Arroz' }))
    fireEvent.change(screen.getByLabelText('Descripción para Arroz'), { target: { value: 'Bolsa de 1 kg' } })
    expect(screen.getAllByText('3705').length).toBe(2)
    fireEvent.click(screen.getByRole('button', { name: 'Crear orden' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ thirdPartyId: 'supplier-1', lines: [{ unitType: 'PRODUCT', unitId: 'product-1', qty: 3, unitPrice: '12.35', taxCode: 'IVA_19', description: 'Bolsa de 1 kg' }] }), 'order-request-0001', null))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('marca como activa la línea recién agregada para dibujar su contorno', () => {
    setup()
    addRice()
    const card = screen.getByLabelText('Precio de Arroz').closest('article') as HTMLElement
    expect(card).toHaveAttribute('data-selected', 'true')
  })
  it('sumar el mismo producto incrementa la cantidad y quitarlo vacía la orden', () => {
    setup()
    addRice()
    addRice()
    expect((screen.getByLabelText('Cantidad de Arroz') as HTMLInputElement).value).toBe('2')
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Arroz' }))
    expect(screen.queryByLabelText('Cantidad de Arroz')).toBeNull()
  })
  it('rechaza precios inválidos sin enviar la orden', () => {
    const { onSubmit } = setup()
    fireEvent.change(screen.getByRole('combobox', { name: /Proveedor/ }), { target: { value: 'supplier-1' } })
    addRice()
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

  describe('proveedor y catálogo', () => {
    const chooseSupplier = () => fireEvent.change(screen.getByRole('combobox', { name: /Proveedor/ }), { target: { value: 'supplier-1' } })

    it('resume el proveedor elegido: documento, condición de pago, contacto y productos asociados', () => {
      setup()
      expect(screen.queryByRole('region', { name: /Proveedor seleccionado/ })).toBeNull()
      chooseSupplier()
      const card = screen.getByRole('region', { name: 'Proveedor seleccionado: Proveedor de prueba' })
      expect(card).toHaveTextContent('NIT 123-4')
      expect(card).toHaveTextContent('Pago a 30 días')
      expect(card).toHaveTextContent('Ana · 3001234567')
      expect(card).toHaveTextContent('1 producto asociado')
    })

    it('busca los productos del proveedor en el servidor, paginados, con la búsqueda escrita', () => {
      setup()
      chooseSupplier()
      expect(mockListSupplierProducts).toHaveBeenCalledWith({ thirdPartyId: 'supplier-1', search: null, limit: 20 }, false)
    })

    it('ofrece el último costo como sugerencia sin copiarlo al precio hasta que el usuario lo pide', () => {
      mockSupplierCatalog = [{ unitType: 'PRODUCT', unitId: 'product-1', unitName: 'Arroz', lastCost: '5800.50' }]
      setup()
      chooseSupplier()
      expect(screen.getByRole('option', { name: 'Arroz' })).toBeInTheDocument()
      addRice()
      expect((screen.getByLabelText('Precio de Arroz') as HTMLInputElement).value).toBe('')
      expect(screen.getByText(/Último costo:/)).toHaveTextContent('5800.50')
      fireEvent.click(screen.getByRole('button', { name: 'Usar el último costo como precio de Arroz' }))
      expect((screen.getByLabelText('Precio de Arroz') as HTMLInputElement).value).toBe('5800.50')
      // La ayuda queda junto al campo, ahora como confirmación: ya no ofrece aplicar el mismo valor.
      expect(screen.getByText('En uso')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Usar el último costo/ })).toBeNull()
      expect(screen.getByText('Precio de Arroz actualizado al último costo')).toBeInTheDocument()
    })

    it('marca «En uso» cuando el precio escrito equivale numéricamente al último costo', () => {
      mockSupplierCatalog = [{ unitType: 'PRODUCT', unitId: 'product-1', unitName: 'Arroz', lastCost: '5800.50' }]
      setup()
      chooseSupplier()
      addRice()
      fireEvent.change(screen.getByLabelText('Precio de Arroz'), { target: { value: '5800.5' } })
      expect(screen.getByText('En uso')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Usar el último costo/ })).toBeNull()
      // Un precio distinto vuelve a ofrecer el último costo.
      fireEvent.change(screen.getByLabelText('Precio de Arroz'), { target: { value: '5800.51' } })
      expect(screen.queryByText('En uso')).toBeNull()
      expect(screen.getByRole('button', { name: 'Usar el último costo como precio de Arroz' })).toBeInTheDocument()
    })

    it('con precio vacío y último costo 0 no marca «En uso»', () => {
      mockSupplierCatalog = [{ unitType: 'PRODUCT', unitId: 'product-1', unitName: 'Arroz', lastCost: '0' }]
      setup()
      chooseSupplier()
      addRice()
      expect(screen.queryByText('En uso')).toBeNull()
      expect(screen.getByRole('button', { name: 'Usar el último costo como precio de Arroz' })).toBeInTheDocument()
    })

    it('un último costo con más de dos decimales se muestra pero no se aplica (no se redondea por el usuario)', () => {
      mockSupplierCatalog = [{ unitType: 'PRODUCT', unitId: 'product-1', unitName: 'Arroz', lastCost: '33.3333' }]
      setup()
      chooseSupplier()
      addRice()
      expect(screen.getByText(/Último costo:/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Usar el último costo/ })).toBeNull()
    })

    it('señala la línea que no está asociada al proveedor, sin quitarla', () => {
      mockSupplierCatalog = []
      setup()
      chooseSupplier()
      addRice()
      expect(screen.getByLabelText('Cantidad de Arroz')).toBeInTheDocument()
      expect(screen.getByText(/No está asociado a este proveedor/)).toBeInTheDocument()
    })

    it('sin permiso de crear terceros no ofrece el alta de proveedor', () => {
      setup()
      expect(screen.queryByText(/Crear proveedor/)).toBeNull()
    })
  })
})
