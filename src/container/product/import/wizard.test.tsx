import {
  fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import React from 'react'

import { ProductImportWizard } from '.'
import { EMPTY_SNAPSHOT, readSnapshot, writeSnapshot } from './steps'

interface ParsedFile { fileName: string, headers: string[], rows: string[][], rowNumbers: number[], sheetName: string | null, warnings: string[] }
type Mapping = Array<string | null>

const STORAGE_KEY = 'product-import-wizard:store-1:user-1'
const parse = jest.fn()
const draftStart = jest.fn()
const draftReset = jest.fn()
const updateRows = jest.fn()
const bulkUpdate = jest.fn()
const discard = jest.fn()
const listRows = jest.fn()
const downloadTemplate = jest.fn()
let deniedOperations: string[] = []
let counts: Record<string, number> = { BLOCKED: 0, NEEDS_DECISION: 0 }
let jobStatus = 'PENDING'
let missingJob = false

const baseRow = {
  barcode: null, sku: null, category: 'Granos', salePrice: '2500.00', unitCost: '1800.00', quantity: 4, supplier: null, supplierSku: null, taxCode: null,
  stockMode: 'OPENING', quantityMode: 'ADD', updateFields: [], matchProductId: null, matches: [], categoryId: null, createCategory: false, supplierId: null,
  linkSupplier: false, documentKey: null, adjustReason: null, currentStock: null, resultingStock: null, issues: [], profit: null, productId: null, error: null
}
const rows = [
  { ...baseRow, id: 'row-1', rowNumber: 2, name: 'Arroz', kind: 'NEW', state: 'BLOCKED', action: 'CREATE', issues: [{ level: 'ERROR', code: 'PRICE_REQUIRED', field: 'salePrice', message: 'Falta el precio de venta.' }] },
  { ...baseRow, id: 'row-2', rowNumber: 3, name: 'Leche', kind: 'EXISTING', state: 'READY', action: 'UPDATE', matchProductId: 'product-9', currentStock: 12, resultingStock: 16, matches: [{ productId: 'product-9', name: 'Leche entera', sku: null, barcode: '770', reason: 'BARCODE', exact: true, stock: 12, salePrice: '3000.00' }] },
  {
    ...baseRow, id: 'row-3', rowNumber: 4, name: 'Pan', kind: 'AMBIGUOUS', state: 'NEEDS_DECISION', action: 'SKIP',
    matches: [{ productId: 'product-1', name: 'Pan tajado', sku: null, barcode: null, reason: 'NAME', exact: false, stock: 3, salePrice: null }, { productId: 'product-2', name: 'Pan integral', sku: null, barcode: null, reason: 'NAME', exact: false, stock: 0, salePrice: null }]
  }
]
const summary = { totalRows: 3, newRows: 1, existingRows: 1, duplicateRows: 0, ambiguousRows: 1, errorRows: 1, warningRows: 0, decisionRows: 1, skippedRows: 0, toCreate: 2, toUpdate: 1, unitsIn: 12, purchases: 0, unresolvedCategories: [], unresolvedSuppliers: [], investment: '21600.00', potentialSale: '30000.00', potentialProfit: null, weightedMarginPercent: null, lossRows: 0, unknownProfitRows: 0, taxDistribution: [], targetMarginPercent: null }
const parsedFile = (headers: string[]): ParsedFile => ({ fileName: 'productos.csv', headers, rows: [['Arroz', '2500'], ['Leche', '3000']], rowNumbers: [2, 3], sheetName: null, warnings: [] })
const csv = () => new File(['x'], 'productos.csv', { type: 'text/csv' })

jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: (name: string) => !deniedOperations.includes(name), storeId: 'store-1' }) }))
jest.mock('npm-pkg-hook', () => ({
  // Formateador real de fechas (es-CO, DD/MM/YYYY, Bogotá) en lugar de un doble.
  getDateFormatter: () => jest.requireActual<{ getDateFormatter: () => unknown }>('pkg-components/hooks/useDateFormatter').getDateFormatter(),
  PRODUCT_IMPORT_EXTENSIONS: ['.xlsx', '.xls', '.csv'],
  PRODUCT_IMPORT_DRAFT_STATUSES: ['PENDING', 'VALIDATING'],
  PRODUCT_IMPORT_FIELDS: [{ key: 'name', label: 'Nombre', required: true }, { key: 'salePrice', label: 'Precio de venta', required: false }, { key: 'quantity', label: 'Cantidad', required: false }],
  parseProductImportFile: (file: File) => parse(file),
  suggestColumnMapping: (headers: string[]) => ({ mapping: headers.map(header => header === 'Nombre' ? 'name' : header === 'Precio' ? 'salePrice' : null), unknownColumns: [], missingFields: [] }),
  buildImportRows: (parsed: ParsedFile, mapping: Mapping) => parsed.rows.map((cells, index) => ({ rowNumber: parsed.rowNumbers[index], name: cells[mapping.indexOf('name')] })),
  invalidQuantityRows: () => [],
  productImportKey: (parsed: ParsedFile, mapping: Mapping) => `key:${parsed.fileName}:${mapping.join('|')}`,
  useUser: () => [{ id: 'user-1' }],
  useProductImportDraft: () => ({ phase: 'idle', uploading: false, progress: { sent: 0, total: 0, percent: 0 }, error: null, job: null, summary: null, start: draftStart, cancel: jest.fn(), reset: draftReset }),
  useProductImport: (jobId: string | null) => ({
    job: jobId && !missingJob ? { id: jobId, status: jobStatus, fileName: 'productos.csv', totalRows: 3, processedRows: 0, failedRows: 0, summary } : null,
    summary: jobId && !missingJob ? summary : null,
    missing: Boolean(jobId) && missingJob,
    loading: false
  }),
  useProductImportRowCount: (jobId: string | null, filter: { state: string, existingDecision?: string }) => ({ total: jobId ? counts[filter.existingDecision ?? filter.state] ?? 0 : null, loading: false }),
  useProductImportRows: (jobId: string | null, filter: unknown, page: unknown) => {
    listRows(filter, page)
    return { items: jobId ? rows : [], total: jobId ? rows.length : 0, loading: false, errorMessage: null }
  },
  useProductImportMutations: () => ({ updateProductImportRows: updateRows, bulkUpdateProductImportRows: bulkUpdate, discardProductImport: discard, saving: false }),
  PRODUCT_IMPORT_FINAL_STATUSES: ['COMPLETED', 'COMPLETED_WITH_ERRORS', 'CANCELLED', 'FAILED'],
  SUPPLIER_DOC_KIND_LABEL: { ELECTRONIC_INVOICE: 'Factura electrónica' },
  useCategoriesProduct: () => [[], {}],
  useThirdParties: () => ({ items: [], total: 0, loading: false }),
  useThirdPartyMutations: () => ({ createThirdParty: jest.fn(), saving: false }),
  useTaxCategories: () => ({ categories: [] }),
  useProductImportFiles: () => ({ downloading: null, error: null, downloadReport: jest.fn(), downloadFailedRows: jest.fn() }),
  useProductImportProgress: () => ({ progress: null, job: null, finished: false, percent: 0 }),
  useProductImports: () => ({ items: [{ id: 'job-7', status: 'COMPLETED', fileName: 'anterior.xlsx', totalRows: 8, processedRows: 8, failedRows: 0, createdByName: 'Ana', createdAt: '2026-12-01T10:00:00Z' }], total: 1, loading: false, errorMessage: null }),
  useProductImportTemplate: () => ({ download: downloadTemplate, downloading: null, loading: false, error: null })
}))
jest.mock('pkg-components', () => jest.requireActual<{ pkgComponentsMock: object }>('./testMocks').pkgComponentsMock)
jest.mock('../tax/ProductTaxSection', () => ({ canManageProductTax: () => false }))
jest.mock('../../suppliers/SupplierDialog', () => ({ SupplierDialog: () => null }))
jest.mock('../../suppliers/form', () => ({ toInput: (values: unknown) => values, toFlags: () => ({}) }))

const chooseFile = async (headers: string[] = ['Nombre', 'Precio']) => {
  parse.mockResolvedValue(parsedFile(headers))
  fireEvent.change(screen.getByLabelText('Elegir archivo de productos'), { target: { files: [csv()] } })
  await screen.findByText('productos.csv')
}
const openReview = () => {
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ jobId: 'job-1', idempotencyKey: 'key', step: 1, fileName: 'productos.csv', rowCount: 3, headers: ['Nombre', 'Precio'], preview: [['Arroz', '2500']], mapping: ['name', 'salePrice'] }))
  return render(<ProductImportWizard />)
}
const tab = (name: RegExp) => within(screen.getByRole('navigation', { name: 'Pasos de la importación' })).getByRole('button', { name })

beforeEach(() => {
  jest.clearAllMocks()
  sessionStorage.clear()
  deniedOperations = []
  counts = { BLOCKED: 0, NEEDS_DECISION: 0 }
  jobStatus = 'PENDING'
  missingJob = false
  draftStart.mockResolvedValue({ id: 'job-1', status: 'PENDING', summary })
  updateRows.mockResolvedValue({ success: true, message: null })
  bulkUpdate.mockResolvedValue({ success: true, message: null })
  discard.mockResolvedValue({ success: true, message: null })
})

describe('Asistente de importación: archivo', () => {
  it('no avanza sin archivo ni sin «Nombre» asociado', async () => {
    render(<ProductImportWizard />)
    expect(screen.getByRole('button', { name: 'Cargar y revisar' })).toBeDisabled()
    expect(screen.getByText('Elige un archivo para continuar.')).toBeInTheDocument()
    fireEvent.click(tab(/Revisar productos/))
    expect(screen.getByText('Primero carga un archivo.')).toBeInTheDocument()
    expect(tab(/Importar archivo/)).toHaveAttribute('aria-current', 'step')

    await chooseFile(['Col A', 'Precio'])
    expect(screen.getByRole('button', { name: 'Cargar y revisar' })).toBeDisabled()
    expect(screen.getByText('Indica qué columna tiene el nombre del producto para continuar.')).toBeInTheDocument()
    expect(screen.getByLabelText('Campo del sistema para la columna Col A')).toHaveValue('none')
    expect(screen.getByText('No se importa')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Campo del sistema para la columna Col A'), { target: { value: 'name' } })
    expect(screen.getByRole('button', { name: 'Cargar y revisar' })).toBeEnabled()
    expect(draftStart).not.toHaveBeenCalled()
  })

  it('avisa si ese archivo ya se importó y no lo dice de un archivo nuevo', async () => {
    const first = render(<ProductImportWizard />)
    await chooseFile()
    expect(screen.queryByText(/Ya importaste un archivo con este nombre/)).toBeNull()
    first.unmount()
    render(<ProductImportWizard />)
    parse.mockResolvedValue({ ...parsedFile(['Nombre', 'Precio']), fileName: 'anterior.xlsx' })
    fireEvent.change(screen.getByLabelText('Elegir archivo de productos'), { target: { files: [new File(['x'], 'anterior.xlsx')] } })
    expect(await screen.findByText(/Ya importaste un archivo con este nombre el .*sus cantidades volverían a entrar al inventario/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cargar y revisar' })).toBeEnabled()
  })

  it('un campo del sistema solo recibe una columna', async () => {
    render(<ProductImportWizard />)
    await chooseFile(['Nombre', 'Precio'])
    fireEvent.change(screen.getByLabelText('Campo del sistema para la columna Precio'), { target: { value: 'name' } })
    expect(screen.getByLabelText('Campo del sistema para la columna Nombre')).toHaveValue('none')
    expect(screen.getByLabelText('Campo del sistema para la columna Precio')).toHaveValue('name')
  })

  it('muestra los errores del archivo y permite elegir otro', async () => {
    render(<ProductImportWizard />)
    parse.mockRejectedValue(new Error('El archivo pesa más de 10 MB. Divídelo en archivos más pequeños.'))
    fireEvent.change(screen.getByLabelText('Elegir archivo de productos'), { target: { files: [csv()] } })
    expect(await screen.findByRole('alert')).toHaveTextContent('El archivo pesa más de 10 MB')
    expect(screen.getByRole('button', { name: 'Cargar y revisar' })).toBeDisabled()
    await chooseFile()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('descarga la plantilla en Excel o CSV', () => {
    render(<ProductImportWizard />)
    fireEvent.click(screen.getByRole('button', { name: 'Plantilla Excel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Plantilla CSV' }))
    expect(downloadTemplate.mock.calls).toEqual([['XLSX'], ['CSV']])
  })

  it('sube, valida y pasa a revisar; quitar el archivo descarta el borrador', async () => {
    render(<ProductImportWizard />)
    await chooseFile()
    fireEvent.click(screen.getByRole('button', { name: 'Cargar y revisar' }))
    await waitFor(() => expect(draftStart).toHaveBeenCalledWith({
      idempotencyKey: 'key:productos.csv:name|salePrice',
      fileName: 'productos.csv',
      rows: [{ rowNumber: 2, name: 'Arroz' }, { rowNumber: 3, name: 'Leche' }],
      replaceJobId: null
    }))
    expect(await screen.findByRole('radio', { name: /Nuevos/ })).toBeInTheDocument()
    expect(tab(/Revisar productos/)).toHaveAttribute('aria-current', 'step')
    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '{}')).toMatchObject({ jobId: 'job-1', step: 1, idempotencyKey: 'key:productos.csv:name|salePrice', mapping: ['name', 'salePrice'] })

    // Mismo archivo y misma asociación: volver al paso 1 y continuar no lo sube otra vez.
    fireEvent.click(tab(/Importar archivo/))
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(draftStart).toHaveBeenCalledTimes(1)

    fireEvent.click(tab(/Importar archivo/))
    fireEvent.click(screen.getByRole('button', { name: 'Quitar archivo' }))
    expect(discard).toHaveBeenCalledWith('job-1')
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(screen.getByRole('button', { name: 'Cargar y revisar' })).toBeDisabled()
  })

  it('si la carga falla se queda en el paso 1 sin guardar un borrador', async () => {
    draftStart.mockResolvedValue(null)
    render(<ProductImportWizard />)
    await chooseFile()
    fireEvent.click(screen.getByRole('button', { name: 'Cargar y revisar' }))
    await waitFor(() => expect(draftStart).toHaveBeenCalled())
    expect(tab(/Importar archivo/)).toHaveAttribute('aria-current', 'step')
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('sin permiso para importar no permite elegir archivo', () => {
    deniedOperations = ['createProductImport']
    render(<ProductImportWizard />)
    expect(screen.getByLabelText('Elegir archivo de productos')).toBeDisabled()
    expect(screen.getByText('No tienes permiso para importar productos.')).toBeInTheDocument()
  })
})

describe('Asistente de importación: revisar', () => {
  it('las tarjetas filtran en el servidor y la búsqueda espera antes de consultar', async () => {
    openReview()
    expect(listRows).toHaveBeenLastCalledWith({}, { limit: 50, offset: 0 })
    fireEvent.click(screen.getByRole('radio', { name: /Con errores/ }))
    expect(screen.getByRole('radio', { name: /Con errores/ })).toHaveAttribute('aria-checked', 'true')
    expect(listRows).toHaveBeenLastCalledWith({ issueLevel: 'ERROR' }, { limit: 50, offset: 0 })
    fireEvent.click(screen.getByRole('radio', { name: /Por decidir/ }))
    expect(listRows).toHaveBeenLastCalledWith({ state: 'NEEDS_DECISION' }, { limit: 50, offset: 0 })

    fireEvent.change(screen.getByLabelText('Buscar por nombre o código'), { target: { value: ' arroz ' } })
    expect(listRows).not.toHaveBeenCalledWith(expect.objectContaining({ search: 'arroz' }), expect.anything())
    await waitFor(() => expect(listRows).toHaveBeenLastCalledWith({ state: 'NEEDS_DECISION', search: 'arroz' }, { limit: 50, offset: 0 }))
  })

  it('al cambiar de paso el foco va al título del paso nuevo; al abrir no se roba', () => {
    counts = { BLOCKED: 0, NEEDS_DECISION: 0 }
    openReview()
    expect(screen.getByText('Revisar productos', { selector: '[tabindex="-1"]' })).not.toHaveFocus()
    fireEvent.click(tab(/Importar archivo/))
    expect(document.activeElement).toHaveTextContent('Paso 1 de 6: Importar archivo')
  })

  it('una recarga conserva las doce columnas de la plantilla, incluidas las de compra', () => {
    const mapping = ['name', 'purchaseTaxCode', 'costIncludesTax']
    writeSnapshot('store-1:user-1', { ...EMPTY_SNAPSHOT, jobId: 'job-1', fileName: 'a.csv', headers: ['a', 'b', 'c'], mapping: mapping as never })
    expect(readSnapshot('store-1:user-1').mapping).toEqual(mapping)
  })

  it('editar una celda envía el patch de esa fila', async () => {
    openReview()
    const name = screen.getByLabelText('Nombre, fila 2')
    fireEvent.change(name, { target: { value: ' Arroz integral ' } })
    fireEvent.blur(name)
    await waitFor(() => expect(updateRows).toHaveBeenCalledWith('job-1', [{ id: 'row-1', name: 'Arroz integral' }]))
    expect(await screen.findByText('Cambio guardado.')).toBeInTheDocument()
    // El problema se marca en la celda y en una sola línea del estado, sin párrafos en la fila.
    expect(screen.getByRole('button', { name: /^Precio, fila 2: \$ .+\. Falta el precio de venta\.$/ })).toBeInTheDocument()
    expect(screen.getByText('Falta el precio de venta.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Corregir' }))
    expect(screen.getByLabelText('Precio, fila 2')).toHaveAttribute('aria-invalid', 'true')

    fireEvent.click(screen.getByRole('button', { name: /^Cantidad, fila 2: / }))
    const quantity = screen.getByLabelText('Cantidad, fila 2')
    fireEvent.change(quantity, { target: { value: '2,5' } })
    fireEvent.keyDown(quantity, { key: 'Enter' })
    expect(await screen.findByText('Escribe un número entero.')).toBeInTheDocument()
    fireEvent.change(quantity, { target: { value: '7' } })
    fireEvent.keyDown(quantity, { key: 'Enter' })
    await waitFor(() => expect(updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'row-1', quantity: 7 }]))
    expect(updateRows).toHaveBeenCalledTimes(2)

    // Vaciar una celda pide dejar el campo sin valor; no envía texto vacío.
    fireEvent.click(screen.getByRole('button', { name: /^Costo, fila 2: / }))
    const cost = screen.getByLabelText('Costo, fila 2')
    fireEvent.change(cost, { target: { value: '' } })
    fireEvent.blur(cost)
    await waitFor(() => expect(updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'row-1', clearFields: ['unitCost'] }]))
    fireEvent.click(screen.getByRole('button', { name: /^Cantidad, fila 2: / }))
    fireEvent.change(screen.getByLabelText('Cantidad, fila 2'), { target: { value: '' } })
    fireEvent.keyDown(screen.getByLabelText('Cantidad, fila 2'), { key: 'Enter' })
    await waitFor(() => expect(updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'row-1', clearFields: ['quantity'] }]))
  })

  it('una celda sin cambios no envía nada y un fallo se informa', async () => {
    openReview()
    const name = screen.getByLabelText('Nombre, fila 3')
    fireEvent.blur(name)
    expect(updateRows).not.toHaveBeenCalled()
    updateRows.mockResolvedValue({ success: false, message: 'El nombre es obligatorio.' })
    fireEvent.change(name, { target: { value: 'Leche deslactosada' } })
    fireEvent.blur(name)
    expect(await screen.findByText('El nombre es obligatorio.')).toBeInTheDocument()
  })

  it('decide qué hacer con existentes y con coincidencias dudosas', async () => {
    openReview()
    fireEvent.change(screen.getByLabelText('Qué hacer, fila 3'), { target: { value: 'purchase' } })
    await waitFor(() => expect(updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'row-2', action: 'UPDATE', stockMode: 'PURCHASE' }]))
    fireEvent.change(screen.getByLabelText('Qué hacer, fila 3'), { target: { value: 'data' } })
    await waitFor(() => expect(updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'row-2', action: 'UPDATE', stockMode: 'NONE' }]))
    // Las opciones avanzadas del existente están en el detalle de la fila.
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalle, fila 3' }))
    fireEvent.click(screen.getByLabelText('Precio'))
    await waitFor(() => expect(updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'row-2', updateFields: ['SALE_PRICE'] }]))
    fireEvent.change(screen.getByLabelText('Qué hacer, fila 3'), { target: { value: 'set' } })
    await waitFor(() => expect(updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'row-2', action: 'UPDATE', quantityMode: 'SET' }]))

    fireEvent.change(screen.getByLabelText('¿Cuál producto es?, fila 4'), { target: { value: 'product-2' } })
    await waitFor(() => expect(updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'row-3', action: 'UPDATE', matchProductId: 'product-2' }]))
    fireEvent.change(screen.getByLabelText('¿Cuál producto es?, fila 4'), { target: { value: 'new-product' } })
    await waitFor(() => expect(updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'row-3', action: 'CREATE' }]))
  })

  it('la acción masiva se confirma y envía el patch con el filtro activo', async () => {
    openReview()
    expect(screen.queryByRole('group', { name: 'Acciones para las filas del filtro' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /Existentes/ }))
    const bulk = screen.getByRole('group', { name: 'Acciones para las filas del filtro' })
    fireEvent.click(within(bulk).getByRole('button', { name: 'Registrar compra' }))
    expect(bulkUpdate).not.toHaveBeenCalled()
    fireEvent.click(within(bulk).getByRole('button', { name: 'Aplicar' }))
    await waitFor(() => expect(bulkUpdate).toHaveBeenCalledWith('job-1', { action: 'UPDATE', stockMode: 'PURCHASE', filter: { kind: 'EXISTING' } }))

    fireEvent.click(within(bulk).getByRole('button', { name: 'Omitir' }))
    fireEvent.click(within(bulk).getByRole('button', { name: 'Cancelar' }))
    expect(bulkUpdate).toHaveBeenCalledTimes(1)
  })

  it('productos que ya existen: no avanza sin responder y una respuesta se aplica a todos', async () => {
    counts = { BLOCKED: 0, NEEDS_DECISION: 0, ANY: 3, STOCK: 3, PRICE: 2 }
    openReview()
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
    expect(screen.getByText('Para continuar elige qué hacer con 3 productos que ya existen')).toBeInTheDocument()
    const panel = screen.getByRole('region', { name: '3 productos ya están en tu catálogo' })
    const apply = within(panel).getByRole('button', { name: 'Aplicar a 3 productos' })
    fireEvent.click(within(panel).getByRole('radio', { name: 'Es el total que tengo' }))
    expect(apply).toBeDisabled()
    fireEvent.click(within(panel).getByRole('radio', { name: 'Usar los precios del archivo' }))
    fireEvent.click(apply)
    await waitFor(() => expect(bulkUpdate.mock.calls).toEqual([
      ['job-1', { filter: { existingDecision: 'STOCK' }, quantityMode: 'SET', adjustReason: 'Conteo de inventario' }],
      ['job-1', { filter: { existingDecision: 'PRICE' }, updateFields: ['SALE_PRICE'] }]
    ]))
  })

  it('si falla la primera respuesta no envía la segunda y lo informa', async () => {
    counts = { BLOCKED: 0, NEEDS_DECISION: 0, ANY: 1, STOCK: 1, PRICE: 1 }
    bulkUpdate.mockResolvedValue({ success: false, message: 'Sin conexión' })
    openReview()
    fireEvent.click(screen.getByRole('radio', { name: 'No cambiar existencias' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Conservar los actuales' }))
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar a 1 producto' }))
    expect(await screen.findByText('Sin conexión')).toBeInTheDocument()
    expect(bulkUpdate.mock.calls).toEqual([['job-1', { filter: { existingDecision: 'STOCK' }, stockMode: 'NONE' }]])
  })

  it('las coincidencias dudosas se resuelven todas a la vez', async () => {
    counts = { BLOCKED: 0, NEEDS_DECISION: 2 }
    openReview()
    fireEvent.click(screen.getByRole('button', { name: 'Son los mismos productos' }))
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
    await waitFor(() => expect(bulkUpdate).toHaveBeenCalledWith('job-1', { useSuggestedMatch: true, filter: { kind: 'AMBIGUOUS', state: 'NEEDS_DECISION' } }))
  })

  it('no avanza con filas bloqueadas o por decidir hasta corregirlas u omitirlas', async () => {
    counts = { BLOCKED: 2, NEEDS_DECISION: 1 }
    const view = openReview()
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled()
    expect(screen.getByText('3 productos necesitan revisión')).toBeInTheDocument()
    expect(screen.getByText('Para continuar corrige u omite 2 productos con errores y decide 1 coincidencia')).toBeInTheDocument()
    fireEvent.click(tab(/Categorías y proveedores/))
    expect(screen.getByText('Antes de continuar corrige u omite los productos con errores y responde lo que falta decidir en el paso 2.')).toBeInTheDocument()
    expect(tab(/Revisar productos/)).toHaveAttribute('aria-current', 'step')

    fireEvent.click(screen.getByRole('button', { name: 'Omitir 2 con errores' }))
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
    await waitFor(() => expect(bulkUpdate).toHaveBeenCalledWith('job-1', { action: 'SKIP', filter: { state: 'BLOCKED' } }))

    counts = { BLOCKED: 0, NEEDS_DECISION: 0 }
    view.rerender(<ProductImportWizard />)
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(tab(/Categorías y proveedores/)).toHaveAttribute('aria-current', 'step')
    expect(screen.getByText('No hay nada por resolver')).toBeInTheDocument()
  })

  it('sin permiso de edición las celdas y decisiones quedan bloqueadas', () => {
    deniedOperations = ['updateProductImportRows']
    openReview()
    expect(screen.getByLabelText('Nombre, fila 2')).toBeDisabled()
    expect(screen.getByLabelText('Qué hacer, fila 3')).toBeDisabled()
  })
})

describe('Asistente de importación: reanudar', () => {
  it('restaura borrador, paso y asociación tras desmontar y volver a montar', async () => {
    const first = render(<ProductImportWizard />)
    await chooseFile()
    fireEvent.click(screen.getByRole('button', { name: 'Cargar y revisar' }))
    await screen.findByRole('radio', { name: /Nuevos/ })
    first.unmount()

    render(<ProductImportWizard />)
    expect(tab(/Revisar productos/)).toHaveAttribute('aria-current', 'step')
    expect(screen.getByLabelText('Nombre, fila 2')).toHaveValue('Arroz')
    fireEvent.click(tab(/Importar archivo/))
    expect(screen.getByText('productos.csv')).toBeInTheDocument()
    expect(screen.getByText(/ya cargado en esta importación/)).toBeInTheDocument()
    // Tras la carga la asociación es de solo lectura: se muestra como texto, no como selector.
    expect(screen.getByLabelText('Campo del sistema para la columna Nombre')).toHaveTextContent('Nombre (obligatorio)')
    expect(screen.queryByRole('combobox', { name: 'Campo del sistema para la columna Nombre' })).toBeNull()
    expect(parse).toHaveBeenCalledTimes(1)
  })

  it('no hereda el borrador de otro usuario ni datos dañados', () => {
    sessionStorage.setItem('product-import-wizard:store-1:user-2', JSON.stringify({ jobId: 'job-9', step: 1, headers: ['Nombre'], mapping: ['name'] }))
    sessionStorage.setItem(STORAGE_KEY, '{"jobId":5')
    render(<ProductImportWizard />)
    expect(tab(/Importar archivo/)).toHaveAttribute('aria-current', 'step')
    expect(screen.getByRole('button', { name: 'Cargar y revisar' })).toBeDisabled()
  })

  it('si el borrador ya no existe vuelve a empezar y avisa', async () => {
    missingJob = true
    openReview()
    expect(await screen.findByText(/ya no está disponible/)).toBeInTheDocument()
    expect(tab(/Importar archivo/)).toHaveAttribute('aria-current', 'step')
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('una importación ya confirmada abre en el último paso', async () => {
    jobStatus = 'PROCESSING'
    openReview()
    await waitFor(() => expect(tab(/^06/)).toHaveAttribute('aria-current', 'step'))
    expect(screen.getAllByText(/0 de 3 registros procesados/).length).toBeGreaterThan(0)
    fireEvent.click(tab(/Revisar productos/))
    expect(screen.getByText('Esta importación ya se confirmó.')).toBeInTheDocument()
  })

  it('el historial lista importaciones anteriores y abre su reporte en el último paso', async () => {
    jobStatus = 'COMPLETED'
    render(<ProductImportWizard />)
    fireEvent.click(screen.getByRole('button', { name: 'Importaciones anteriores' }))
    const history = screen.getByRole('region', { name: 'Importaciones anteriores' })
    expect(within(history).getByText('anterior.xlsx')).toBeInTheDocument()
    expect(within(history).getByText('Ana')).toBeInTheDocument()
    expect(within(history).getByText('Completada')).toBeInTheDocument()
    fireEvent.click(within(history).getByRole('button', { name: 'Ver reporte' }))
    await waitFor(() => expect(tab(/^06/)).toHaveAttribute('aria-current', 'step'))
    expect(JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '{}')).toMatchObject({ jobId: 'job-7', step: 5 })
  })
})
