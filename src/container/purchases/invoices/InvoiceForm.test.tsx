import {
  act, fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import type { ComponentProps, ReactNode } from 'react'
import React, { useContext } from 'react'

import { unitsIn } from '@/components/UnitIdentity/__mocks__'

import { Context } from '../../../context/Context'
import { SupplierInvoicesView } from './index'
import { InvoiceForm } from './InvoiceForm'

const pending = [
  { receiptLineId: 'line-1', receiptId: 'receipt-1', receiptNumber: 1, unitType: 'PRODUCT', unitId: 'product-1', unitName: 'Arroz', pending: 2, unitCost: '1250' },
  { receiptLineId: 'line-2', receiptId: 'receipt-2', receiptNumber: 2, unitType: 'PRODUCT', unitId: 'product-2', unitName: 'Café', pending: 3, unitCost: '4000' }
]

// Referencia estable, como la del hook real: un arreglo nuevo por render reiniciaría las filas en bucle.
const mockNoPending: never[] = []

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
let previewIssue: string | null = null
/** Lo que el servidor lee del XML elegido. */
let mockXml: Record<string, unknown> | null = null
const mockReadXml = jest.fn<Promise<Record<string, unknown> | null>, [string]>(() => Promise.resolve(mockXml))
/** Unidades (unitId → existencias) sin costo registrado. */
let unvaluedStock: Record<string, number> = {}
const openValuation = jest.fn()
const refetchValuations = jest.fn(() => Promise.resolve())
const PREFILL_KEY = 'supplier-catalog-purchase-prefill:store-1:user-1'

beforeEach(() => {
  jest.clearAllMocks()
  sessionStorage.clear()
  prefillLookup = { loading: false, errorMessage: null }
  query = ''
  deniedOperations = []
  previewIssue = null
  unvaluedStock = {}
})

// Identidades nuevas en cada render: es lo que no debe reiniciar el formulario.
jest.mock('@/components/UnitIdentity')
jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: replaceRoute }), useSearchParams: () => new URLSearchParams(query) }))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: (name: string) => !deniedOperations.includes(name), ready: true, storeId: 'store-1' }) }))
jest.mock('../PurchaseTrend', () => ({ PurchaseTrend: () => null }))
jest.mock('../components/QuickSupplierDialog', () => ({
  QuickSupplierDialog: ({ supplier }: { supplier?: { name: string } | null }) => <div aria-label={supplier ? `Editar ${supplier.name}` : 'Nuevo proveedor'} role='dialog' />
}))
jest.mock('./CreditNoteForm', () => ({ CreditNoteForm: () => null }))
jest.mock('../orders/PurchaseOrderForm', () => ({ TAX_OPTIONS: [{ value: '', label: 'Sin impuesto' }, { value: 'IVA_19', label: 'IVA 19%' }] }))

const party = (id: string, name: string, status: string, paymentTermDays: number) => ({
  id, name, status, isSupplier: true, paymentTermDays, docType: 'NIT', docNumber: '900', dv: null, tradeName: null, currentProfile: null
})
const suppliers: Record<string, ReturnType<typeof party>> = {
  'supplier-1': party('supplier-1', 'Proveedor de prueba', 'ACTIVE', 30),
  'supplier-far': party('supplier-far', 'Proveedor lejano', 'ACTIVE', 0),
  'supplier-archived': party('supplier-archived', 'Proveedor archivado', 'ARCHIVED', 0)
}

const mockRefetchQueries = jest.fn(async () => [])
jest.mock('@apollo/client', () => ({ ...jest.requireActual('@apollo/client'), useApolloClient: () => ({ refetchQueries: mockRefetchQueries }) }))

jest.mock('npm-pkg-hook', () => ({
  useReceivedFiscalDocument: () => ({ document: null, error: null, loading: false, read: (xml: string) => mockReadXml(xml), clear: jest.fn() }),
  newPurchaseRequestKey: () => `direct-purchase-${++keyCount}`,
  DEDUCT_REASON_LABEL: { DEDUCTIBLE: 'IVA descontable' },
  useUser: () => [{ id: 'user-1' }],
  useSupplierInvoices: () => ({ items: [], total: 0, loading: false, refreshing: false, errorMessage: null, refetch: jest.fn() }),
  useSupplierInvoiceSummary: () => ({ summary: null, loading: false, errorMessage: null, refetch: jest.fn() }),
  usePurchaseTrend: () => ({ items: [], total: '0.00', purchases: '0.00', credits: '0.00', loading: false, errorMessage: null, refetch: jest.fn() }),
  SUPPLIER_DOC_KIND_LABEL: { ELECTRONIC_INVOICE: 'Factura electrónica', POS_TICKET: 'Tiquete POS' },
  useThirdParties: () => ({ items: [suppliers['supplier-1']], loading: false, errorMessage: null }),
  useSupplierProductCounts: () => ({ counts: new Map(), loading: false }),
  useGoodsReceiptsSummary: () => ({ summary: null, loading: false, errorMessage: null, refetch: jest.fn() }),
  useInventoryValuations: (units: Array<{ unitType: string, unitId: string }>) => ({
    items: units.map(unit => ({ ...unit, qtyOnHand: unvaluedStock[unit.unitId] ?? 0, value: unvaluedStock[unit.unitId] ? null : '0.00', averageCost: null, costSource: 'VALUED', opened: !unvaluedStock[unit.unitId] })),
    loading: false,
    refetch: refetchValuations
  }),
  useGoodsReceiptMutations: () => ({ openInventoryValuation: openValuation, saving: false }),
  useThirdParty: (id?: string | null) => ({ thirdParty: id ? suppliers[id] ?? null : null, profiles: [], loading: false, refetch: jest.fn() }),
  useProductsFood: () => [[], { loading: false }],
  useSupplierProducts: (filter: { unitIds?: string[] }, skip?: boolean) => {
    listSupplierProducts(filter, skip)
    if (!filter.unitIds) {return { items: catalogItems, loading: false }}
    const failed = prefillLookup.loading || Boolean(prefillLookup.errorMessage)
    return { items: failed ? [] : catalogItems.filter(item => filter.unitIds?.includes(item.unitId)), ...prefillLookup, refetch: refetchPrefill }
  },
  // «Proveedor lejano» no tiene mercancía pendiente por facturar.
  usePendingReceiptLines: (id?: string | null) => ({ items: id && id !== 'supplier-far' ? pending : mockNoPending, loading: false }),
  useSupplierInvoiceTaxPreview: (input: { lines: Array<{ key: string, qty: number, unitPrice: string, taxAmount?: string | null }> } | null) => {
    if (!input) {return { preview: null, loading: false, errorMessage: null, refetch: jest.fn() }}
    const lines = input.lines.map(line => ({
      key: line.key, base: (Number(line.unitPrice) * line.qty).toFixed(2), computed: '0.00', declared: line.taxAmount ?? null, tax: '0.00', difference: previewIssue === 'PURCHASE_TAX_MISMATCH' ? '2.00' : '0.00',
      withinTolerance: !previewIssue, deductible: '0.00', nonRecoverable: '0.00', deductReason: 'NO_TAX', destinationRequired: false, issue: previewIssue
    }))
    const subtotal = lines.reduce((sum, line) => sum + Number(line.base), 0).toFixed(2)
    return {
      preview: {
        tolerance: '1.00', subtotal, tax: '0.00', deductible: '0.00', nonRecoverable: '0.00', pendingTax: '0.00', excludedTax: '0.00', total: subtotal,
        provisional: Boolean(previewIssue), supplierVatResponsible: previewIssue === 'PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE' ? false : null, lines
      },
      loading: false, errorMessage: null, refetch: jest.fn()
    }
  },
  useSupplierInvoiceMutations: () => ({ registerSupplierInvoice: registerInvoice, registerDirectPurchase: registerDirect, voidSupplierInvoice: jest.fn(), saving: false })
}))

type Option = Record<string, unknown>
interface SelectProps { ariaLabel?: string, title?: string, name?: string, options?: Option[], value?: string, disabled?: boolean, getOptionValue: (option: Option) => string, getOptionLabel: (option: Option) => string, onValueChange?: (value: string | null, option: Option | null) => void }
type InputProps = Record<string, unknown> & { title?: string, value?: string, onChange: (event: React.ChangeEvent<HTMLInputElement>) => void, disabled?: boolean, errorMessage?: string }

jest.mock('pkg-components', () => ({
  CheckboxCube: jest.requireActual('pkg-components/stories/atoms/Checkbox').CheckboxCube,
  AmountInput: ({ value, onValueChange, disabled, name, ...props }: Record<string, unknown> & { value?: string, name?: string, disabled?: boolean, onValueChange?: (value: string | undefined) => void }) => (
    <input aria-label={props['aria-label'] as string} disabled={disabled} name={name} onChange={event => onValueChange?.(event.target.value || undefined)} value={value ?? ''} />
  ),
  getCurrencySymbol: () => '$',
  AwesomeModal: ({ children, show, title }: { children: ReactNode, show: boolean, title?: string }) => (
    // Como el real: al cerrarse queda oculto, no se desmonta.
    <div aria-label={title} hidden={!show} role='dialog'>{children}</div>
  ),
  Button: ({ children, onClick, disabled, type, 'aria-disabled': ariaDisabled }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button aria-disabled={ariaDisabled} disabled={disabled} onClick={onClick} type={type === 'submit' ? 'submit' : 'button'}>{children}</button>,
  CollapsibleSection: ({ children, title }: { children: ReactNode, title: string }) => <section aria-label={title}>{children}</section>,
  ContextualGuide: ({ children }: { children?: ReactNode }) => <>{children}</>,
  Checkbox: ({ checked, onChange, label, disabled }: { checked: boolean, onChange: (event: React.ChangeEvent<HTMLInputElement>) => void, label: ReactNode, disabled?: boolean }) => <label><input checked={checked} disabled={disabled} onChange={onChange} type='checkbox' />{label}</label>,
  FinancialMetricCard: ({ label, value }: { label: string, value: string }) => <article aria-label={label}>{value}</article>,
  FinancialMetricGroup: ({ children, title }: { children: ReactNode, title: string }) => <section aria-label={title}>{children}</section>,
  FinancialMetricStack: ({ children }: { children: ReactNode }) => <>{children}</>,
  formatExactMoney: (value: unknown) => `$ ${String(value)}`,
  formatNumber: (value: number) => String(value),
  getNumberLocale: () => 'es-CO',
  HighlightMatch: ({ text }: { text: string }) => <>{text}</>,
  Icon: () => null,
  InputDate: ({ label, value, onChange, disabled }: { label: string, value: Date | null, onChange: (date: Date) => void, disabled?: boolean }) => (
    <input aria-label={label} disabled={disabled} onChange={event => onChange(new Date(`${event.target.value}T12:00:00`))} type='date' value={value ? value.toLocaleDateString('sv-SE') : ''} />
  ),
  InputHooks: ({ title, value, onChange, disabled, errorMessage, name, ...props }: InputProps) => (
    <span>
      <input aria-label={(props['aria-label'] as string | undefined) ?? title} disabled={disabled} name={name as string} onChange={onChange} value={value ?? ''} />
      {errorMessage && <span>{errorMessage}</span>}
    </span>
  ),
  NewSelect: ({ ariaLabel, title, name, options = [], value, disabled, getOptionValue, getOptionLabel, onValueChange }: SelectProps) => (
    <select aria-label={ariaLabel ?? title ?? name} disabled={disabled} onChange={event => onValueChange?.(event.target.value || null, options.find(option => getOptionValue(option) === event.target.value) ?? null)} value={value ?? ''}>
      <option value=''>—</option>
      {options.map(option => <option key={getOptionValue(option)} value={getOptionValue(option)}>{getOptionLabel(option)}</option>)}
    </select>
  ),
  Pagination: () => null,
  SearchBar: ({ value, handleChange, ariaLabel }: { value: string, handleChange: (value: string) => void, ariaLabel: string }) => <input aria-label={ariaLabel} onChange={event => handleChange(event.target.value)} value={value} />,
  Section: ({ children }: { children: ReactNode }) => <div role='row'>{children}</div>,
  SegmentedControl: () => null,
  SegmentedProgress: () => null,
  Skeleton: () => null,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  StepsNav: ({ steps, active, onSelect }: { steps: string[], active: number, onSelect: (index: number) => void }) => (
    <nav aria-label='Pasos del registro'>{steps.map((step, index) => <button aria-current={index === active ? 'step' : undefined} key={step} onClick={() => onSelect(index)} type='button'>{step}</button>)}</nav>
  ),
  Table: ({ data, titles, renderBody }: { data: unknown[], titles: unknown[], renderBody: (data: unknown[], titles: unknown[], first: number) => ReactNode }) => <div role='table'>{renderBody(data, titles, 0)}</div>,
  TableCell: ({ children }: { children: ReactNode }) => <div role='cell'>{children}</div>,
  Text: ({ children, role }: { children: ReactNode, role?: string }) => <span role={role}>{children}</span>,
  Tooltip: ({ children }: { children: ReactNode }) => <>{children}</>
}))

const steps = () => within(screen.getByRole('navigation', { name: 'Pasos del registro' }))
const currentStep = () => steps().getByRole('button', { current: 'step' }).textContent
const goToStep = (name: string) => fireEvent.click(steps().getByRole('button', { name }))
const next = () => fireEvent.click(screen.getByRole('button', { name: /^Continuar a / }))
const fillDocument = () => {
  fireEvent.change(screen.getByLabelText('Número'), { target: { value: 'F-1' } })
  fireEvent.change(screen.getByLabelText('Emisión'), { target: { value: '2026-12-01' } })
}
const fillLine = (label = 'Arroz') => {
  fireEvent.change(screen.getByLabelText(`Costo unitario de ${label}`), { target: { value: '1250' } })
  fireEvent.change(screen.getByLabelText(`Cómo vendes ${label}`), { target: { value: 'TAXED' } })
}
/** Avanza el debounce de la vista previa tributaria. */
const flushPreview = async () => { await act(async () => { jest.advanceTimersByTime(500) }) }

describe('Asistente de registro: compra directa iniciada desde el catálogo', () => {
  beforeEach(() => { jest.useFakeTimers() })
  afterEach(() => { jest.useRealTimers() })

  it('con cantidad 0 pide la cantidad en lugar de quedarse calculando, y se recupera al corregirla', async () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fillDocument(); next(); fillLine()
    fireEvent.change(screen.getByLabelText('Impuesto de Arroz'), { target: { value: 'IVA_19' } })
    await flushPreview()
    const tax = () => screen.getByLabelText('Impuesto calculado de Arroz')
    expect(tax()).toHaveTextContent('0')
    fireEvent.change(screen.getByLabelText('Cantidad de Arroz'), { target: { value: '0' } })
    // Al instante y también cuando la vista previa ya se vació.
    expect(tax()).toHaveTextContent('Falta la cantidad')
    await flushPreview()
    expect(tax()).toHaveTextContent('Falta la cantidad')
    expect(screen.queryByText('Calculando…')).toBeNull()
    expect(screen.getByText('Escribe al menos 1')).toBeInTheDocument()
    expect(screen.getByText('Corrige la cantidad de 1 producto')).toBeInTheDocument()
    next()
    expect(currentStep()).toBe('Mercancía')
    expect(screen.queryByText('Agrega al menos un producto')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Escribir el impuesto de la factura para Arroz' })).toBeNull()
    fireEvent.change(screen.getByLabelText('Cantidad de Arroz'), { target: { value: '2' } })
    expect(tax()).toHaveTextContent('Calculando…')
    await flushPreview()
    expect(tax()).not.toHaveTextContent(/Calculando|Falta/)
    expect(screen.getByRole('button', { name: 'Escribir el impuesto de la factura para Arroz' })).toBeInTheDocument()
  })

  it('con proveedor y productos precargados empieza en el documento y exige precio y destinación sin inferirlos', () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    expect(currentStep()).toBe('Documento')
    // Vencimiento sugerido con el plazo del proveedor (30 días).
    fireEvent.change(screen.getByLabelText('Emisión'), { target: { value: '2026-12-01' } })
    expect(screen.getByText(/31 dic 2026/)).toBeInTheDocument()
    next()
    expect(screen.getByText('Completa los datos del documento')).toBeInTheDocument()
    expect(screen.getByText('Escribe el número de la factura')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Número'), { target: { value: 'F-1' } })
    next()
    expect(currentStep()).toBe('Mercancía')
    expect(screen.getByLabelText('Cantidad de Arroz')).toHaveValue('1')
    expect(screen.getByLabelText('Costo unitario de Arroz')).toHaveValue('')
    expect(screen.getByLabelText('Cómo vendes Arroz')).toHaveValue('')
    next()
    expect(currentStep()).toBe('Mercancía')
    expect(screen.getByText('Completa la cantidad, el costo unitario y cómo vendes cada producto')).toBeInTheDocument()
    fillLine()
    next()
    expect(currentStep()).toBe('Revisión')
  })

  it('desde «subir existencias» empieza en el proveedor y conserva el producto al elegirlo y al cambiar de modalidad', () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ unit: { unitType: 'PRODUCT', unitId: 'product-9', name: 'Pepsi' } }} show />)
    expect(currentStep()).toBe('Proveedor')
    fireEvent.change(screen.getByRole('combobox', { name: 'Proveedor' }), { target: { value: 'supplier-1' } })
    next()
    fillDocument(); next()
    expect(currentStep()).toBe('Mercancía')
    expect(screen.getByLabelText('Cantidad de Pepsi')).toHaveValue('1')
    fillLine('Pepsi'); next()
    expect(currentStep()).toBe('Revisión')
  })

  it('explica que faltan los costos de las existencias previas y bloquea el registro hasta valorarlas', async () => {
    unvaluedStock = { 'product-1': 5 }
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fillDocument(); next()
    expect(screen.getByText('Falta el costo de las unidades que ya tenías')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Compras › Valoración del inventario' })).toBeNull()
    fillLine(); next(); await flushPreview()
    expect(currentStep()).toBe('Revisión')
    expect(screen.getAllByText('Falta el costo de las unidades que ya tenías').length).toBeGreaterThan(1)
    expect(screen.getByRole('button', { name: 'Registrar factura' })).toBeDisabled()
    openValuation.mockResolvedValue({ success: true })
    fireEvent.change(screen.getByRole('textbox', { name: '¿Cuánto te costó cada unidad? Arroz' }), { target: { value: '1500.50' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Guardar costo' })) })
    expect(openValuation).toHaveBeenCalledWith(expect.any(String), [{ unitType: 'PRODUCT', unitId: 'product-1', unitCost: '1500.50' }])
    expect(refetchValuations).toHaveBeenCalled()
    expect(registerDirect).not.toHaveBeenCalled()
  })

  it('mercancía y revisión piden la portada de la unidad de cada línea', async () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ unit: { unitType: 'EXTRA', unitId: 'extra-9', name: 'Queso' } }} show />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Proveedor' }), { target: { value: 'supplier-1' } })
    next(); fillDocument(); next()
    expect(currentStep()).toBe('Mercancía')
    expect(unitsIn()).toEqual({ loaded: ['EXTRA:extra-9'], shown: ['EXTRA:extra-9'] })
    // Fila donde se digita: sin galería.
    expect(document.querySelector('[data-unit]')).toHaveAttribute('data-cover-only', 'true')
    fillLine('Queso'); next(); await flushPreview()
    expect(currentStep()).toBe('Revisión')
    expect(screen.getByRole('columnheader', { name: 'Tratamiento' })).toBeInTheDocument()
    expect(unitsIn()).toEqual({ loaded: ['EXTRA:extra-9'], shown: ['EXTRA:extra-9'] })
  })

  it('sin permiso para registrar costos dice a quién pedirlo', () => {
    unvaluedStock = { 'product-1': 5 }
    deniedOperations = ['openInventoryValuation']
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fillDocument(); next()
    expect(screen.queryByRole('button', { name: 'Guardar costo' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Compras › Valoración del inventario' })).toHaveAttribute('href', '/purchases/valuation?search=Arroz')
    fireEvent.click(screen.getByRole('button', { name: 'Ya se registró, comprobar de nuevo' }))
    expect(refetchValuations).toHaveBeenCalled()
  })

  it('confirma por identificador un proveedor activo y bloquea el archivado aunque el resto esté completo', async () => {
    const far = render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-far', unitIds: ['product-1'] }} show />)
    fillDocument(); next(); fillLine(); next(); await flushPreview()
    expect(currentStep()).toBe('Revisión')
    expect(screen.getByRole('button', { name: 'Registrar factura' })).toBeEnabled()
    far.unmount()
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-archived', unitIds: ['product-1'] }} show />)
    fillDocument(); next()
    // Un paso anterior incompleto lleva de vuelta a él con su motivo.
    expect(currentStep()).toBe('Proveedor')
    expect(screen.getByRole('alert')).toHaveTextContent('está archivado')
    goToStep('Revisión')
    expect(currentStep()).toBe('Proveedor')
  })

  it('sin proveedor el avance se ve deshabilitado y al pulsarlo avisa sin avanzar', () => {
    const notify = jest.fn()
    const WithNotify = ({ children }: { children: ReactNode }) => {
      const context = useContext(Context)
      return <Context.Provider value={{ ...context, sendNotification: notify }}>{children}</Context.Provider>
    }
    render(<WithNotify><InvoiceForm onClose={jest.fn()} show /></WithNotify>)
    const next = screen.getByRole('button', { name: 'Continuar a documento' })
    expect(next).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(next)
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Selecciona el proveedor', backgroundColor: 'warning' }))
    expect(screen.getByRole('button', { name: 'Continuar a documento' })).toBeInTheDocument()
  })

  it('bloquea un proveedor precargado que no se confirma como activo', () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-unknown', unitIds: ['product-1'] }} show />)
    fillDocument(); next()
    expect(currentStep()).toBe('Proveedor')
    expect(screen.getByRole('alert')).toHaveTextContent('El proveedor seleccionado no se pudo confirmar como activo')
  })

  it('resuelve la selección con una consulta específica y avisa lo que ya no está en el catálogo', () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1', 'product-gone'] }} show />)
    expect(listSupplierProducts).toHaveBeenCalledWith({ thirdPartyId: 'supplier-1', unitType: 'PRODUCT', unitIds: ['product-1', 'product-gone'] }, false)
    fillDocument(); next()
    expect(screen.getByLabelText('Cantidad de Arroz')).toBeInTheDocument()
    expect(screen.queryByLabelText('Cantidad de product-gone')).toBeNull()
    expect(screen.getByRole('alert')).toHaveTextContent('Se quitó 1 producto de la selección')
  })

  it('no permite avanzar mientras la selección precargada no se confirma y ofrece reintento', () => {
    prefillLookup = { loading: false, errorMessage: 'Sin conexión' }
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fillDocument(); next()
    expect(currentStep()).toBe('Mercancía')
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron confirmar los productos seleccionados')
    next()
    expect(currentStep()).toBe('Mercancía')
    expect(screen.getAllByText('Confirmando los productos seleccionados…').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refetchPrefill).toHaveBeenCalledTimes(1)
  })

  it('conserva lo escrito al navegar entre pasos y ante un prefill de igual contenido', () => {
    const props: ComponentProps<typeof InvoiceForm> = { onClose: jest.fn(), prefill: { thirdPartyId: 'supplier-1', unitIds: ['product-1'] }, show: true }
    const view = render(<InvoiceForm {...props} />)
    fillDocument(); next(); fillLine()
    fireEvent.click(screen.getByRole('button', { name: 'Atrás' }))
    expect(screen.getByLabelText('Número')).toHaveValue('F-1')
    view.rerender(<InvoiceForm {...props} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} />)
    expect(screen.getByLabelText('Número')).toHaveValue('F-1')
    next()
    expect(screen.getByLabelText('Costo unitario de Arroz')).toHaveValue('1250')
  })

  it('si la red falla avisa y el reintento envía la misma clave', async () => {
    registerDirect.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ success: true, invoice: { total: '1250', deductible: '0' } })
    const onClose = jest.fn()
    render(<InvoiceForm onClose={onClose} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fillDocument(); next(); fillLine(); next(); await flushPreview()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Registrar factura' })) })
    expect(screen.getByRole('alert')).toHaveTextContent('el reintento no duplica la operación')
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Registrar factura' })) })
    expect(registerDirect).toHaveBeenCalledTimes(2)
    expect(registerDirect.mock.calls[1][0]).toBe(registerDirect.mock.calls[0][0])
    expect(registerDirect.mock.calls[0][1]).toMatchObject({ thirdPartyId: 'supplier-1', docNumber: 'F-1', issueDate: '2026-12-01', dueDate: null, lines: [{ unitType: 'PRODUCT', unitId: 'product-1', qty: 1, unitPrice: '1250', destination: 'TAXED' }] })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('un doble clic en registrar envía una sola vez', async () => {
    let resolve: (value: unknown) => void = () => undefined
    registerDirect.mockReturnValueOnce(new Promise(done => { resolve = done }))
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fillDocument(); next(); fillLine(); next(); await flushPreview()
    // Compra directa: la revisión anticipa que las existencias suben al registrar.
    expect(screen.getByRole('region', { name: 'Qué pasa al registrar' })).toHaveTextContent('Tus existencias suben')
    const button = screen.getByRole('button', { name: 'Registrar factura' })
    fireEvent.click(button); fireEvent.click(button)
    expect(registerDirect).toHaveBeenCalledTimes(1)
    await act(async () => { resolve({ success: true, invoice: { total: '1', deductible: '0' } }) })
  })

  it('un conflicto de idempotencia avisa que la factura pudo quedar registrada, refresca y bloquea el reenvío', async () => {
    registerDirect.mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValueOnce({ success: false, code: 'PURCHASE_IDEMPOTENCY_CONFLICT', message: 'idempotency conflict' })
    mockRefetchQueries.mockClear()
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fillDocument(); next(); fillLine(); next(); await flushPreview()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Registrar factura' })) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Registrar factura' })) })
    expect(registerDirect.mock.calls[1][0]).toBe(registerDirect.mock.calls[0][0])
    expect(screen.getAllByText('Esta factura pudo quedar registrada con los datos anteriores. Revisa Facturas antes de registrarla de nuevo.').length).toBeGreaterThan(0)
    expect(screen.queryByText(/idempotency conflict/)).toBeNull()
    expect(mockRefetchQueries).toHaveBeenCalledWith({ include: expect.arrayContaining(['supplierInvoices', 'pendingReceiptLines']) })
    // Reenviar con clave nueva podría duplicar la compra: el registro queda bloqueado hasta cerrar y revisar Facturas.
    const button = screen.getByRole('button', { name: 'Registrar factura' })
    expect(button).toBeDisabled()
    await act(async () => { fireEvent.click(button) })
    expect(registerDirect).toHaveBeenCalledTimes(2)
  })

  it('una diferencia de impuesto fuera de tolerancia se explica en la fila, ofrece usar el calculado y no deja avanzar', async () => {
    previewIssue = 'PURCHASE_TAX_MISMATCH'
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fillDocument(); next(); fillLine(); await flushPreview()
    const issue = screen.getByRole('group', { name: 'Problema en Arroz' })
    expect(issue).toHaveTextContent('El valor del impuesto no coincide con la tarifa')
    fireEvent.click(within(issue).getByRole('button', { name: '¿Por qué?' }))
    expect(issue).toHaveTextContent('$ 1.00')
    expect(within(issue).getByRole('button', { name: /^Usar / })).toBeInTheDocument()
    next()
    expect(currentStep()).toBe('Mercancía')
    expect(screen.getByText('Hay impuestos fuera de la tolerancia permitida')).toBeInTheDocument()
    expect(screen.getByText('Provisional')).toBeInTheDocument()
  })

  it('un proveedor no responsable de IVA se explica en la fila, se resuelve quitando el impuesto y conserva lo escrito', async () => {
    previewIssue = 'PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE'
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fillDocument(); next(); fillLine()
    fireEvent.change(screen.getByLabelText('Impuesto de Arroz'), { target: { value: 'IVA_19' } })
    await flushPreview()
    const issue = screen.getByRole('group', { name: 'Problema en Arroz' })
    expect(issue).toHaveTextContent('Este proveedor no puede cobrar IVA')
    expect(within(issue).getByRole('link', { name: /Revisar el proveedor/ })).toHaveAttribute('href', '/suppliers?supplier=supplier-1')
    expect(within(issue).getByRole('link', { name: /Revisar el proveedor/ })).toHaveAttribute('target', '_blank')
    expect(screen.getByText(/Quita el IVA de 1 producto/)).toBeInTheDocument()
    next()
    expect(currentStep()).toBe('Mercancía')
    expect(screen.getByText('El proveedor no es responsable de IVA: quita el impuesto de las líneas marcadas')).toBeInTheDocument()
    previewIssue = null
    fireEvent.click(within(issue).getByRole('button', { name: 'Quitar el impuesto' }))
    await flushPreview()
    expect(screen.getByLabelText('Impuesto de Arroz')).toHaveValue('NONE')
    expect(screen.getByLabelText('Costo unitario de Arroz')).toHaveValue('1250')
    expect(screen.queryByRole('group', { name: 'Problema en Arroz' })).toBeNull()
    next()
    expect(currentStep()).toBe('Revisión')
  })

  it('un proveedor sin perfil tributario se explica y bloquea el registro', async () => {
    previewIssue = 'PURCHASE_SUPPLIER_PROFILE_MISSING'
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fillDocument(); next(); fillLine(); next(); await flushPreview()
    const message = 'El proveedor no tiene perfil tributario: complétalo en Proveedores antes de registrar'
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    expect(screen.getByRole('button', { name: 'Registrar factura' })).toBeDisabled()
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.queryByText('Hay impuestos fuera de la tolerancia permitida')).toBeNull()
  })

  it('sin permiso de vista previa el aviso es informativo y no ofrece reintentar', async () => {
    deniedOperations.push('supplierInvoiceTaxPreview')
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fillDocument(); next(); fillLine(); next(); await flushPreview()
    expect(screen.getByText('Sin permiso para calcular el resumen; el total lo calcula el servidor al registrar.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar' })).toBeNull()
    expect(screen.queryByText(/No se pudo calcular el resumen/)).toBeNull()
  })

  it('un documento duplicado devuelve al paso del documento con el error en el campo', async () => {
    registerDirect.mockResolvedValueOnce({ success: false, code: 'PURCHASE_INVOICE_DUPLICATE', message: 'Esa factura del proveedor ya está registrada (#4)' })
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    fillDocument(); next(); fillLine(); next(); await flushPreview()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Registrar factura' })) })
    expect(currentStep()).toBe('Documento')
    expect(screen.getAllByText('Esa factura del proveedor ya está registrada (#4)').length).toBeGreaterThan(0)
  })
})

describe('Asistente de registro: mercancía recibida', () => {
  it('cambiar el flujo precargado recupera las recepciones pendientes con su cantidad y costo', () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    goToStep('Proveedor')
    fireEvent.click(screen.getByRole('radio', { name: /Mercancía recibida/ }))
    expect(screen.getByRole('button', { name: /5 unidades · 2 recepciones/ })).toHaveAttribute('aria-expanded', 'false')
    next()
    fillDocument(); next()
    expect(screen.getByLabelText('Cantidad de Arroz')).toHaveValue('2')
    expect(screen.getByLabelText('Costo unitario de Arroz')).toHaveValue('1250')
    expect(screen.getByText(/Recepción #1 · 2 por facturar/)).toBeInTheDocument()
  })

  it('el paso 1 despliega lo pendiente por recepción sin salir del asistente y anticipa el siguiente paso', () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    goToStep('Proveedor')
    fireEvent.click(screen.getByRole('radio', { name: /Mercancía recibida/ }))
    expect(screen.getByRole('radio', { name: /Mercancía recibida/ })).toHaveTextContent('No vuelve a sumar inventario')
    expect(screen.getByRole('radio', { name: /Compra directa/ })).toHaveTextContent('Suma las unidades al inventario')
    fireEvent.click(screen.getByRole('button', { name: /5 unidades · 2 recepciones/ }))
    expect(screen.getByText('Recepción #1')).toBeInTheDocument()
    const link = screen.getByRole('link', { name: /Ver recepción #1/ })
    expect(link).toHaveAttribute('href', '/purchases/receipts?receipt=receipt-1')
    expect(link).toHaveAttribute('target', '_blank')
    expect(screen.getByRole('link', { name: /Ver ficha/ })).toHaveAttribute('href', '/suppliers?supplier=supplier-1')
    expect(screen.getByRole('button', { name: 'Continuar a documento' })).toBeInTheDocument()
    // El plazo del proveedor se presenta como habitual: la fecha de la factura se confirma en el documento.
    expect(screen.getByText('Plazo habitual')).toBeInTheDocument()
    expect(screen.getByText('30 días')).toBeInTheDocument()
  })

  it('el paso 1 muestra la misma responsabilidad de IVA que valida el servidor, no la ficha resumida', async () => {
    jest.useFakeTimers()
    const original = suppliers['supplier-1']
    // La ficha dice «responsable», pero la versión vigente a la fecha de emisión (servidor) dice lo contrario.
    suppliers['supplier-1'] = { ...original, currentProfile: { vatResponsible: true } as unknown as null }
    previewIssue = 'PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE'
    try {
      render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
      fillDocument(); next(); fillLine()
      await flushPreview()
      goToStep('Proveedor')
      expect(screen.getByText('No responsable de IVA')).toBeInTheDocument()
      expect(screen.queryByText('Responsable de IVA')).toBeNull()
    } finally {
      suppliers['supplier-1'] = original
      previewIssue = null
      jest.useRealTimers()
    }
  })

  it('sin mercancía pendiente explica la situación y ofrece la compra directa o recibir desde la orden', () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-far', unitIds: ['product-1'] }} show />)
    goToStep('Proveedor')
    fireEvent.click(screen.getByRole('radio', { name: /Mercancía recibida/ }))
    expect(screen.getByText('Proveedor lejano no tiene mercancía pendiente por facturar')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Ir a órdenes de compra/ })).toHaveAttribute('href', '/purchases/orders')
    fireEvent.click(screen.getByRole('button', { name: 'Usar compra directa' }))
    expect(screen.getByRole('radio', { name: /Compra directa/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('sin permiso para editar o crear proveedores no ofrece esas acciones', () => {
    deniedOperations.push('updateThirdParty', 'thirdParties')
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    goToStep('Proveedor')
    expect(screen.queryByRole('button', { name: 'Editar datos' })).toBeNull()
    expect(screen.queryByRole('link', { name: /Ver ficha/ })).toBeNull()
  })

  it('editar el proveedor abre su formulario sobre el asistente', () => {
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    goToStep('Proveedor')
    fireEvent.click(screen.getByRole('button', { name: 'Editar datos' }))
    expect(screen.getByRole('dialog', { name: 'Editar Proveedor de prueba' })).toBeInTheDocument()
    expect(currentStep()).toBe('Proveedor')
  })

  it('al facturar una recepción solo incluye sus líneas pendientes y envía la línea de recepción', async () => {
    registerInvoice.mockResolvedValueOnce({ success: true, invoice: { total: '12000', deductible: '0' } })
    render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', receiptId: 'receipt-2' }} show />)
    fillDocument(); next()
    expect(screen.getByLabelText('Cantidad de Café')).toHaveValue('3')
    expect(screen.queryByLabelText('Cantidad de Arroz')).toBeNull()
    fireEvent.change(screen.getByLabelText('Cómo vendes Café'), { target: { value: 'TAXED' } })
    next()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Registrar factura' })).toBeEnabled())
    // La mercancía ya entró con la recepción: la revisión anticipa que las existencias no cambian.
    expect(screen.getByRole('region', { name: 'Qué pasa al registrar' })).toHaveTextContent('Tus existencias no cambian')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Registrar factura' })) })
    expect(registerInvoice).toHaveBeenCalledTimes(1)
    expect(registerInvoice.mock.calls[0][1].lines).toEqual([{ receiptLineId: 'line-2', qty: 3, unitPrice: '4000', taxCode: null, taxAmount: null, destination: 'TAXED' }])
  })
})

describe('Facturas: llegada desde el catálogo del proveedor', () => {
  const stored = JSON.stringify({ flow: 'DIRECT', thirdPartyId: 'supplier-1', unitIds: ['product-1'] })

  it('abre el asistente con la selección del mismo comercio y usuario, y la lee una sola vez', () => {
    query = 'catalog=1'
    sessionStorage.setItem(PREFILL_KEY, stored)
    const read = jest.spyOn(Storage.prototype, 'getItem')
    const view = render(<SupplierInvoicesView />)
    fireEvent.change(screen.getByLabelText('Número'), { target: { value: 'F-9' } })
    view.rerender(<SupplierInvoicesView />)
    expect(screen.getByLabelText('Número')).toHaveValue('F-9')
    expect(read.mock.calls.filter(([key]) => key === PREFILL_KEY)).toHaveLength(1)
    read.mockRestore()
  })

  it('abre el asistente con una unidad concreta y sin proveedor', () => {
    query = 'catalog=1'
    sessionStorage.setItem(PREFILL_KEY, JSON.stringify({ flow: 'DIRECT', unit: { unitType: 'PRODUCT', unitId: 'product-9', name: 'Pepsi' } }))
    render(<SupplierInvoicesView />)
    expect(currentStep()).toBe('Proveedor')
  })

  it('sin permiso de compra directa no abre el asistente y limpia la selección y la dirección', () => {
    query = 'catalog=1'
    deniedOperations = ['registerDirectPurchase']
    sessionStorage.setItem(PREFILL_KEY, stored)
    render(<SupplierInvoicesView />)
    expect(screen.queryByRole('navigation', { name: 'Pasos del registro' })).toBeNull()
    expect(sessionStorage.getItem(PREFILL_KEY)).toBeNull()
    expect(replaceRoute).toHaveBeenCalledWith('/purchases/invoices')
  })

  it('no usa la selección guardada por otro usuario', () => {
    query = 'catalog=1'
    sessionStorage.setItem('supplier-catalog-purchase-prefill:store-1:user-2', stored)
    render(<SupplierInvoicesView />)
    expect(screen.queryByRole('navigation', { name: 'Pasos del registro' })).toBeNull()
    expect(replaceRoute).toHaveBeenCalledWith('/purchases/invoices')
  })

  it('sin facturas muestra un estado vacío con la acción de registrar', () => {
    render(<SupplierInvoicesView />)
    expect(screen.getByText('Aún no hay facturas de proveedor')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Registrar la primera factura' }))
    expect(screen.getByRole('navigation', { name: 'Pasos del registro' })).toBeInTheDocument()
  })
})

describe('Asistente de registro: XML del proveedor', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    mockXml = {
      kind: 'INVOICE', typeCode: '01', number: 'FE1024', prefix: 'FE', code: 'c'.repeat(96), issueDate: '2026-12-01', dueDate: null, currency: 'COP',
      supplier: { documentNumber: '900', name: 'Proveedor de prueba' }, customer: { documentNumber: '1', name: 'Comercio' },
      lines: [{ code: 'A1', description: 'Arroz x 500', quantity: '1.000000', unit: '94', unitPrice: '2000.00', net: '2000.00', taxes: [] }],
      subtotal: '2000.00', taxTotal: '0.00', total: '2000.00', declaredValidated: true, warnings: []
    }
  })
  afterEach(() => { jest.useRealTimers() })
  const open = () => render(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
  const register = () => screen.getByRole('button', { name: 'Registrar factura' })
  const choose = async (name = 'fe.xml') => {
    const file = Object.assign(new File(['<Invoice/>'], name), { text: () => Promise.resolve('<Invoice/>') })
    await act(async () => { fireEvent.change(screen.getByLabelText('Archivo XML de la factura'), { target: { files: [file] } }) })
  }

  it('llena el documento, muestra los productos y avisa si el total no coincide', async () => {
    open()
    await choose()
    expect(mockReadXml).toHaveBeenCalledWith('<Invoice/>')
    expect(screen.getByLabelText('Prefijo')).toHaveValue('FE')
    expect(screen.getByLabelText('Número')).toHaveValue('1024')
    expect(screen.getByLabelText('CUFE / CUDE')).toHaveValue('c'.repeat(96))
    // Lo que declara el archivo no se presenta como validación de la DIAN.
    expect(screen.getByText(/sin comprobar/)).toBeInTheDocument()
    next()
    expect(screen.getByText('Arroz x 500')).toBeInTheDocument()
    expect(screen.getByLabelText('Costo unitario de Arroz')).toHaveValue('')
    fillLine(); await flushPreview(); next()
    expect(currentStep()).toBe('Revisión')
    expect(screen.getByText('Total').closest('li')).toHaveTextContent(/2.?000.*se registrará.*1.?250/)
    expect(register()).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: /Ya lo revisé/ }))
    expect(register()).toBeEnabled()
    // Otro dato cambiado es otra diferencia: la confirmación anterior no vale.
    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[1])
    fireEvent.change(screen.getByLabelText('Número'), { target: { value: '1025' } })
    await flushPreview(); next(); next()
    expect(currentStep()).toBe('Revisión')
    expect(screen.getByText('Número').closest('li')).toHaveTextContent(/FE1024.*FE1025/)
    expect(register()).toBeDisabled()
  })

  it('sin permiso para la vista previa dice qué no se comparó y también exige confirmar', async () => {
    deniedOperations = ['supplierInvoiceTaxPreview']
    open()
    await choose()
    next(); fillLine(); await flushPreview(); next()
    expect(screen.getByText(/No se pudo comparar con el XML: impuesto y total/)).toBeInTheDocument()
    expect(register()).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: /Ya lo revisé/ }))
    expect(register()).toBeEnabled()
    // Sin vista previa el cambio de una línea no altera la comparación, pero sí lo que se registra.
    goToStep('Mercancía')
    fireEvent.change(screen.getByLabelText('Costo unitario de Arroz'), { target: { value: '9999' } })
    await flushPreview(); next()
    expect(register()).toBeDisabled()
  })

  it('una diferencia de redondeo se informa sin exigir confirmar', async () => {
    mockXml = { ...mockXml, total: '1250.60', subtotal: '1250.60' }
    open()
    await choose()
    next(); fillLine(); await flushPreview(); next()
    expect(screen.getByText(/La diferencia es de redondeo/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Ya lo revisé/ })).toBeNull()
    expect(register()).toBeEnabled()
  })

  it.each(['cambiar de proveedor', 'cerrar y reabrir'])('una lectura en curso no llena otra factura al %s', async way => {
    let release: (value: Record<string, unknown> | null) => void = () => undefined
    mockReadXml.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
    const view = open()
    await choose()
    // El otro proveedor tiene el mismo documento en esta prueba: solo la invalidación lo protege.
    if (way === 'cerrar y reabrir') {
      view.rerender(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show={false} />)
      view.rerender(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-1', unitIds: ['product-1'] }} show />)
    } else {view.rerender(<InvoiceForm onClose={jest.fn()} prefill={{ thirdPartyId: 'supplier-far', unitIds: ['product-1'] }} show />)}
    await act(async () => { release(mockXml); await Promise.resolve() })
    expect(screen.getByLabelText('Número')).toHaveValue('')
    expect(screen.getByText('¿Tienes el XML de la factura?')).toBeInTheDocument()
  })

  it('no toca el formulario si el archivo es de otro proveedor o no es un XML', async () => {
    mockXml = { ...mockXml, supplier: { documentNumber: '777', name: 'Otro' } }
    open()
    await choose()
    expect(screen.getByRole('alert')).toHaveTextContent(/no coincide con el proveedor elegido/)
    expect(screen.getByLabelText('Número')).toHaveValue('')
    mockReadXml.mockClear()
    await choose('fe.zip')
    expect(mockReadXml).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/descomprímelo/)
  })

  it('quitar el archivo vacía lo que trajo; sin permiso no se ofrece', async () => {
    const view = open()
    await choose()
    fireEvent.click(screen.getByRole('button', { name: 'Quitar' }))
    expect(screen.getByLabelText('Número')).toHaveValue('')
    view.unmount()
    deniedOperations = ['readReceivedFiscalDocument']
    open()
    expect(screen.queryByLabelText('Archivo XML de la factura')).toBeNull()
  })
})
