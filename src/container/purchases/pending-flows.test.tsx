import {
 fireEvent, render, screen, waitFor 
} from '@testing-library/react'
import React from 'react'

import { unitsIn } from '@/components/UnitIdentity/__mocks__'

import { SupplierProductsDialog } from '../suppliers/SupplierProductsDialog'
import { ApplyAdvanceDialog } from './payables/ApplyAdvanceDialog'

const upsert = jest.fn()
const remove = jest.fn()
const apply = jest.fn()
const refresh = jest.fn(async () => undefined)
const loadExtras = jest.fn()
const searchCandidates = jest.fn(({ search, after }: { search: string, after: string | null }, skip: boolean) => {
  const items = skip || search === 'zzz' ? [] : search === 'Ar' && !after
    ? [{ id: 'product-1', name: 'Arroz', linked: true }, { id: 'product-2', name: 'Arepa', linked: false }]
    : search === 'Ar'
      ? [{ id: 'product-3', name: 'Arveja', linked: false }]
      : [{ id: 'product-4', name: 'Café', linked: false }]
  return { items, nextCursor: !skip && search === 'Ar' && !after ? 'page-2' : null, loading: false, errorMessage: null }
})
let extras = [{ pId: 'product-1', exPid: 'extra-1', extraName: 'Queso adicional' }]
let supplierProducts: Array<{ id: string, unitType: 'PRODUCT' | 'EXTRA', unitId: string, unitName: string, supplierSku: string | null, purchaseUnit: string | null, conversionFactor: number, preferred: boolean, lastCost: string | null }> = [
  { id: 'sp-1', unitType: 'PRODUCT', unitId: 'product-1', unitName: 'Arroz', supplierSku: 'AR-1', purchaseUnit: 'Caja', conversionFactor: 12, preferred: true, lastCost: '100' }
]
let permitted = true
let sessionUserId = 'user-1'
let deniedOperations: string[] = []
let productResults = [{ pId: 'product-1', pName: 'Arroz' }]
let createdProduct: Record<string, unknown> = { pId: 'product-created', pName: 'Producto nuevo' }
const PENDING_KEY = 'supplier-product-pending-links:store-1:user-1:supplier-1'
let supplierProductsTotal: number | null = null
const listSupplierProducts = jest.fn()
const supplier = { id: 'supplier-1', name: 'Proveedor', status: 'ACTIVE' }
const payment = { id: 'payment-1', number: 1, thirdPartyId: 'supplier-1', supplierName: 'Proveedor', unapplied: '10.00' }
jest.mock('@/components/UnitIdentity')
jest.mock('../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: (name: string) => permitted && !deniedOperations.includes(name), storeId: 'store-1' }) }))
jest.mock('../product', () => ({ Product: ({ onProductCreated, onExit, initialStock, lockInitialStock, exitDisabled, detailsContent }: { onProductCreated: (product: Record<string, unknown>) => void, onExit?: () => void, initialStock: number, lockInitialStock?: boolean, exitDisabled?: boolean, detailsContent?: React.ReactNode }) => <>{detailsContent}<button onClick={onExit}>Salir del creador</button><button data-exit-disabled={exitDisabled ?? false} data-initial-stock={initialStock} data-stock-locked={lockInitialStock ?? false} onClick={() => onProductCreated(createdProduct)}>Simular producto creado</button></> }))
jest.mock('npm-pkg-hook', () => ({
  newPurchaseRequestKey: () => 'advance-ui-001',
  useUser: () => [{ id: sessionUserId }],
  useSupplierProducts: (filter: { unitId?: string, offset?: number } = {}) => {
    listSupplierProducts(filter)
    const items = filter.unitId ? [{ ...supplierProducts[0], thirdPartyId: 'supplier-other', supplierName: 'Otro proveedor' }] : filter.offset ? [{ ...supplierProducts[0], id: 'sp-2', unitId: 'product-9', unitName: 'Lenteja' }] : supplierProducts
    return { items, total: supplierProductsTotal ?? items.length, loading: false, errorMessage: null, refetch: refresh }
  },
  useSupplierProductCodeLookup: () => ({ lookup: async () => ({ items: [], errorMessage: null }) }),
  useSupplierProductCandidates: (...args: Parameters<typeof searchCandidates>) => searchCandidates(...args),
  useCategoriesProduct: () => [[], {}],
  usePurchaseOrderMutations: () => ({ upsertSupplierProduct: upsert, removeSupplierProduct: remove, saving: false }),
  useProductsFood: () => [productResults, {}],
  useExtProductFoodsAll: () => [loadExtras, { data: extras, loading: false }],
  useSupplierInvoices: () => ({ items: [{ id: 'invoice-1', number: 1, thirdPartyId: 'supplier-1', balance: '6.00' }], loading: false, errorMessage: null }),
  useSupplierPaymentMutations: () => ({ applySupplierAdvance: apply, saving: false })
}))
jest.mock('pkg-components', () => ({
  AmountInput: ({ value, onValueChange, disabled, 'aria-label': label }: { value: string, onValueChange: (value: string) => void, disabled?: boolean, 'aria-label'?: string }) => <input aria-label={label} disabled={disabled} value={value} onChange={event => onValueChange(event.target.value)} />,
  getCurrencySymbol: () => '$',
  AwesomeModal: ({ children, confirm, onConfirm }: { children: React.ReactNode, confirm?: string, onConfirm?: () => void }) => <div>{children}{confirm && <button onClick={onConfirm}>{confirm}</button>}</div>,
  SearchBar: ({ ariaLabel, value, handleChange }: { ariaLabel: string, value: string, handleChange: (value: string) => void }) => <input aria-label={ariaLabel} value={value} onChange={event => handleChange(event.target.value)} />,
  Section: ({ children }: { children: React.ReactNode }) => <div role='row'>{children}</div>,
  Button: ({ children, primary, title, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) => { void primary; return <button {...props} aria-label={title}>{children}</button> },
  CategoriesProducts: () => null,
  Icon: () => null,
  ProductThumbnail: () => null,
  Skeleton: () => null,
  SelectableProductCard: ({ name, onToggle, selected, disabled, status }: { name: string, onToggle?: () => void, selected: boolean, disabled?: boolean, status?: { label: string } }) => <button aria-checked={selected} aria-disabled={disabled || undefined} onClick={disabled ? undefined : onToggle} role='checkbox'>{name}{status && <span>{status.label}</span>}</button>,
  Checkbox: ({ checked, label, onChange }: { checked: boolean, label: string, onChange: (event: React.ChangeEvent<HTMLInputElement>) => void }) => <label><input type='checkbox' checked={checked} onChange={onChange} />{label}</label>,
  InputHooks: ({ name, title, value, onChange, disabled, 'aria-label': label }: { name: string, title: string, value: string, onChange: (event: React.ChangeEvent<HTMLInputElement>) => void, disabled?: boolean, 'aria-label'?: string }) => <label>{title}<input aria-label={label} disabled={disabled} name={name} value={value} onChange={onChange} /></label>,
  InputQuery: ({ dataForm, handleChange, placeholder }: { dataForm: { search: string }, handleChange: (event: React.ChangeEvent<HTMLInputElement>) => void, placeholder: string }) => <input aria-label={placeholder} value={dataForm.search} onChange={handleChange} />,
  NewSelect: ({ options = [], value, onValueChange, title, getOptionValue, getOptionLabel, required }: { options: unknown[], value: string, onValueChange: (value: string) => void, title: string, getOptionValue: (option: never) => string, getOptionLabel: (option: never) => string, required?: boolean }) => <label>{title}<select aria-label={title} required={required} value={value} onChange={event => onValueChange(event.target.value)}><option value=''>Selecciona…</option>{options.map(option => <option key={getOptionValue(option as never)} value={getOptionValue(option as never)}>{getOptionLabel(option as never)}</option>)}</select></label>,
  NumberFormat: ({ value }: { value: string | bigint | null }) => <span>{String(value)}</span>,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Table: ({ data, renderBody, titles }: { data: unknown[], renderBody: (data: unknown[], titles: unknown[], first: number) => React.ReactNode[], titles: unknown[] }) => <div>{renderBody(data, titles, 0)}</div>,
  TableCell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>
}))

beforeEach(() => {
  jest.clearAllMocks()
  sessionStorage.clear()
  supplierProductsTotal = null
  permitted = true
  sessionUserId = 'user-1'
  deniedOperations = []
  productResults = [{ pId: 'product-1', pName: 'Arroz' }]
  createdProduct = { pId: 'product-created', pName: 'Producto nuevo' }
  extras = [{ pId: 'product-1', exPid: 'extra-1', extraName: 'Queso adicional' }]
  supplierProducts = [{ id: 'sp-1', unitType: 'PRODUCT', unitId: 'product-1', unitName: 'Arroz', supplierSku: 'AR-1', purchaseUnit: 'Caja', conversionFactor: 12, preferred: true, lastCost: '100' }]
  upsert.mockResolvedValue({ success: true })
  remove.mockResolvedValue({ success: true })
  apply.mockResolvedValue({ success: true })
})

describe('Catálogo por proveedor', () => {
  it('actualiza presentación y factor usando la API existente', async () => {
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /^Editar / }))
    fireEvent.change(screen.getByLabelText('Unidades por presentación'), { target: { value: '24' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(upsert).toHaveBeenCalledWith({ thirdPartyId: 'supplier-1', unitType: 'PRODUCT', unitId: 'product-1', supplierSku: 'AR-1', purchaseUnit: 'Caja', conversionFactor: 24, preferred: true }))
    expect(refresh).toHaveBeenCalled()
  })
  it('cada fila pide la portada de su unidad, también si es un complemento', () => {
    supplierProducts = [supplierProducts[0], { ...supplierProducts[0], id: 'sp-9', unitType: 'EXTRA', unitId: 'extra-1', unitName: 'Queso' }]
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    expect(unitsIn()).toEqual({ loaded: ['PRODUCT:product-1', 'EXTRA:extra-1'], shown: ['PRODUCT:product-1', 'EXTRA:extra-1'] })
  })
  it('pagina y filtra el catálogo en servidor conservando la selección para comprar', async () => {
    supplierProductsTotal = 26
    const start = jest.fn()
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} onStartPurchase={start} />)
    expect(listSupplierProducts).toHaveBeenLastCalledWith({ thirdPartyId: 'supplier-1', search: null, limit: 25, offset: 0 })
    expect(screen.getByText('Página 1 de 2 · 26 productos')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Arroz'))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(listSupplierProducts).toHaveBeenLastCalledWith({ thirdPartyId: 'supplier-1', search: null, limit: 25, offset: 25 })
    fireEvent.click(screen.getByLabelText('Lenteja'))
    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }))
    expect(screen.getByLabelText('Arroz')).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    fireEvent.change(screen.getByLabelText('Buscar productos, referencias o presentaciones'), { target: { value: ' caja ' } })
    await waitFor(() => expect(listSupplierProducts).toHaveBeenLastCalledWith({ thirdPartyId: 'supplier-1', search: 'caja', limit: 25, offset: 0 }))
    fireEvent.click(screen.getByRole('button', { name: 'Crear orden de compra' }))
    expect(start).toHaveBeenCalledWith(['product-1', 'product-9'])
  })
  it('requiere confirmación para desvincular sin eliminar compras', async () => {
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Arroz del proveedor' }))
    expect(remove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Sí, quitar' }))
    await waitFor(() => expect(remove).toHaveBeenCalledWith('sp-1'))
  })
  it('oculta acciones de escritura sin permiso', () => {
    permitted = false
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    expect(screen.queryByRole('button', { name: 'Crear producto nuevo' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Agregar productos existentes' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Quitar Arroz del proveedor' })).toBeNull()
  })
  it('crea desde el stepper existente permitiendo registrar stock inicial y vincula al proveedor', async () => {
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Crear producto nuevo' }))
    const createProduct = screen.getByRole('button', { name: 'Simular producto creado' })
    expect(createProduct).toHaveAttribute('data-initial-stock', '0')
    expect(createProduct).toHaveAttribute('data-stock-locked', 'false')
    fireEvent.click(createProduct)
    await waitFor(() => expect(upsert).toHaveBeenCalledWith({
      thirdPartyId: 'supplier-1', unitType: 'PRODUCT', unitId: 'product-created', supplierSku: '', purchaseUnit: '', conversionFactor: 1, preferred: false, createOnly: true
    }))
  })
  it('conserva la selección entre páginas y búsquedas, evita duplicados y reintenta solo los fallidos', async () => {
    upsert.mockResolvedValueOnce({ success: true })
      .mockResolvedValueOnce({ success: false, code: 'SUPPLIER_PRODUCT_ALREADY_LINKED' })
      .mockResolvedValueOnce({ success: false, message: 'Servicio no disponible.' })
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} onStartPurchase={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Agregar productos existentes' }))
    expect(screen.queryByLabelText('Buscar productos, referencias o presentaciones')).toBeNull()
    // Al abrir explora el catálogo sin escribir.
    expect(searchCandidates).toHaveBeenCalledWith(expect.objectContaining({ search: '', mode: 'ANY', categoryId: null }), false)
    const search = screen.getByLabelText('Buscar por nombre, SKU o código de barras')
    fireEvent.change(search, { target: { value: 'Ar' } })
    fireEvent.click(await screen.findByRole('checkbox', { name: /Arepa/ }))
    expect(screen.getByText('Ya agregado')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Arroz/ })).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Arveja/ }))
    fireEvent.change(search, { target: { value: 'Ca' } })
    fireEvent.click(await screen.findByRole('checkbox', { name: /Café/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Revisar 3 productos' }))
    expect(await screen.findByText('Otros proveedores: Otro proveedor')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Referencia del proveedor'), { target: { value: ' AP-24 ' } })
    fireEvent.change(screen.getByLabelText('Presentación de compra'), { target: { value: 'Caja' } })
    fireEvent.change(screen.getByLabelText('Unidades por presentación'), { target: { value: '24' } })
    fireEvent.click(screen.getByRole('button', { name: 'Configurar Café' }))
    fireEvent.change(screen.getByLabelText('Referencia del proveedor'), { target: { value: 'CAF' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 3 productos a Proveedor' }))
    expect(await screen.findByText('Servicio no disponible.')).toBeInTheDocument()
    expect(screen.getByLabelText('Referencia del proveedor')).toHaveValue('CAF')
    expect(upsert).toHaveBeenNthCalledWith(1, {
      thirdPartyId: 'supplier-1', unitType: 'PRODUCT', unitId: 'product-2', supplierSku: 'AP-24', purchaseUnit: 'Caja', conversionFactor: 24, preferred: false, createOnly: true
    }, { refetch: false })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 1 producto a Proveedor' }))
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(4))
    expect(upsert.mock.calls[3]).toEqual(upsert.mock.calls[2])
    expect(await screen.findByText(/2 productos agregados.*1 ya estaba agregado/)).toBeInTheDocument()
    expect(refresh).toHaveBeenCalledTimes(2)
    // El vínculo existente también queda listo para comprar.
    expect(screen.getByText('3 productos seleccionados')).toBeInTheDocument()
  })
  it('crear un producto desde la selección regresa a ella sin perder lo elegido', async () => {
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Agregar productos existentes' }))
    const search = screen.getByLabelText('Buscar por nombre, SKU o código de barras')
    fireEvent.change(search, { target: { value: 'Ar' } })
    fireEvent.click(await screen.findByRole('checkbox', { name: /Arepa/ }))
    fireEvent.change(search, { target: { value: 'zzz' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Crear producto' }))
    fireEvent.click(screen.getByRole('button', { name: 'Simular producto creado' }))
    await waitFor(() => expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ unitId: 'product-created', createOnly: true })))
    fireEvent.click(screen.getByRole('button', { name: 'Salir del creador' }))
    expect(await screen.findByRole('region', { name: 'Agregar productos a Proveedor' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revisar 1 producto' })).toBeEnabled()
    expect(screen.getByText('Arepa')).toBeInTheDocument()
    // Cancelar descarta la selección: al volver a abrir empieza vacía.
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Agregar productos existentes' }))
    expect(screen.getByRole('button', { name: 'Revisar selección' })).toBeDisabled()
  })
  it('si el producto creado desde la selección queda sin vincular, al salir muestra el aviso en vez de volver', async () => {
    upsert.mockResolvedValueOnce({ success: false, message: 'Servicio no disponible.' })
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Agregar productos existentes' }))
    fireEvent.change(screen.getByLabelText('Buscar por nombre, SKU o código de barras'), { target: { value: 'zzz' } })
    fireEvent.click(await screen.findByRole('button', { name: 'Crear producto' }))
    fireEvent.click(screen.getByRole('button', { name: 'Simular producto creado' }))
    expect(await screen.findByText('Servicio no disponible.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Salir del creador' }))
    expect(screen.queryByRole('region', { name: 'Agregar productos a Proveedor' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Reintentar asociación' })).toBeInTheDocument()
  })
  it('permite salir si el vínculo del producto creado falla y lo recupera al reabrir sin recrearlo', async () => {
    upsert.mockResolvedValueOnce({ success: false, message: 'El tercero no es un proveedor activo' })
    const props = { supplier: supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier'], onClose: jest.fn() }
    const first = render(<SupplierProductsDialog {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Crear producto nuevo' }))
    fireEvent.change(screen.getByLabelText('Referencia del proveedor'), { target: { value: 'REF-9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Simular producto creado' }))
    expect(await screen.findByText('El tercero no es un proveedor activo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Simular producto creado' })).toHaveAttribute('data-exit-disabled', 'false')
    expect(sessionStorage.getItem(PENDING_KEY)).toContain('product-created')
    first.unmount()

    render(<SupplierProductsDialog {...props} />)
    expect(screen.getByText('Hay un producto creado sin vincular a este proveedor.')).toBeInTheDocument()
    expect(screen.getByText('Producto nuevo')).toBeInTheDocument()
    expect(screen.getByText('Se enviará: referencia REF-9 · Unidad × 1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar asociación' }))
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(2))
    expect(upsert.mock.calls[1]).toEqual(upsert.mock.calls[0])
    expect(upsert.mock.calls[1][0]).toMatchObject({ unitId: 'product-created', supplierSku: 'REF-9' })
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Reintentar asociación' })).toBeNull())
    expect(sessionStorage.getItem(PENDING_KEY)).toBeNull()
  })
  it('deja sin vincular un producto creado cuando el usuario lo decide', async () => {
    upsert.mockRejectedValueOnce(new Error('network'))
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Crear producto nuevo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Simular producto creado' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Dejar sin vincular' }))
    expect(screen.queryByRole('button', { name: 'Reintentar asociación' })).toBeNull()
    expect(sessionStorage.getItem(PENDING_KEY)).toBeNull()
    expect(upsert).toHaveBeenCalledTimes(1)
  })
  it('reintenta con los datos comerciales que el usuario corrige mientras el creador sigue abierto', async () => {
    upsert.mockResolvedValueOnce({ success: false, message: 'La referencia ya está en uso' })
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Crear producto nuevo' }))
    fireEvent.change(screen.getByLabelText('Referencia del proveedor'), { target: { value: 'REF-9' } })
    fireEvent.click(screen.getByRole('button', { name: 'Simular producto creado' }))
    expect(await screen.findByText('La referencia ya está en uso')).toBeInTheDocument()
    expect(screen.getByText('Se enviará con los datos comerciales del formulario.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Referencia del proveedor'), { target: { value: 'REF-10' } })
    fireEvent.change(screen.getByLabelText('Unidades por presentación'), { target: { value: '6' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar asociación' }))
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(2))
    expect(upsert.mock.calls[1][0]).toMatchObject({ unitId: 'product-created', supplierSku: 'REF-10', conversionFactor: 6, createOnly: true })
  })
  it('no sustituye un factor guardado inválido por un valor que el usuario no ve', () => {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify([{ productId: 'product-old', name: 'Azúcar', sku: '', purchaseUnit: '', factor: 0, preferred: false }]))
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar asociación' }))
    expect(screen.getByText(/“Azúcar” tiene un factor de compra inválido/)).toBeInTheDocument()
    expect(upsert).not.toHaveBeenCalled()
  })
  it('un pendiente antiguo no sobrescribe un vínculo vigente: lo da por resuelto y lo deja seleccionado', async () => {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify([{ productId: 'product-old', name: 'Azúcar', sku: 'VIEJA', purchaseUnit: 'Bulto', factor: 50, preferred: true }]))
    upsert.mockResolvedValueOnce({ success: false, code: 'SUPPLIER_PRODUCT_ALREADY_LINKED', message: 'Ya está vinculado' })
    const start = jest.fn()
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} onStartPurchase={start} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar asociación' }))
    expect(await screen.findByText(/“Azúcar” ya estaba vinculado a este proveedor\. Los datos comerciales de este intento no se aplicaron: se conservan las condiciones del catálogo/)).toBeInTheDocument()
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ unitId: 'product-old', createOnly: true }))
    expect(screen.queryByRole('button', { name: 'Reintentar asociación' })).toBeNull()
    expect(sessionStorage.getItem(PENDING_KEY)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Crear orden de compra' }))
    expect(start).toHaveBeenCalledWith(['product-old'])
  })
  it('no muestra pendientes de otro usuario y exige permiso para reintentar', () => {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify([{ productId: 'product-old', name: 'Azúcar', sku: '', purchaseUnit: '', factor: 1, preferred: false }]))
    sessionUserId = 'user-2'
    const other = render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    expect(screen.queryByText('Hay un producto creado sin vincular a este proveedor.')).toBeNull()
    other.unmount()

    sessionUserId = 'user-1'
    permitted = false
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    expect(screen.getByText('Hay un producto creado sin vincular a este proveedor.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar asociación' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Dejar sin vincular' }))
    expect(sessionStorage.getItem(PENDING_KEY)).toBeNull()
  })
  it('editar una relación no la agrega a la selección y la selección se puede ver y quitar', async () => {
    supplierProductsTotal = 26
    const start = jest.fn()
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} onStartPurchase={start} />)
    fireEvent.click(screen.getByRole('button', { name: /^Editar / }))
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull())
    expect(screen.queryByText(/seleccionado/)).toBeNull()

    fireEvent.click(screen.getByLabelText('Arroz'))
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    fireEvent.click(screen.getByLabelText('Lenteja'))
    fireEvent.click(screen.getByRole('button', { name: 'Quitar Arroz de la selección' }))
    expect(screen.getByText('1 producto seleccionado')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Crear orden de compra' }))
    expect(start).toHaveBeenCalledWith(['product-9'])
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar selección' }))
    expect(screen.queryByText(/seleccionado/)).toBeNull()
  })
  it('si el vínculo ya existía avisa que la corrección no se aplicó y bloquea los datos comerciales', async () => {
    upsert.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ success: false, code: 'SUPPLIER_PRODUCT_ALREADY_LINKED' })
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Crear producto nuevo' }))
    fireEvent.change(screen.getByLabelText('Referencia del proveedor'), { target: { value: 'AB1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Simular producto creado' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar asociación' }))
    expect(await screen.findByText(/Los datos comerciales de este intento no se aplicaron.*usa «Editar» en el catálogo/)).toBeInTheDocument()
    expect(screen.getByLabelText('Referencia del proveedor')).toBeDisabled()
    expect(screen.getByLabelText('Unidades por presentación')).toBeDisabled()
  })
  it('un reintento con factor inválido no degrada el pendiente válido guardado', async () => {
    upsert.mockResolvedValueOnce({ success: false, message: 'Servicio no disponible.' })
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Crear producto nuevo' }))
    fireEvent.change(screen.getByLabelText('Unidades por presentación'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Simular producto creado' }))
    expect(await screen.findByText('Servicio no disponible.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Unidades por presentación'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar asociación' }))
    expect(await screen.findByText(/Ingresa un factor de conversión entero/)).toBeInTheDocument()
    expect(upsert).toHaveBeenCalledTimes(1)
    expect(JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? '[]')).toEqual([expect.objectContaining({ productId: 'product-created', factor: 12 })])
  })
  it('un pendiente inválido no impide reintentar los demás e informa cuál quedó', async () => {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify([
      { productId: 'product-a', name: 'Azúcar', sku: '', purchaseUnit: '', factor: 0, preferred: false },
      { productId: 'product-b', name: 'Sal', sku: 'S-1', purchaseUnit: '', factor: 6, preferred: false }
    ]))
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar asociación' }))
    await waitFor(() => expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ unitId: 'product-b', conversionFactor: 6 })))
    expect(upsert).toHaveBeenCalledTimes(1)
    expect(await screen.findByText(/“Azúcar” tiene un factor de compra inválido/)).toBeInTheDocument()
    await waitFor(() => expect(JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? '[]')).toEqual([expect.objectContaining({ productId: 'product-a' })]))
  })
  it('el formulario de complemento es una vista propia: sin tipo de artículo ni catálogo detrás', () => {
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Agregar complemento' }))
    expect(screen.queryByLabelText('Tipo de artículo')).toBeNull()
    expect(screen.queryByLabelText('Buscar productos, referencias o presentaciones')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Editar / })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Volver a la lista' }))
    expect(screen.getByRole('button', { name: /^Editar / })).toBeInTheDocument()
  })
  it('describe la presentación en palabras y distingue lo que no tiene referencia ni compras', () => {
    supplierProducts = [
      { id: 'sp-1', unitType: 'PRODUCT', unitId: 'product-1', unitName: 'Arroz', supplierSku: 'AR-1', purchaseUnit: 'Caja', conversionFactor: 12, preferred: true, lastCost: '100' },
      { id: 'sp-2', unitType: 'PRODUCT', unitId: 'product-2', unitName: 'Arepa', supplierSku: null, purchaseUnit: null, conversionFactor: 1, preferred: false, lastCost: null }
    ]
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    expect(screen.getByText('Caja de 12 unidades')).toBeInTheDocument()
    expect(screen.getByText('Por unidad')).toBeInTheDocument()
    expect(screen.getByText('Sin referencia')).toBeInTheDocument()
    expect(screen.getByText('Sin compras registradas')).toBeInTheDocument()
  })
  it('no ofrece crear un producto sin permiso para crearlo aunque pueda vincular', () => {
    deniedOperations = ['updateProductFoods']
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    expect(screen.queryByRole('button', { name: 'Crear producto nuevo' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Agregar productos existentes' })).toBeInTheDocument()
  })
  it('no selecciona para comprar un producto creado con existencias y lo avisa', async () => {
    createdProduct = { pId: 'product-created', pName: 'Producto nuevo', stock: 5 }
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} onStartPurchase={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Crear producto nuevo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Simular producto creado' }))
    expect(await screen.findByText(/“Producto nuevo” ya tiene 5 unidades registradas y no se agregó a la selección/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Salir del creador' }))
    expect(screen.queryByText(/producto seleccionado/)).toBeNull()
  })
  it('selecciona para comprar un producto creado sin existencias', async () => {
    createdProduct = { pId: 'product-created', pName: 'Producto nuevo', stock: 0 }
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} onStartPurchase={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Crear producto nuevo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Simular producto creado' }))
    await waitFor(() => expect(upsert).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Salir del creador' }))
    expect(screen.getByText('1 producto seleccionado')).toBeInTheDocument()
  })
  it('no ofrece buscar complementos sin los permisos de catálogo', () => {
    deniedOperations = ['ExtProductFoodsAll']
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    expect(screen.queryByRole('button', { name: 'Agregar complemento' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Agregar productos existentes' })).toBeInTheDocument()
  })
  it('descarta los complementos del producto anterior cuando se cambia de producto', () => {
    productResults.push({ pId: 'product-2', pName: 'Arepa' })
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Agregar complemento' }))
    fireEvent.change(screen.getByLabelText('Producto del complemento'), { target: { value: 'product-1' } })
    fireEvent.change(screen.getByLabelText('Complemento'), { target: { value: 'extra-1' } })
    expect(screen.getByRole('button', { name: 'Agregar complemento' })).toBeEnabled()
    fireEvent.change(screen.getByLabelText('Producto del complemento'), { target: { value: 'product-2' } })
    expect(screen.queryByText('Queso adicional')).toBeNull()
    expect(screen.getByRole('button', { name: 'Agregar complemento' })).toBeDisabled()
  })
  it('selecciona el padre del complemento por separado y persiste el complemento', async () => {
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Agregar complemento' }))
    fireEvent.change(screen.getByLabelText('Producto del complemento'), { target: { value: 'product-1' } })
    expect(loadExtras).toHaveBeenCalledWith('product-1')
    fireEvent.change(screen.getByLabelText('Complemento'), { target: { value: 'extra-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar complemento' }))
    await waitFor(() => expect(upsert).toHaveBeenCalledWith({
      thirdPartyId: 'supplier-1', unitType: 'EXTRA', unitId: 'extra-1', supplierSku: '', purchaseUnit: '', conversionFactor: 1, preferred: false, createOnly: true
    }))
  })
  it('conserva las condiciones si el complemento ya está vinculado', async () => {
    upsert.mockResolvedValueOnce({ success: false, code: 'SUPPLIER_PRODUCT_ALREADY_LINKED' })
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Agregar complemento' }))
    fireEvent.change(screen.getByLabelText('Producto del complemento'), { target: { value: 'product-1' } })
    fireEvent.change(screen.getByLabelText('Complemento'), { target: { value: 'extra-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Agregar complemento' }))
    expect(await screen.findByText(/Este complemento ya está asociado/)).toBeInTheDocument()
    expect(upsert).toHaveBeenCalledTimes(1)
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ createOnly: true }))
  })
  it('permite actualizar un complemento ya asociado sin tener que volver a escoger su padre', async () => {
    supplierProducts = [{ id: 'sp-extra', unitType: 'EXTRA', unitId: 'extra-old', unitName: 'Queso adicional', supplierSku: null, purchaseUnit: null, conversionFactor: 1, preferred: false, lastCost: null }]
    render(<SupplierProductsDialog supplier={supplier as Parameters<typeof SupplierProductsDialog>[0]['supplier']} onClose={jest.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /^Editar / }))
    fireEvent.change(screen.getByLabelText('Referencia del proveedor'), { target: { value: 'Q-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(upsert).toHaveBeenCalledWith({
      thirdPartyId: 'supplier-1', unitType: 'EXTRA', unitId: 'extra-old', supplierSku: 'Q-1', purchaseUnit: '', conversionFactor: 1, preferred: false
    }))
  })
})
describe('Aplicación de anticipo', () => {
  it('envía la aplicación con clave de reintento y cierra solo tras éxito', async () => {
    const close = jest.fn()
    render(<ApplyAdvanceDialog payment={payment as Parameters<typeof ApplyAdvanceDialog>[0]['payment']} onClose={close} />)
    fireEvent.change(screen.getByLabelText('Aplicar a factura 1'), { target: { value: '5.25' } })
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
