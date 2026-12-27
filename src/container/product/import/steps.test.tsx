import {
  fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import React from 'react'

import { CatalogStep } from './CatalogStep'
import { ImportHistory, ProcessStep } from './ProcessStep'
import { ProfitStep } from './ProfitStep'
import type { WizardStepProps } from './steps'
import { StockStep } from './StockStep'

type Summary = NonNullable<WizardStepProps['summary']>
type Job = NonNullable<WizardStepProps['job']>

const bulkUpdate = jest.fn()
const patchByFilter = jest.fn()
const updateRows = jest.fn()
const setDocuments = jest.fn()
const setMargin = jest.fn()
const confirmImport = jest.fn()
const cancelImport = jest.fn()
const retryImport = jest.fn()
const createThirdParty = jest.fn()
const downloadReport = jest.fn()
const downloadFailed = jest.fn()
const listRows = jest.fn()
const notify = jest.fn()
const onNext = jest.fn()
const onRestart = jest.fn()
let canTax = true
let rows: Array<Record<string, unknown>> = []
let progressState: { progress: Record<string, unknown> | null, job: Job | null, finished: boolean, percent: number } = { progress: null, job: null, finished: false, percent: 0 }
let history: Array<Record<string, unknown>> = []
const ok = { success: true, message: null, code: null, job: null }

jest.mock('pkg-components', () => jest.requireActual<{ pkgComponentsMock: object }>('./testMocks').pkgComponentsMock)
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true, storeId: 'store-1', isOwner: true, can: () => true }) }))
jest.mock('../../../context/Context', () => ({
  Context: jest.requireActual<typeof React>('react').createContext({ sendNotification: (notification: unknown) => notify(notification), isElectron: true })
}))
jest.mock('../tax/ProductTaxSection', () => ({ canManageProductTax: () => canTax }))
jest.mock('../../suppliers/form', () => ({ toInput: (values: unknown) => values, toFlags: () => ({ vatResponsible: false }) }))
jest.mock('../../suppliers/SupplierDialog', () => ({
  SupplierDialog: ({ state, onSubmit, zIndex }: { state: unknown, onSubmit: (values: unknown, supplier: null) => Promise<boolean>, zIndex?: string }) =>
    state ? <button data-layer={zIndex} type='button' onClick={() => { void onSubmit({ name: 'Granos del Sur' }, null) }}>Guardar proveedor nuevo</button> : null
}))
jest.mock('npm-pkg-hook', () => ({
  ...jest.requireActual('../../../../node_modules/npm-pkg-hook/src/hooks/useDebouncedValue'),
  // Formateador real de fechas (es-CO, DD/MM/YYYY, Bogotá) en lugar de un doble.
  getDateFormatter: () => jest.requireActual<{ getDateFormatter: () => unknown }>('pkg-components/hooks/useDateFormatter').getDateFormatter(),
  PRODUCT_IMPORT_DRAFT_STATUSES: ['PENDING', 'VALIDATING'],
  PRODUCT_IMPORT_FINAL_STATUSES: ['COMPLETED', 'COMPLETED_WITH_ERRORS', 'CANCELLED', 'FAILED'],
  SUPPLIER_DOC_KIND_LABEL: { ELECTRONIC_INVOICE: 'Factura electrónica', POS_TICKET: 'Tiquete POS' },
  useCategoriesProduct: () => [[{ carProId: 'cat-1', pName: 'Bebidas' }], {}],
  useThirdParties: () => ({ items: [{ id: 'sup-1', name: 'Distribuidora Sol' }], total: 1, loading: false }),
  useThirdPartyMutations: () => ({ createThirdParty, saving: false }),
  useTaxCategories: () => ({ categories: [{ code: 'IVA_19', label: 'IVA 19 %' }] }),
  useProductImportMutations: () => ({
    bulkUpdateProductImportRows: bulkUpdate, patchProductImportRowsByFilter: patchByFilter, updateProductImportRows: updateRows, setProductImportDocuments: setDocuments,
    setProductImportTargetMargin: setMargin, confirmProductImport: confirmImport, cancelProductImport: cancelImport, retryProductImport: retryImport, saving: false
  }),
  useProductImportRows: (jobId: string | null, filter: unknown, page: unknown) => {
    listRows(filter, page)
    return { items: jobId ? rows : [], total: jobId ? rows.length : 0, loading: false, errorMessage: null }
  },
  useProductImportRowCount: (jobId: string | null, filter: { stockMode?: string }) => ({ total: jobId ? rows.filter(row => !filter.stockMode || row.stockMode === filter.stockMode).length : null, loading: false }),
  useProductImportProgress: () => progressState,
  useProductImportFiles: () => ({ downloading: null, error: null, downloadReport, downloadFailedRows: downloadFailed }),
  useProductImports: () => ({ items: history, total: history.length, loading: false, errorMessage: null })
}))

const baseSummary: Summary = {
  totalRows: 6, newRows: 4, existingRows: 2, duplicateRows: 0, ambiguousRows: 0, errorRows: 0, warningRows: 1, decisionRows: 0, skippedRows: 1, toCreate: 3, toUpdate: 2,
  unitsIn: 40, purchases: 0, unresolvedCategories: [], unresolvedSuppliers: [], investment: '120000.00', potentialSale: '200000.00', potentialProfit: '60000.00',
  weightedMarginPercent: '35.50', lossRows: 1, unknownProfitRows: 1, taxDistribution: [{ taxCode: 'IVA_19', label: 'IVA 19 %', rows: 4, saleBase: '168067.23', taxAmount: '31932.77' }],
  targetMarginPercent: '30.00', fileCategories: [{ name: 'Granos', rows: 4 }], fileSuppliers: [{ name: 'Sol SAS', rows: 2 }, { name: 'Tostadora', rows: 1 }], categoriesToCreate: 0, supplierLinks: 0
}
const baseJob: Job = {
  id: 'job-1', status: 'PENDING', fileName: 'productos.xlsx', totalRows: 6, processedRows: 0, failedRows: 0, createdBy: 'user-1', createdByName: 'Ana', createdAt: '2026-12-01T10:00:00Z',
  confirmedAt: null, finishedAt: null, summary: baseSummary, documents: [], report: null, error: null
}
const baseRow = {
  barcode: null, sku: null, category: 'Granos', salePrice: '2500.00', unitCost: '1800.00', quantity: 4, supplier: null, supplierSku: null, taxCode: null, kind: 'NEW', state: 'READY',
  action: 'CREATE', stockMode: 'OPENING', quantityMode: 'ADD', updateFields: [], matchProductId: null, matches: [], categoryId: null, createCategory: false, supplierId: null,
  linkSupplier: false, documentKey: null, adjustReason: null, currentStock: null, resultingStock: null, issues: [], profit: null, productId: null, error: null
}
const profit = {
  status: 'OK', taxCode: 'IVA_19', taxLabel: 'IVA', taxRate: '19.00', priceIncludesTax: true, salePrice: '2500.00', saleBase: '2100.84', taxAmount: '399.16', unitCost: '1800.00',
  valuedUnitCost: '1800.00', grossProfitUnit: '300.84', marginPercent: '14.32', investment: '7200.00', potentialSale: '10000.00', potentialProfit: '1203.36'
}
const props = (overrides: Partial<WizardStepProps> = {}): WizardStepProps => ({
  jobId: 'job-1', job: baseJob, summary: baseSummary, canEdit: true, blockedRows: 0, decisionRows: 0, onBack: jest.fn(), onNext, onRestart, ...overrides
})
const withPending = (summary: Partial<Summary>) => props({ summary: { ...baseSummary, ...summary } })
const card = (name: string) => {
  const item = screen.getByText(`«${name}»`).closest('li')
  if (!item) {throw new Error(`Sin tarjeta para ${name}`)}
  return within(item)
}

beforeEach(() => {
  jest.clearAllMocks()
  canTax = true
  rows = []
  history = []
  progressState = { progress: null, job: null, finished: false, percent: 0 }
  for (const mock of [bulkUpdate, patchByFilter, updateRows, setDocuments, setMargin, confirmImport, cancelImport, retryImport]) {mock.mockResolvedValue(ok)}
  createThirdParty.mockResolvedValue({ success: true, message: null, thirdParty: { id: 'sup-new', name: 'Granos del Sur' } })
})

describe('Paso 3: categorías y proveedores', () => {
  const pending = { unresolvedCategories: [{ name: 'Lácteos', rows: 12 }], unresolvedSuppliers: [{ name: 'Sol SAS', rows: 3 }] }

  it('crear la categoría envía createCategory con el filtro por nombre y muestra cuántos productos afecta', async () => {
    render(<CatalogStep {...withPending(pending)} />)
    expect(card('Lácteos').getByText('12 productos')).toBeInTheDocument()
    fireEvent.click(card('Lácteos').getByRole('button', { name: 'Aplicar a 12 productos' }))
    await waitFor(() => expect(bulkUpdate).toHaveBeenCalledWith('job-1', { filter: { category: 'Lácteos' }, createCategory: true }))
  })

  it('usar una categoría existente o corregir el nombre aplica a todos los productos relacionados', async () => {
    render(<CatalogStep {...withPending(pending)} />)
    fireEvent.click(card('Lácteos').getByRole('radio', { name: 'Usar una existente' }))
    expect(card('Lácteos').getByRole('button', { name: 'Aplicar a 12 productos' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Categoría existente para Lácteos'), { target: { value: 'cat-1' } })
    fireEvent.click(card('Lácteos').getByRole('button', { name: 'Aplicar a 12 productos' }))
    await waitFor(() => expect(bulkUpdate).toHaveBeenCalledWith('job-1', { filter: { category: 'Lácteos' }, categoryId: 'cat-1', createCategory: false }))

    fireEvent.click(card('Lácteos').getByRole('radio', { name: 'Corregir el nombre' }))
    fireEvent.change(screen.getByLabelText('Nombre correcto de la categoría Lácteos'), { target: { value: ' Lácteos y quesos ' } })
    fireEvent.click(card('Lácteos').getByRole('button', { name: 'Aplicar a 12 productos' }))
    await waitFor(() => expect(patchByFilter).toHaveBeenCalledWith('job-1', { category: 'Lácteos' }, { category: 'Lácteos y quesos' }))
  })

  it('proveedor: usar uno existente y vincular, crear uno nuevo o no asociar', async () => {
    render(<CatalogStep {...withPending(pending)} />)
    expect(screen.getByText(/No registra una compra ni una deuda/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Proveedor existente para Sol SAS'), { target: { value: 'sup-1' } })
    fireEvent.click(card('Sol SAS').getByRole('button', { name: 'Aplicar a 3 productos' }))
    await waitFor(() => expect(bulkUpdate).toHaveBeenLastCalledWith('job-1', { filter: { supplier: 'Sol SAS' }, supplierId: 'sup-1', linkSupplier: true }))

    fireEvent.click(card('Sol SAS').getByLabelText('Agregar estos productos al catálogo del proveedor'))
    fireEvent.click(card('Sol SAS').getByRole('radio', { name: 'Crear proveedor' }))
    fireEvent.click(card('Sol SAS').getByRole('button', { name: 'Crear proveedor…' }))
    // El asistente corre dentro de un modal de la tienda: el diálogo necesita su misma capa.
    expect(screen.getByRole('button', { name: 'Guardar proveedor nuevo' })).toHaveAttribute('data-layer', 'var(--z-index-modal)')
    fireEvent.click(screen.getByRole('button', { name: 'Guardar proveedor nuevo' }))
    await waitFor(() => expect(bulkUpdate).toHaveBeenLastCalledWith('job-1', { filter: { supplier: 'Sol SAS' }, supplierId: 'sup-new', linkSupplier: false }))
    expect(createThirdParty).toHaveBeenCalledWith({ name: 'Granos del Sur' }, { vatResponsible: false })

    fireEvent.click(card('Sol SAS').getByRole('radio', { name: 'No asociar proveedor' }))
    fireEvent.click(card('Sol SAS').getByRole('button', { name: 'Aplicar a 3 productos' }))
    await waitFor(() => expect(patchByFilter).toHaveBeenCalledWith('job-1', { supplier: 'Sol SAS' }, { clearFields: ['supplier', 'supplierId'], linkSupplier: false }))
  })

  it('no avanza con pendientes; un proveedor sin resolver solo bloquea si hay compras', () => {
    const view = render(<CatalogStep {...withPending(pending)} />)
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
    expect(screen.getByText('Resuelve las categorías para continuar.')).toBeInTheDocument()
    view.rerender(<CatalogStep {...withPending({ unresolvedSuppliers: pending.unresolvedSuppliers, purchases: 2 })} />)
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
    view.rerender(<CatalogStep {...withPending({ unresolvedSuppliers: pending.unresolvedSuppliers, purchases: 0 })} />)
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled()
    view.rerender(<CatalogStep {...props()} />)
    expect(screen.getByText('No hay nada por resolver')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(onNext).toHaveBeenCalled()
  })
})

describe('Paso 4: inventario e impuestos', () => {
  // Sin filas omitidas: el alcance «todos» son las filas de la tabla.
  const stockProps = (overrides: Partial<WizardStepProps> = {}) => props({ summary: { ...baseSummary, skippedRows: 0 }, ...overrides })
  const invoiceIssue = { level: 'WARNING', code: 'PURCHASE_DOCUMENT_REQUIRED', field: null, message: 'Indica a qué factura del proveedor pertenece esta compra.' }
  const purchase = { ...baseRow, stockMode: 'PURCHASE', supplier: 'Sol SAS', supplierId: 'sup-1', state: 'NEEDS_DECISION', issues: [invoiceIssue] }

  it('elegir la forma de entrada por fila y para todas las filas, con confirmación que dice cuántas cambian', async () => {
    rows = [{ ...baseRow, id: 'row-1', rowNumber: 2, name: 'Arroz' }]
    render(<StockStep {...stockProps()} />)
    fireEvent.change(screen.getByLabelText('Forma de entrada, fila 2'), { target: { value: 'PURCHASE' } })
    await waitFor(() => expect(updateRows).toHaveBeenCalledWith('job-1', [{ id: 'row-1', stockMode: 'PURCHASE' }]))

    const origin = screen.getByRole('group', { name: /Forma de entrada para todos los productos a importar/ })
    expect(within(origin).getByRole('button', { name: /Registrar inventario inicial/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(within(origin).getByRole('button', { name: /Solo crear productos/ }))
    expect(bulkUpdate).not.toHaveBeenCalled()
    const confirm = screen.getByRole('group', { name: 'Confirmar cambio masivo' })
    expect(confirm).toHaveTextContent('«Solo crear productos» para 1 producto')
    fireEvent.click(within(confirm).getByRole('button', { name: 'Aplicar a 1 producto' }))
    await waitFor(() => expect(bulkUpdate).toHaveBeenCalledWith('job-1', { stockMode: 'NONE', filter: {} }))
  })

  it('con productos seleccionados la acción masiva cambia solo esos, aunque cambie el filtro', async () => {
    rows = [{ ...baseRow, id: 'row-1', rowNumber: 2, name: 'Arroz' }, { ...baseRow, id: 'row-2', rowNumber: 3, name: 'Lenteja' }]
    render(<StockStep {...stockProps()} />)
    fireEvent.click(screen.getByLabelText('Seleccionar Lenteja'))
    fireEvent.click(screen.getByRole('radio', { name: /Falta información/ }))
    expect(listRows).toHaveBeenCalledWith({ state: 'NEEDS_DECISION' }, { limit: 50, offset: 0 })
    const origin = screen.getByRole('group', { name: 'Forma de entrada para 1 producto seleccionado' })
    fireEvent.click(within(origin).getByRole('button', { name: /Registrar una compra/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar a 1 producto' }))
    await waitFor(() => expect(updateRows).toHaveBeenCalledWith('job-1', [{ id: 'row-2', stockMode: 'PURCHASE' }]))
    expect(bulkUpdate).not.toHaveBeenCalled()
  })

  it('las compras sin factura se agrupan por proveedor, cuentan como pendientes y envían documentos y documentKey', async () => {
    rows = [
      { ...purchase, id: 'row-1', rowNumber: 2, name: 'Arroz' },
      { ...purchase, id: 'row-2', rowNumber: 3, name: 'Lenteja' },
      { ...purchase, id: 'row-3', rowNumber: 4, name: 'Café', supplier: 'Tostadora', supplierId: 'sup-2' },
      { ...purchase, id: 'row-4', rowNumber: 5, name: 'Sal', supplier: 'Sin registrar', supplierId: null }
    ]
    const existing = { key: 'sup-9:A1', supplierId: 'sup-9', supplierName: 'Otro', docKind: 'POS_TICKET', docPrefix: null, docNumber: 'A1', issueDate: '2026-11-20', dueDate: null }
    render(<StockStep {...stockProps({ job: { ...baseJob, documents: [existing] }, decisionRows: 4 })} />)
    expect(screen.getByRole('radio', { name: 'Falta información (4)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /4\s*Falta información/ })).toBeInTheDocument()
    expect(screen.getAllByText('Falta factura').length).toBeGreaterThan(0)
    // El mensaje del servidor no se repite: la fila ofrece la acción.
    expect(screen.queryByText(invoiceIssue.message)).not.toBeInTheDocument()

    const invoices = within(screen.getByRole('region', { name: 'Facturas de compra' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Completar factura' })[0])
    expect(invoices.getAllByRole('button', { name: 'Guardar factura' })).toHaveLength(1)
    fireEvent.click(invoices.getByRole('button', { name: /Sin registrar/ }))
    expect(invoices.getByText(/necesitan un proveedor/)).toBeInTheDocument()
    fireEvent.click(invoices.getByRole('button', { name: /Sol SAS/ }))

    const save = invoices.getByRole('button', { name: 'Guardar factura' })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Prefijo, Sol SAS'), { target: { value: 'fe' } })
    fireEvent.change(screen.getByLabelText('Número de factura, Sol SAS'), { target: { value: ' 123 ' } })
    // Los demás proveedores siguen montados pero plegados: solo hay una fecha a la vista.
    const issueDates = invoices.getAllByLabelText('Fecha de emisión').filter(input => input.closest('[hidden]') === null)
    expect(issueDates).toHaveLength(1)
    fireEvent.change(issueDates[0], { target: { value: '2026-12-01' } })
    fireEvent.click(save)
    await waitFor(() => expect(setDocuments).toHaveBeenCalledWith('job-1', [
      { key: 'sup-9:A1', supplierId: 'sup-9', docKind: 'POS_TICKET', docPrefix: null, docNumber: 'A1', issueDate: '2026-11-20', dueDate: null },
      { key: 'sup-1:FE123', supplierId: 'sup-1', docKind: 'ELECTRONIC_INVOICE', docPrefix: 'FE', docNumber: '123', issueDate: '2026-12-01', dueDate: null }
    ]))
    await waitFor(() => expect(bulkUpdate).toHaveBeenCalledWith('job-1', { filter: { supplier: 'Sol SAS', stockMode: 'PURCHASE' }, documentKey: 'sup-1:FE123' }))
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
    expect(screen.getByRole('group', { name: 'Validaciones pendientes' })).toHaveTextContent('4 productos con información pendiente')
  })

  it('pide el motivo de la baja y filtra lo que falta', async () => {
    rows = [{ ...baseRow, id: 'row-1', rowNumber: 4, name: 'Leche', kind: 'EXISTING', action: 'UPDATE', matchProductId: 'p-1', stockMode: 'ADJUST', quantityMode: 'SET', state: 'NEEDS_DECISION', currentStock: 10, resultingStock: 4 }]
    render(<StockStep {...stockProps({ decisionRows: 1 })} />)
    const reason = screen.getByLabelText('Motivo de la baja, fila 4')
    expect(reason).toHaveAttribute('aria-invalid', 'true')
    fireEvent.change(reason, { target: { value: ' Producto vencido ' } })
    fireEvent.blur(reason)
    await waitFor(() => expect(updateRows).toHaveBeenCalledWith('job-1', [{ id: 'row-1', adjustReason: 'Producto vencido' }]))
    fireEvent.change(screen.getByLabelText('Cómo contar la cantidad, fila 4'), { target: { value: 'ADD' } })
    await waitFor(() => expect(updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'row-1', quantityMode: 'ADD' }]))

    fireEvent.click(screen.getByRole('radio', { name: 'Falta información (1)' }))
    expect(listRows).toHaveBeenCalledWith({ state: 'NEEDS_DECISION' }, { limit: 50, offset: 0 })
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
    expect(screen.getByText(/1 producto con información pendiente/)).toBeInTheDocument()
  })

  it('resuelve el impuesto solo con permiso fiscal', async () => {
    rows = [{ ...baseRow, id: 'row-1', rowNumber: 5, name: 'Gaseosa', taxCode: 'IVA_99', profit: { ...profit, taxLabel: null, taxRate: null, priceIncludesTax: null }, issues: [{ level: 'WARNING', code: 'TAX_UNKNOWN', field: 'taxCode', message: 'El impuesto IVA_99 no existe.' }] }]
    const view = render(<StockStep {...stockProps()} />)
    expect(screen.getByText('Archivo: IVA_99')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Impuesto, fila 5'), { target: { value: 'IVA_19' } })
    await waitFor(() => expect(updateRows).toHaveBeenCalledWith('job-1', [{ id: 'row-1', taxCode: 'IVA_19' }]))

    canTax = false
    view.rerender(<StockStep {...stockProps()} />)
    expect(screen.queryByLabelText('Impuesto, fila 5')).not.toBeInTheDocument()
    expect(screen.getByText('Se usará el impuesto de la categoría o del comercio.')).toBeInTheDocument()
  })

  it('el impuesto masivo es una acción explícita sobre el filtro', async () => {
    rows = [{ ...baseRow, id: 'row-1', rowNumber: 2, name: 'Arroz', profit }]
    render(<StockStep {...stockProps()} />)
    expect(screen.queryByRole('button', { name: 'Aplicar impuesto' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Filtrar por categoría'), { target: { value: 'Granos' } })
    fireEvent.change(screen.getByLabelText(/Impuesto para los 1 producto del filtro/), { target: { value: 'IVA_19' } })
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar impuesto' }))
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar a 1 producto' }))
    await waitFor(() => expect(bulkUpdate).toHaveBeenCalledWith('job-1', { taxCode: 'IVA_19', filter: { category: 'Granos' } }))
    expect(screen.getByText('Precio con impuesto incluido')).toBeInTheDocument()
  })
})

describe('Paso 5: análisis financiero', () => {
  beforeEach(() => {
    rows = [
      { ...baseRow, id: 'row-1', rowNumber: 2, name: 'Arroz', profit },
      { ...baseRow, id: 'row-2', rowNumber: 3, name: 'Panela', unitCost: null, profit: { ...profit, status: 'UNKNOWN', unitCost: null, valuedUnitCost: null, grossProfitUnit: null, marginPercent: null, investment: null, potentialProfit: null }, issues: [{ level: 'WARNING', code: 'COST_MISSING', field: 'unitCost', message: 'Falta el costo.' }] }
    ]
  })

  it('muestra el consolidado y «No se puede calcular» sin inventar cifras', () => {
    render(<ProfitStep {...props()} />)
    expect(screen.getByText('$120000.00')).toBeInTheDocument()
    expect(screen.getByText('35.5 %')).toBeInTheDocument()
    const unknown = screen.getByRole('button', { name: 'Panela' }).closest('tr')
    if (!unknown) {throw new Error('Sin fila')}
    expect(within(unknown).getAllByText('No se puede calcular')).toHaveLength(3)
    expect(within(unknown).getByText('Falta el costo.')).toBeInTheDocument()
    expect(within(unknown).queryByText(/\$0|^0/)).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Distribución de impuestos' })).getByText('$31932.77')).toBeInTheDocument()
  })

  it('filtra por estado de rentabilidad y abre el detalle del producto', () => {
    render(<ProfitStep {...props()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Pérdida' }))
    expect(listRows).toHaveBeenLastCalledWith({ profitStatus: 'LOSS' }, { limit: 50, offset: 0 })
    fireEvent.click(screen.getByRole('button', { name: 'Arroz' }))
    const detail = within(screen.getByRole('region', { name: 'Detalle de Arroz' }))
    expect(detail.getByText('Utilidad bruta por unidad')).toBeInTheDocument()
    expect(detail.getByText('$300.84')).toBeInTheDocument()
    expect(detail.getByText('14.32 %')).toBeInTheDocument()
    expect(detail.getByRole('img', { name: /Composición del precio/ })).toBeInTheDocument()
    expect(detail.getByText(/sin descuentos, devoluciones ni gastos operativos adicionales/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Panela' }))
    const unknown = within(screen.getByRole('region', { name: 'Detalle de Panela' }))
    expect(unknown.getByText('No se puede calcular')).toBeInTheDocument()
    expect(unknown.queryByRole('img')).not.toBeInTheDocument()
  })

  it('edita o quita el margen objetivo', async () => {
    render(<ProfitStep {...props()} />)
    expect(screen.getByText('30 %')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
    const input = screen.getByLabelText('Margen objetivo en porcentaje')
    fireEvent.change(input, { target: { value: '120' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Escribe un porcentaje entre 0 y 100.')
    expect(setMargin).not.toHaveBeenCalled()
    fireEvent.change(input, { target: { value: '35,5' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(setMargin).toHaveBeenCalledWith('35.5'))
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Quitar objetivo' }))
    await waitFor(() => expect(setMargin).toHaveBeenLastCalledWith(null))
  })

  it('sin margen configurado muestra «Sin objetivo»', () => {
    render(<ProfitStep {...withPending({ targetMarginPercent: null, potentialProfit: null, weightedMarginPercent: null })} />)
    expect(screen.getByText('Sin objetivo')).toBeInTheDocument()
    expect(screen.getAllByText('No se puede calcular').length).toBeGreaterThanOrEqual(2)
  })
})

describe('Paso 6: importar', () => {
  const report = {
    created: 3, updated: 2, skipped: 1, failed: 1, categoriesCreated: 1, supplierLinks: 2, unitsIn: 40, inventoryValue: '120000.00', potentialSale: '200000.00', potentialProfit: '60000.00',
    weightedMarginPercent: '35.50', lossRows: 0, stockMovements: 5, purchasesRegistered: 1, journalEntries: 2, durationMs: 83000, taxDistribution: []
  }

  it('no confirma sin la casilla y envía onlyValid cuando quedan filas con errores', async () => {
    const view = render(<ProcessStep {...props()} />)
    const submit = screen.getByRole('button', { name: 'Importar 5 productos' })
    expect(submit).toBeDisabled()
    fireEvent.click(submit)
    expect(confirmImport).not.toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('Confirmo que revisé la información'))
    fireEvent.click(screen.getByRole('button', { name: 'Importar 5 productos' }))
    await waitFor(() => expect(confirmImport).toHaveBeenCalledWith('job-1', false))

    view.rerender(<ProcessStep {...props({ blockedRows: 2 })} />)
    expect(screen.getByRole('button', { name: 'Importar 5 productos' })).toBeDisabled()
    fireEvent.click(screen.getByLabelText('Importar solo los productos válidos'))
    fireEvent.click(screen.getByRole('button', { name: 'Importar 5 productos' }))
    await waitFor(() => expect(confirmImport).toHaveBeenLastCalledWith('job-1', true))
  })

  it('muestra el avance, permite cancelar lo que falta y avisa al terminar', async () => {
    const running: Job = { ...baseJob, status: 'PROCESSING', totalRows: 300, processedRows: 200 }
    progressState = { progress: { jobId: 'job-1', status: 'PROCESSING', totalRows: 300, processedRows: 225, failedRows: 0 }, job: running, finished: false, percent: 75 }
    const view = render(<ProcessStep {...props({ job: running })} />)
    expect(screen.getByText('225 de 300 registros procesados')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Avance de la importación' })).toHaveAttribute('aria-valuenow', '75')
    expect(screen.getByText(/Si cierras la aplicación, la importación se pausa/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar lo que falta' }))
    expect(screen.getByText(/Lo que ya se importó no se revierte/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sí, cancelar' }))
    await waitFor(() => expect(cancelImport).toHaveBeenCalledWith('job-1'))
    expect(notify).not.toHaveBeenCalled()

    const done: Job = { ...running, status: 'COMPLETED_WITH_ERRORS', processedRows: 300, failedRows: 1, report }
    rows = [{ ...baseRow, id: 'row-9', rowNumber: 9, name: 'Atún', state: 'FAILED', error: 'El código de barras ya existe.' }]
    progressState = { progress: { jobId: 'job-1', status: 'COMPLETED_WITH_ERRORS', totalRows: 300, processedRows: 300, failedRows: 1 }, job: done, finished: true, percent: 100 }
    view.rerender(<ProcessStep {...props({ job: done })} />)
    await waitFor(() => expect(notify).toHaveBeenCalledTimes(1))
    expect(notify.mock.calls[0][0]).toMatchObject({ backgroundColor: 'warning' })
    const summary = within(screen.getByRole('region', { name: 'Reporte de la importación' }))
    expect(summary.getByText('Asientos contables')).toBeInTheDocument()
    expect(summary.getByText('1 min 23 s')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Productos que no se importaron' })).getByText('El código de barras ya existe.')).toBeInTheDocument()
    expect(listRows).toHaveBeenLastCalledWith({ state: 'FAILED' }, { limit: 50, offset: 0 })

    fireEvent.click(screen.getByRole('button', { name: 'Descargar reporte' }))
    fireEvent.click(screen.getByRole('button', { name: 'Descargar productos fallidos' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar fallidos' }))
    fireEvent.click(screen.getByRole('button', { name: 'Nueva importación' }))
    expect(downloadReport).toHaveBeenCalledWith('job-1')
    expect(downloadFailed).toHaveBeenCalledWith('job-1')
    await waitFor(() => expect(retryImport).toHaveBeenCalledWith('job-1'))
    expect(onRestart).toHaveBeenCalled()
  })

  it('sin conexión avisa que continuará al volver y retira el aviso solo', () => {
    const running: Job = { ...baseJob, status: 'PROCESSING', totalRows: 2500 }
    const progress = { jobId: 'job-1', status: 'PROCESSING', totalRows: 2500, processedRows: 0, failedRows: 0 }
    progressState = { progress, job: running, finished: false, percent: 0, disconnected: true } as never
    const view = render(<ProcessStep {...props({ job: running })} />)
    expect(screen.getByText(/continuará al volver la conexión/)).toBeInTheDocument()
    progressState = { progress, job: running, finished: false, percent: 0, disconnected: false } as never
    view.rerender(<ProcessStep {...props({ job: running })} />)
    expect(screen.queryByText(/continuará al volver la conexión/)).not.toBeInTheDocument()
  })

  it('al terminar ofrece ver los productos', () => {
    const done: Job = { ...baseJob, status: 'COMPLETED', processedRows: 6, report: { ...report, failed: 0 } }
    progressState = { progress: null, job: done, finished: true, percent: 100 }
    render(<ProcessStep {...props({ job: done })} />)
    expect(screen.getByRole('link', { name: 'Ver mis productos' })).toHaveAttribute('href', '/products/view?all=true')
  })

  it('abrir un reporte ya terminado no notifica', () => {
    const done: Job = { ...baseJob, status: 'COMPLETED', processedRows: 6, report: { ...report, failed: 0 } }
    progressState = { progress: null, job: done, finished: true, percent: 100 }
    render(<ProcessStep {...props({ job: done })} />)
    expect(screen.getByText('6 de 6 registros procesados')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reintentar fallidos' })).not.toBeInTheDocument()
    expect(notify).not.toHaveBeenCalled()
  })

  it('el historial lista los trabajos con su estado y da acceso al reporte', () => {
    const onOpen = jest.fn()
    history = [
      { ...baseJob, id: 'job-7', status: 'COMPLETED_WITH_ERRORS', fileName: 'noviembre.xlsx', totalRows: 80, processedRows: 80, failedRows: 3 },
      { ...baseJob, id: 'job-8', status: 'PROCESSING', fileName: 'diciembre.csv', totalRows: 40, processedRows: 10 }
    ]
    render(<ImportHistory onOpen={onOpen} />)
    expect(screen.getByText('noviembre.xlsx')).toBeInTheDocument()
    expect(screen.getByText('Completada con errores')).toBeInTheDocument()
    expect(screen.getByText('80 de 80 · 3 con error')).toBeInTheDocument()
    expect(screen.getAllByText('Ana')).toHaveLength(2)
    fireEvent.click(screen.getByTitle('Descargar el reporte de noviembre.xlsx'))
    expect(downloadReport).toHaveBeenCalledWith('job-7')
    fireEvent.click(screen.getByTitle(/^(Ver reporte|Abrir): diciembre\.csv$/))
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'job-8' }))
    expect(screen.getAllByTitle(/Descargar el reporte/)).toHaveLength(1)
  })
})
