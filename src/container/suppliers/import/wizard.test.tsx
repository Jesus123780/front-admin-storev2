import {
  act, fireEvent, render, screen, waitFor, within
} from '@testing-library/react'
import React from 'react'

import { SupplierImportWizard } from '.'

const FIELDS = ['docType', 'docNumber', 'dv', 'name', 'tradeName', 'kind', 'email', 'phone', 'address', 'municipality', 'department', 'contactName', 'paymentTermDays', 'notes', 'vatResponsible', 'incResponsible', 'largeTaxpayer', 'selfWithholder', 'simpleRegime', 'invoicingObligation']
const STORAGE_KEY = 'supplier-import-wizard:store-1:user-1'
const mockParse = jest.fn()
const mockStart = jest.fn()
const mockApi = { updateRows: jest.fn(), bulkUpdate: jest.fn(), confirm: jest.fn(), cancel: jest.fn(), retry: jest.fn(), discard: jest.fn(), saving: false }
const mockNotify = jest.fn()
let mockJob: Record<string, unknown> | null = null
let mockRows: Array<Record<string, unknown>> = []
let mockProgress: Record<string, unknown> = {}
let mockDenied: string[] = []
let mockCompact = false
const mockFilters: unknown[] = []
const mockOffsets: unknown[] = []
/** Estado de la consulta de filas para un filtro concreto (cargando, con error…). */
let mockPageOf: (filter: { kind?: string | null, state?: string | null }) => Record<string, unknown> = () => ({})

const EMPTY_SUMMARY = { totalRows: 0, newRows: 0, existingRows: 0, archivedRows: 0, customerRows: 0, duplicateRows: 0, errorRows: 0, decisionRows: 0, skippedRows: 0, toCreate: 0, toUpdate: 0, vatPendingRows: 0, unresolvedMunicipalities: [] }
const jobOf = (values: Record<string, unknown> = {}, summary: Record<string, unknown> = {}) => ({ id: 'job-1', status: 'PENDING', fileName: 'p.xlsx', totalRows: 3, processedRows: 0, failedRows: 0, confirmedAt: null, report: null, error: null, summary: { ...EMPTY_SUMMARY, ...summary }, ...values })
const rowOf = (values: Record<string, unknown>, cells: Record<string, string> = {}) => ({
  id: 'r1', rowNumber: 2, kind: 'NEW', state: 'READY', action: 'CREATE', document: 'NIT 900373115-3', personKind: 'JURIDICA', match: null, changes: [], issues: [], municipalityLabel: null, municipalityPending: null, municipalityOptions: [], thirdPartyId: null, error: null,
  cells: { ...Object.fromEntries(FIELDS.map(field => [field, null])), docNumber: '900373115', name: 'Uno SAS', ...cells }, ...values
})

jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ storeId: 'store-1', canOperation: (name: string) => !mockDenied.includes(name) }) }))
jest.mock('../../../context/Context', () => { const value = { sendNotification: (...args: unknown[]) => mockNotify(...args) }; return { Context: jest.requireActual<typeof React>('react').createContext(value) } })
jest.mock('../components/MunicipalityField', () => ({ MunicipalityField: ({ title, onChange }: { title: string, onChange: (code: string) => void }) => <button type='button' onClick={() => onChange('63001')}>{title}</button> }))
jest.mock('pkg-components', () => jest.requireActual<{ pkgComponentsMock: object }>('../../product/import/testMocks').pkgComponentsMock)
jest.mock('npm-pkg-hook', () => ({
  getDateFormatter: () => ({ formatDateTime: (value: string) => value }),
  SUPPLIER_IMPORT_EXTENSIONS: ['.xlsx', '.csv'],
  SUPPLIER_IMPORT_FIELDS: ['docType', 'docNumber', 'dv', 'name', 'tradeName', 'kind', 'email', 'phone', 'address', 'municipality', 'department', 'contactName', 'paymentTermDays', 'notes', 'vatResponsible', 'incResponsible', 'largeTaxpayer', 'selfWithholder', 'simpleRegime', 'invoicingObligation']
    .map(key => ({ key, label: key, required: key === 'docNumber' || key === 'name' })),
  SUPPLIER_IMPORT_SHARED_FIELDS: ['name', 'phone'],
  THIRD_PARTY_DOC_TYPES: ['NIT', 'CC', 'NIT_EXT'].map(value => ({ value, label: value })),
  useMunicipalitySearch: () => ({ municipalities: [], loading: false, error: null }),
  SUPPLIER_IMPORT_DRAFT_STATUSES: ['PENDING', 'VALIDATING'],
  SUPPLIER_IMPORT_FINAL_STATUSES: ['COMPLETED', 'COMPLETED_WITH_ERRORS', 'CANCELLED', 'FAILED'],
  parseSupplierImportFile: (file: File) => mockParse(file),
  suggestSupplierColumns: (headers: string[]) => headers.map(header => ({ NIT: 'docNumber', Nombre: 'name' })[header] ?? null),
  buildSupplierImportRows: (parsed: { rows: string[][] }) => parsed.rows.map((cells, index) => ({ rowNumber: index + 2, docNumber: cells[0] })),
  supplierImportKey: (_parsed: unknown, mapping: unknown[]) => `key-${mapping.join('|')}`,
  useSupplierImport: (jobId: string | null) => ({ job: jobId ? mockJob : null, missing: Boolean(jobId) && !mockJob, errorMessage: null, refetch: jest.fn() }),
  useSupplierImportDraft: () => ({ start: mockStart, cancel: jest.fn(), reset: mockReset, phase: 'idle', uploading: false, progress: { sent: 0, total: 0, percent: 0 }, error: null }),
  useSupplierImportMutations: () => mockApi,
  useSupplierImportFiles: () => ({ downloading: null, error: null, downloadTemplate: jest.fn(), downloadReport: jest.fn(), downloadFailedRows: jest.fn() }),
  useSupplierImportRows: (jobId: string | null, filter: { kind?: string | null, state?: string | null }, page: { limit: number, offset?: number }) => {
    if (jobId) {
      mockFilters.push(filter)
      if (page.limit > 1) {mockOffsets.push(page.offset)}
    }
    const { kind, state } = filter
    const items = jobId ? mockRows.filter(row => (!kind || row.kind === kind) && (!state || row.state === state)) : []
    return { items, total: items.length, loading: false, errorMessage: null, ...mockPageOf(filter) }
  },
  useCompactWidth: () => [{ current: null }, mockCompact],
  useSupplierImports: () => ({ items: [{ id: 'job-9', status: 'COMPLETED', fileName: 'viejo.xlsx', totalRows: 5, processedRows: 5, failedRows: 0, createdAt: '2026-12-01', createdByName: 'Ana', confirmedAt: 'x' }], total: 1, loading: false, errorMessage: null }),
  useSupplierImportProgress: (jobId: string | null) => jobId ? { progress: null, job: null, finished: false, disconnected: false, percent: 0, ...mockProgress } : { progress: null, job: null, finished: false, disconnected: false, percent: 0 }
}))
const mockReset = jest.fn()

const open = (step = 0) => {
  if (mockJob) {window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ jobId: 'job-1', idempotencyKey: 'k', fileName: 'p.xlsx', step }))}
  const onClose = jest.fn()
  return { onClose, ...render(<SupplierImportWizard userId='user-1' onClose={onClose} />) }
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const click = async (name: string | RegExp) => { await act(async () => { fireEvent.click(button(name)) }) }

beforeEach(() => {
  jest.clearAllMocks()
  window.sessionStorage.clear()
  mockJob = null; mockRows = []; mockProgress = {}; mockDenied = []; mockCompact = false; mockFilters.length = 0; mockOffsets.length = 0; mockPageOf = () => ({}); mockApi.saving = false
  for (const name of ['updateRows', 'bulkUpdate', 'confirm', 'cancel', 'retry', 'discard'] as const) {mockApi[name].mockResolvedValue({ success: true })}
})

describe('paso 1', () => {
  const choose = async (headers: string[]) => {
    mockParse.mockResolvedValue({ fileName: 'p.xlsx', headers, rows: [['900373115', 'Uno']], rowNumbers: [2], sheetName: null, warnings: ['Hay una columna sin nombre.'] })
    await act(async () => { fireEvent.change(screen.getByLabelText('Elegir archivo de proveedores'), { target: { files: [new File(['x'], 'p.xlsx')] } }) })
  }
  it('no deja seguir hasta que el documento y el nombre tengan columna; al subir pasa a revisar', async () => {
    open()
    await choose(['NIT', 'Cliente'])
    expect(button('Cargar y revisar')).toBeDisabled()
    expect(screen.getByText('Indica qué columna tiene: name.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Dato del proveedor para la columna Cliente'), { target: { value: 'name' } })
    mockStart.mockImplementation(async () => { mockJob = jobOf({}, { totalRows: 1, newRows: 1, toCreate: 1 }); return mockJob })
    await click('Cargar y revisar')
    expect(mockStart).toHaveBeenCalledWith({ idempotencyKey: 'key-docNumber|name', fileName: 'p.xlsx', rows: [{ rowNumber: 2, docNumber: '900373115' }], replaceJobId: null })
    expect(screen.getByText('Revisar proveedores', { selector: '[tabindex="-1"]' })).toHaveFocus()
    // Volver y continuar no lo sube otra vez.
    await click('Atrás')
    await click('Continuar')
    expect(mockStart).toHaveBeenCalledTimes(1)
  })
  it('un archivo ilegible y la falta de permiso se explican', async () => {
    mockDenied = ['createSupplierImport']
    const view = open()
    expect(screen.getByText('No tienes permiso para importar proveedores.')).toBeInTheDocument()
    view.unmount()
    mockDenied = []
    open()
    mockParse.mockRejectedValue(new Error('El archivo está vacío.'))
    await act(async () => { fireEvent.change(screen.getByLabelText('Elegir archivo de proveedores'), { target: { files: [new File([''], 'p.xlsx')] } }) })
    expect(screen.getByRole('alert')).toHaveTextContent('El archivo está vacío.')
  })
})

describe('paso 2', () => {
  it('las preguntas se responden para todas las filas del caso', async () => {
    mockJob = jobOf({}, { totalRows: 9, existingRows: 2, archivedRows: 1, customerRows: 1, vatPendingRows: 3, skippedRows: 1, toCreate: 1, unresolvedMunicipalities: [{ name: 'Armenia', rows: 2 }] })
    mockRows = [rowOf({ kind: 'EXISTING', state: 'SKIPPED', action: 'SKIP' })]
    open(1)
    await click('Sí, son responsables')
    await click('Actualizarlos')
    await click('Restaurarlo')
    await click('También es proveedor')
    await click('Elige el municipio')
    await click('Dejarlo vacío')
    expect(mockApi.bulkUpdate.mock.calls.map(([, filter, change]) => [filter, change])).toEqual([
      [{ vatPending: true }, { cells: [{ field: 'vatResponsible', value: 'Sí' }] }],
      [{ kind: 'EXISTING' }, { action: 'UPDATE' }],
      [{ kind: 'ARCHIVED' }, { action: 'UPDATE' }],
      [{ kind: 'CUSTOMER_ONLY' }, { action: 'UPDATE' }],
      [{ municipality: 'Armenia' }, { municipalityCode: '63001' }],
      [{ municipality: 'Armenia' }, { cells: [{ field: 'municipality', value: '' }] }]
    ])
  })
  it('corregir una fila envía solo lo que cambió y se queda abierta si el servidor la rechaza', async () => {
    mockJob = jobOf({}, { totalRows: 1, newRows: 1, errorRows: 1, toCreate: 0 })
    mockRows = [rowOf({ state: 'BLOCKED', issues: [{ level: 'ERROR', code: 'E', field: 'email', message: 'El correo no es válido.' }] }, { email: 'mal' })]
    open(1)
    expect(button('Continuar')).toBeDisabled()
    await click(/^Corregir/)
    const form = screen.getByRole('form', { name: 'Corregir la fila 2' })
    const email = within(form).getByLabelText(/^email/)
    expect(email).toHaveFocus()
    expect(email).toBeInvalid()
    fireEvent.change(email, { target: { value: ' bien@x.co ' } })
    mockApi.updateRows.mockResolvedValueOnce({ success: false, message: 'Sin conexión' })
    await click('Guardar cambios')
    expect(mockApi.updateRows).toHaveBeenCalledWith('job-1', [{ id: 'r1', cells: [{ field: 'email', value: 'bien@x.co' }] }])
    expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión')
    await click('Guardar cambios')
    await waitFor(() => { expect(screen.queryByRole('form')).toBeNull() })
  })
  it('los datos de respuesta cerrada se eligen de una lista y el error cambia al corregir', async () => {
    mockJob = jobOf({}, { totalRows: 1, existingRows: 1, errorRows: 1, toCreate: 0 })
    mockRows = [rowOf({
      state: 'BLOCKED', document: 'CC 1047214581', personKind: 'JURIDICA', issues: [{ level: 'ERROR', code: 'THIRD_PARTY_KIND_INVALID', field: 'kind', message: 'Una persona jurídica se identifica con NIT.' }]
    }, { docType: 'cédula', docNumber: '1047214581', name: 'Pedro', kind: 'Jurídica', vatResponsible: 'si', department: 'Risaralda' })]
    open(1)
    await click(/^Corregir/)
    const form = within(screen.getByRole('form'))
    const kind = form.getByRole('combobox', { name: 'kind*' })
    expect(kind).toHaveFocus()
    expect(form.getByRole('combobox', { name: 'docType*' })).toHaveValue('CC')
    expect(form.queryByLabelText('dv')).toBeNull()
    fireEvent.change(kind, { target: { value: 'Natural' } })
    expect(kind).toBeValid()
    fireEvent.change(kind, { target: { value: 'Jurídica' } })
    expect(kind).toBeInvalid()
    // Cambiar el documento también lo resuelve.
    fireEvent.change(form.getByRole('combobox', { name: 'docType*' }), { target: { value: 'NIT' } })
    expect(kind).toBeValid()
    expect(form.getByLabelText('dv')).toBeInTheDocument()
    await click('Los demás datos')
    expect(form.getByRole('combobox', { name: 'vatResponsible' })).toHaveValue('Sí')

    // Un dato mal escrito se avisa al momento y no se envía.
    const phone = form.getByLabelText('phone')
    fireEvent.change(phone, { target: { value: 'abc' } })
    expect(phone).toBeInvalid()
    await click('Guardar cambios')
    expect(mockApi.updateRows).not.toHaveBeenCalled()
    fireEvent.change(phone, { target: { value: '3001234567' } })
    await click('Municipio y departamento')
    await click('Guardar cambios')
    expect(mockApi.updateRows).toHaveBeenCalledWith('job-1', [{ id: 'r1', cells: [
      { field: 'docType', value: 'NIT' }, { field: 'phone', value: '3001234567' }, { field: 'municipality', value: '63001' }, { field: 'department', value: '' }
    ] }])
  })
  it('un proveedor que ya existe y tiene errores muestra las dos cosas; actualizar en bloque no esconde los errores', async () => {
    mockJob = jobOf({}, { totalRows: 3, existingRows: 2, newRows: 1, errorRows: 1, skippedRows: 1, toCreate: 1 })
    mockRows = [
      rowOf({ id: 'a', kind: 'EXISTING', state: 'BLOCKED', action: 'UPDATE', issues: [{ level: 'ERROR', code: 'THIRD_PARTY_KIND_INVALID', field: 'kind', message: 'Una persona jurídica se identifica con NIT.' }] }),
      rowOf({ id: 'b', rowNumber: 3, kind: 'EXISTING', state: 'SKIPPED', action: 'SKIP', issues: [{ level: 'ERROR', code: 'E', field: 'email', message: 'El correo no es válido.' }] }),
      rowOf({ id: 'c', rowNumber: 4 })
    ]
    open(1)
    const row = within(screen.getAllByRole('row').find(item => item.textContent?.startsWith('2'))!)
    expect(row.getByText('Ya es proveedor')).toBeInTheDocument()
    expect(row.getByText('1 error')).toBeInTheDocument()
    expect(row.getByText('No se guarda todavía')).toBeInTheDocument()
    expect(row.getByText(/Si es una persona, elige Natural/)).toBeInTheDocument()
    expect(screen.getByText('No impide continuar: se omite.')).toBeInTheDocument()
    expect(screen.getByText(/1 se omite. 1 se actualizará cuando corrijas sus errores/)).toBeInTheDocument()
    expect(screen.getByText('Se guardará 1 proveedor. 1 sin resolver queda fuera.')).toBeInTheDocument()

    mockApi.bulkUpdate.mockResolvedValueOnce({ success: true, job: { summary: { ...EMPTY_SUMMARY, totalRows: 3, errorRows: 2, toCreate: 1 } } })
    await click('Actualizarlos')
    expect(screen.getByText('1 proveedor más tiene errores: no se guardará hasta corregirlo.')).toBeInTheDocument()
    await click('Ver los errores')
    expect(mockFilters).toContainEqual({ kind: null, state: 'BLOCKED', search: '' })
  })
  it('en pantalla estrecha cada proveedor es una tarjeta con sus acciones, y lo escrito sobrevive al girar', async () => {
    mockCompact = true
    mockJob = jobOf({}, { totalRows: 1, newRows: 1, errorRows: 1 })
    mockRows = [rowOf({ state: 'BLOCKED', issues: [{ level: 'ERROR', code: 'E', field: 'email', message: 'El correo no es válido.' }] }, { email: 'mal' })]
    const view = open(1)
    expect(screen.queryByRole('table')).toBeNull()
    const card = within(screen.getByRole('list', { name: 'Proveedores del archivo' }))
    expect(card.getByRole('button', { name: /^Omitir/ })).toBeInTheDocument()
    await click(/^Corregir/)
    // Solo lo que hay que corregir a la vista; el resto, plegado.
    expect(screen.getByLabelText('phone')).not.toBeVisible()
    fireEvent.change(screen.getByLabelText('email'), { target: { value: 'otro' } })
    mockCompact = false
    view.rerender(<SupplierImportWizard userId='user-1' onClose={view.onClose} />)
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByLabelText('email')).toHaveValue('otro')
    await click('Omitir este proveedor')
    expect(mockApi.updateRows).toHaveBeenCalledWith('job-1', [{ id: 'r1', action: 'SKIP' }])
  })
  it.each([
    [{ errorRows: 2 }, 'Para continuar, corrige 2 proveedores con errores.'],
    [{ decisionRows: 1 }, 'Para continuar, decide qué hacer con 1 proveedor.'],
    [{ errorRows: 1, decisionRows: 1 }, 'Para continuar, corrige 1 proveedor con errores o decide qué hacer con 1 proveedor.'],
    [{ skippedRows: 3 }, 'Todos se omiten: incluye al menos uno para continuar.'],
    [{ totalRows: 1, skippedRows: 1 }, 'El único proveedor se omite: inclúyelo para continuar.'],
    [{ totalRows: 0 }, 'El archivo no tiene proveedores para guardar.']
  ])('sin proveedores listos explica qué falta: %j', (summary, text) => {
    mockJob = jobOf({}, { totalRows: 3, ...summary })
    open(1)
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(button('Continuar')).toBeDisabled()
  })
  it('cada caso ofrece su acción y los cambios se muestran antes de guardar', async () => {
    mockJob = jobOf({}, { totalRows: 3, toCreate: 1, toUpdate: 1 })
    mockRows = [
      rowOf({ id: 'a', kind: 'DUPLICATE_IN_FILE', state: 'NEEDS_DECISION', action: 'SKIP' }),
      rowOf({ id: 'b', rowNumber: 3, kind: 'EXISTING', state: 'READY', action: 'UPDATE', changes: [{ field: 'phone', from: '300', to: '301' }] }),
      rowOf({ id: 'c', rowNumber: 4, kind: 'EXISTING', state: 'SKIPPED', action: 'SKIP' })
    ]
    open(1)
    expect(screen.getByText('phone:', { exact: false })).toHaveTextContent('phone: 300 → 301')
    await click(/^Usar esta fila/)
    expect(mockApi.updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'a', action: 'CREATE' }])
    await click(/^Actualizar la fila/)
    expect(mockApi.updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'c', action: 'UPDATE' }])
  })
})

describe('paso 2: lo que ya existe', () => {
  const existing = (id: string, state: string, values: Record<string, unknown> = {}) => rowOf({ id, kind: 'EXISTING', state, action: state === 'SKIPPED' ? 'SKIP' : 'UPDATE', ...values })
  it('los que esperan su municipio no se cuentan como listos, y solo se consulta lo que puede tener filas', () => {
    mockJob = jobOf({}, { totalRows: 3, existingRows: 3, decisionRows: 2, toUpdate: 1 })
    mockRows = [existing('a', 'READY'), existing('b', 'NEEDS_DECISION'), existing('c', 'NEEDS_DECISION')]
    open(1)
    expect(screen.getByText(/^1 se actualizará\. 2 se actualizarán cuando elijas su municipio\./)).toBeInTheDocument()
    expect(mockFilters).toContainEqual({ kind: 'EXISTING', state: 'NEEDS_DECISION' })
    expect(mockFilters).not.toContainEqual({ kind: 'EXISTING', state: 'SKIPPED' })
    expect(mockFilters).not.toContainEqual({ kind: 'EXISTING', state: 'BLOCKED' })
  })
  it('uno solo que espera su municipio lo dice en singular', () => {
    mockJob = jobOf({}, { totalRows: 1, existingRows: 1, decisionRows: 1 })
    mockRows = [existing('a', 'NEEDS_DECISION')]
    open(1)
    expect(screen.getByText(/^Se actualizará cuando elijas su municipio\./)).toBeInTheDocument()
  })
  it('si una consulta falla no afirma cantidades y ofrece las dos respuestas', () => {
    mockJob = jobOf({}, { totalRows: 2, existingRows: 2, skippedRows: 1, toUpdate: 1 })
    mockPageOf = ({ kind, state }) => kind === 'EXISTING' && state === 'SKIPPED' ? { total: 0, errorMessage: 'Sin conexión' } : {}
    open(1)
    expect(screen.getByRole('group', { name: '2 proveedores ya están en tu directorio' })).toHaveTextContent('directorioAl actualizar, una celda vacía')
    expect(button('Actualizarlos')).toBeInTheDocument()
    expect(button('Omitirlos')).toBeInTheDocument()
  })
  it.each([
    [{ toUpdate: 1, skippedRows: 2 }, '2 no traen nada distinto a lo guardado: se siguen omitiendo.'],
    [{ toUpdate: 1, decisionRows: 1, skippedRows: 1 }, '1 no trae nada distinto a lo guardado: se sigue omitiendo. 1 quedó por decidir.'],
    [{ toUpdate: 1, decisionRows: 2 }, '2 quedaron por decidir.'],
    [{ toUpdate: 1, errorRows: 1, skippedRows: 1 }, '1 no trae nada distinto a lo guardado: se sigue omitiendo. 1 proveedor más tiene errores: no se guardará hasta corregirlo.']
  ])('actualizar en bloque dice qué pasó con cada uno: %j', async (after, text) => {
    mockJob = jobOf({}, { totalRows: 3, existingRows: 3, skippedRows: 3 })
    mockRows = ['a', 'b', 'c'].map(id => existing(id, 'SKIPPED'))
    open(1)
    mockApi.bulkUpdate.mockResolvedValueOnce({ success: true, job: { summary: { ...EMPTY_SUMMARY, totalRows: 3, existingRows: 3, ...after } } })
    await click('Actualizarlos')
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ver los errores' }) !== null).toBe('errorRows' in after)
  })
  it('si todos cambian no añade ningún aviso', async () => {
    mockJob = jobOf({}, { totalRows: 1, existingRows: 1, skippedRows: 1 })
    mockRows = [existing('a', 'SKIPPED')]
    open(1)
    mockApi.bulkUpdate.mockResolvedValueOnce({ success: true, job: { summary: { ...EMPTY_SUMMARY, totalRows: 1, existingRows: 1, toUpdate: 1 } } })
    await click('Actualizarlo')
    expect(screen.queryByText(/nada distinto|por decidir\./)).toBeNull()
  })
  it('una fila sin cambios no ofrece «Actualizar»', () => {
    mockJob = jobOf({}, { totalRows: 1, existingRows: 1, skippedRows: 1 })
    mockRows = [existing('a', 'SKIPPED', { issues: [{ level: 'WARNING', code: 'NO_CHANGES', field: null, message: 'El archivo no trae nada distinto a lo guardado.' }] })]
    open(1)
    expect(screen.getByText('El archivo no trae nada distinto a lo guardado.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Actualizar la fila/ })).toBeNull()
  })
})

describe('paso 2: correcciones sin guardar', () => {
  const blocked = (id: string, rowNumber: number) => rowOf({ id, rowNumber, state: 'BLOCKED', issues: [{ level: 'ERROR', code: 'E', field: 'email', message: 'El correo no es válido.' }] }, { email: 'mal' })
  const type = (value: string) => fireEvent.change(screen.getByLabelText('email'), { target: { value } })
  const setup = () => {
    mockJob = jobOf({}, { totalRows: 3, newRows: 3, errorRows: 2, vatPendingRows: 1, toCreate: 1 })
    mockRows = [blocked('a', 7), blocked('b', 8), rowOf({ id: 'c', rowNumber: 9 })]
    return open(1)
  }
  const stepper = () => screen.getByRole('list', { name: 'Pasos de la importación' })
  const reviewing = () => screen.queryByRole('group', { name: 'Filtrar por estado' }) !== null

  it('lo escrito sobrevive a una respuesta masiva, a un filtro y a ir y volver de paso', async () => {
    setup()
    await click(/^Corregir la fila 7/)
    type('uno@x.co')
    await click('Sí, es responsable')
    expect(screen.getByLabelText('email')).toHaveValue('uno@x.co')
    await click('Con errores: 2')
    expect(screen.queryByRole('form')).toBeNull()
    await click(/^Corregir la fila 7/)
    expect(screen.getByLabelText('email')).toHaveValue('uno@x.co')
    await click('Atrás')
    await click('Continuar')
    await click(/^Corregir la fila 7/)
    expect(screen.getByLabelText('email')).toHaveValue('uno@x.co')
  })
  it('al continuar avisa una vez, vuelve a avisar si hay otra corrección y luego sigue sin ellas', async () => {
    setup()
    await click(/^Corregir la fila 7/)
    type('uno@x.co')
    await click('Continuar')
    expect(screen.getByText('Tienes cambios sin guardar en la fila 7. Guárdalos o pulsa Continuar otra vez para seguir sin ellos.')).toBeInTheDocument()
    expect(reviewing()).toBe(true)
    await click(/^Corregir la fila 8/)
    type('dos@x.co')
    // También desde los pasos.
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText(/^Tienes cambios sin guardar en las filas 7 y 8\./)).toBeInTheDocument()
    await click('Continuar')
    expect(reviewing()).toBe(false)
    await click('Atrás')
    await click(/^Corregir la fila 7/)
    expect(screen.getByLabelText('email')).toHaveValue('mal')
  })
  it.each(['Guardar cambios', 'Cancelar', 'Omitir este proveedor'])('«%s» deja la fila sin correcciones pendientes', async name => {
    setup()
    await click(/^Corregir la fila 7/)
    type('uno@x.co')
    await click(name)
    await click('Continuar')
    expect(reviewing()).toBe(false)
  })
  it('si guardar u omitir falla, lo escrito se conserva', async () => {
    setup()
    await click(/^Corregir la fila 7/)
    type('uno@x.co')
    mockApi.updateRows.mockResolvedValueOnce({ success: false, message: 'Sin conexión' })
    await click('Omitir este proveedor')
    await click(/^Corregir la fila 7/)
    expect(screen.getByLabelText('email')).toHaveValue('uno@x.co')
  })
  it('otro archivo no hereda las correcciones del anterior', async () => {
    setup()
    await click(/^Corregir la fila 7/)
    type('uno@x.co')
    await click('Atrás')
    mockParse.mockResolvedValue({ fileName: 'otro.xlsx', headers: ['NIT', 'Nombre'], rows: [['1', 'Dos']], rowNumbers: [2], sheetName: null, warnings: [] })
    await act(async () => { fireEvent.change(screen.getByLabelText('Elegir archivo de proveedores'), { target: { files: [new File(['x'], 'otro.xlsx')] } }) })
    mockStart.mockImplementation(async () => { mockJob = jobOf({ id: 'job-2' }, { totalRows: 1, newRows: 1, toCreate: 1 }); return mockJob })
    await click('Cargar y revisar')
    await click('Continuar')
    expect(reviewing()).toBe(false)
  })
  it('una fila que quedó omitida no muestra el editor', async () => {
    const view = setup()
    await click(/^Corregir la fila 7/)
    mockRows = [{ ...mockRows[0], state: 'SKIPPED', action: 'SKIP' }, ...mockRows.slice(1)]
    view.rerender(<SupplierImportWizard userId='user-1' onClose={view.onClose} />)
    expect(screen.queryByRole('form')).toBeNull()
  })
  it('con un cambio en curso no se pasa a guardar', async () => {
    setup()
    let finish: (value: unknown) => void = () => undefined
    mockApi.bulkUpdate.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    await click('Sí, es responsable')
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('Espera a que termine el último cambio.')).toBeInTheDocument()
    expect(reviewing()).toBe(true)
    await act(async () => { finish({ success: true }) })
    expect(screen.queryByText('Espera a que termine el último cambio.')).toBeNull()
    fireEvent.click(within(stepper()).getByRole('button', { name: 'Guardar' }))
    expect(reviewing()).toBe(false)
  })
  it('un error en un dato plegado abre esa parte y le da el foco', async () => {
    setup()
    await click(/^Corregir la fila 7/)
    type('uno@x.co')
    fireEvent.change(screen.getByLabelText('phone'), { target: { value: 'abc' } })
    expect(button('Los demás datos')).toHaveAttribute('aria-expanded', 'false')
    await click('Guardar cambios')
    expect(button('Los demás datos')).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText('phone')).toBeVisible()
    expect(screen.getByLabelText('phone')).toHaveFocus()
    expect(mockApi.updateRows).not.toHaveBeenCalled()
  })
})

describe('paso 2: foco', () => {
  const setup = () => {
    mockJob = jobOf({}, { totalRows: 2, newRows: 2, errorRows: 1, vatPendingRows: 1, toCreate: 1 })
    mockRows = [rowOf({ id: 'a', state: 'BLOCKED', issues: [{ level: 'ERROR', code: 'E', field: 'email', message: 'El correo no es válido.' }] }, { email: 'mal' }), rowOf({ id: 'b', rowNumber: 3 })]
    const view = open(1)
    return { ...view, refresh: () => view.rerender(<SupplierImportWizard userId='user-1' onClose={view.onClose} />) }
  }
  const press = async (name: string | RegExp) => { button(name).focus(); await click(name) }
  const skipped = (row: Record<string, unknown>) => ({ ...row, state: 'SKIPPED', action: 'SKIP' })

  it('al cancelar y al guardar vuelve al botón que abrió el editor', async () => {
    setup()
    await press(/^Corregir/)
    await press('Cancelar')
    expect(button(/^Corregir/)).toHaveFocus()
    await press(/^Corregir/)
    fireEvent.change(screen.getByLabelText('email'), { target: { value: 'a@x.co' } })
    await press('Guardar cambios')
    expect(button(/^Corregir/)).toHaveFocus()
  })
  it('al omitir pasa a la acción que queda en la fila, aunque la lista llegue después', async () => {
    const { refresh } = setup()
    await press(/^Omitir la fila 3/)
    mockPageOf = () => ({ loading: true })
    refresh()
    mockPageOf = () => ({})
    mockRows = [mockRows[0], skipped(mockRows[1])]
    refresh()
    expect(button(/^Incluir la fila 3/)).toHaveFocus()
  })
  it('si la fila ya no está a la vista, o la pregunta desaparece, pasa al estado elegido', async () => {
    const { refresh } = setup()
    await press(/^Omitir la fila 3/)
    mockRows = [mockRows[0]]
    refresh()
    expect(button('En el archivo: 2')).toHaveFocus()
    await press('Sí, es responsable')
    mockJob = jobOf({}, { totalRows: 2, newRows: 2, errorRows: 1, toCreate: 1 })
    refresh()
    expect(button('En el archivo: 2')).toHaveFocus()
  })
  it('no se roba si la persona ya lo movió, ni al filtrar', async () => {
    const { refresh } = setup()
    await press(/^Omitir la fila 3/)
    const search = screen.getByRole('searchbox')
    search.focus()
    mockRows = [mockRows[0], skipped(mockRows[1])]
    refresh()
    expect(search).toHaveFocus()
    await press(/^Incluir la fila 3/)
    await click('Con errores: 1')
    ;(document.activeElement as HTMLElement).blur()
    refresh()
    expect(document.body).toHaveFocus()
  })
  it('«Ver los errores» desaparece y deja el foco en el filtro que aplicó', async () => {
    setup()
    mockApi.bulkUpdate.mockResolvedValueOnce({ success: true, job: { summary: { ...EMPTY_SUMMARY, totalRows: 2, errorRows: 2 } } })
    await press('Sí, es responsable')
    await press('Ver los errores')
    expect(button('Con errores: 1')).toHaveFocus()
  })
})

it('en pantalla estrecha las preguntas y los filtros empiezan plegados', async () => {
  mockCompact = true
  mockJob = jobOf({}, { totalRows: 3, newRows: 2, archivedRows: 1, vatPendingRows: 1, toCreate: 2 })
  mockRows = [rowOf({})]
  open(1)
  expect(button('2 preguntas sobre el archivo')).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByRole('button', { name: 'Sí, es responsable' })).toBeNull()
  await click('2 preguntas sobre el archivo')
  expect(button('Sí, es responsable')).toBeVisible()
  expect(screen.queryByRole('searchbox')).toBeNull()
  await click('Buscar y filtrar')
  expect(screen.getByRole('searchbox')).toBeVisible()
  await click('Nuevos · 2')
  expect(button('Buscar y filtrar (activo)')).toBeInTheDocument()
})

it('una página que se queda vacía vuelve a la última que existe', async () => {
  mockJob = jobOf({}, { totalRows: 51, newRows: 51, toCreate: 51 })
  mockRows = Array.from({ length: 51 }, (_, index) => rowOf({ id: `r${index}`, rowNumber: index + 2 }))
  const view = open(1)
  await click('Siguiente')
  expect(mockOffsets.at(-1)).toBe(50)
  mockRows = mockRows.slice(0, 50)
  view.rerender(<SupplierImportWizard userId='user-1' onClose={view.onClose} />)
  expect(mockOffsets.at(-1)).toBe(0)
})

describe('paso 3', () => {
  it('con filas sin resolver exige marcar «solo los listos»', async () => {
    mockJob = jobOf({}, { totalRows: 3, toCreate: 2, errorRows: 1 })
    open(2)
    const save = button('Guardar 2 proveedores')
    expect(save).toBeDisabled()
    fireEvent.click(screen.getByLabelText('Guardar solo los que están listos'))
    await click('Guardar 2 proveedores')
    expect(mockApi.confirm).toHaveBeenCalledWith('job-1', true)
  })
  it('dos pulsaciones en el mismo instante confirman una sola vez', async () => {
    mockJob = jobOf({}, { totalRows: 2, toCreate: 2 })
    open(2)
    const save = button('Guardar 2 proveedores')
    await act(async () => { save.click(); save.click() })
    expect(mockApi.confirm).toHaveBeenCalledTimes(1)
  })
  it('sigue el avance sobre lo que se va a guardar, avisa al terminar y permite reintentar', async () => {
    mockJob = jobOf({ status: 'PROCESSING' }, { totalRows: 10, toCreate: 4, skippedRows: 6 })
    mockProgress = { progress: { jobId: 'job-1', status: 'PROCESSING', totalRows: 10, processedRows: 1, failedRows: 0 } }
    const view = open(0)
    expect(screen.getByRole('progressbar', { name: 'Avance de la importación' })).toHaveAttribute('aria-valuenow', '25')
    await click('Cancelar lo que falta')
    await click('Sí, cancelar')
    expect(mockApi.cancel).toHaveBeenCalledWith('job-1')

    mockProgress = { progress: { jobId: 'job-1', status: 'COMPLETED_WITH_ERRORS', totalRows: 10, processedRows: 4, failedRows: 1 }, finished: true, job: { ...mockJob, report: { created: 3, updated: 0, restored: 0, skipped: 6, failed: 1, durationMs: 1 } } }
    mockRows = [rowOf({ state: 'FAILED', error: 'Ya existe un tercero' })]
    view.rerender(<SupplierImportWizard userId='user-1' onClose={view.onClose} />)
    expect(mockNotify).toHaveBeenCalledTimes(1)
    expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ backgroundColor: 'warning', description: expect.stringContaining('3 proveedores en tu directorio, 1 con error') }))
    expect(screen.getByText('Ya existe un tercero')).toBeInTheDocument()
    mockApi.retry.mockResolvedValueOnce({ success: false, message: 'No se pudo reintentar' })
    await click('Reintentar')
    expect(mockApi.retry).toHaveBeenCalledWith('job-1')
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo reintentar')
    // El fallo no se queda junto a un estado que ya cambió.
    mockProgress = { progress: { jobId: 'job-1', status: 'COMPLETED', totalRows: 10, processedRows: 4, failedRows: 0 }, finished: true, job: mockJob }
    view.rerender(<SupplierImportWizard userId='user-1' onClose={view.onClose} />)
    expect(screen.queryByRole('alert')).toBeNull()
    await click('Ver mis proveedores')
    expect(view.onClose).toHaveBeenCalled()
  })
})

it('el borrador incompleto pide volver a cargar y no deja guardar; otro archivo a la vista bloquea los pasos del anterior', async () => {
  mockJob = { ...jobOf(), summary: null }
  const view = open(1)
  expect(screen.getByText(/quedó incompleta/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Guardar/ })).toBeNull()
  expect(screen.getByText('Primero revisa los proveedores.')).toBeInTheDocument()
  expect(mockApi.confirm).not.toHaveBeenCalled()
  await click('Volver a cargar')
  expect(mockApi.discard).toHaveBeenCalledWith('job-1')
  view.unmount()

  mockJob = jobOf({}, { totalRows: 1, toCreate: 1 })
  open(0)
  mockParse.mockResolvedValue({ fileName: 'otro.xlsx', headers: ['NIT', 'Nombre'], rows: [['1', 'Dos']], rowNumbers: [2], sheetName: null, warnings: [] })
  await act(async () => { fireEvent.change(screen.getByLabelText('Elegir archivo de proveedores'), { target: { files: [new File(['x'], 'otro.xlsx')] } }) })
  expect(screen.queryByRole('button', { name: /Revisar proveedores/ })).toBeNull()
  expect(screen.getAllByText(/Cargaste otro archivo/).length).toBeGreaterThan(0)
  mockStart.mockResolvedValue(null)
  await click('Cargar y revisar')
  expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ replaceJobId: 'job-1' }))
  // Quitar el archivo nuevo no borra el borrador ya revisado.
  mockApi.discard.mockClear()
  await click('Quitar archivo')
  expect(mockApi.discard).not.toHaveBeenCalled()
  await click('Continuar')
  expect(screen.getByRole('button', { name: 'En el archivo: 1' })).toBeInTheDocument()
})

it('sin filas pendientes confirma sin «solo los listos»; los filtros y «Omitir» piden lo que dicen; sin permiso no ofrece actualizar', async () => {
  mockJob = jobOf({}, { totalRows: 2, toCreate: 2 })
  const view = open(2)
  await click('Guardar 2 proveedores')
  expect(mockApi.confirm).toHaveBeenCalledWith('job-1', false)
  view.unmount()

  mockDenied = ['updateThirdParty']
  mockJob = jobOf({}, { totalRows: 2, existingRows: 1, errorRows: 1, toCreate: 1 })
  mockRows = [rowOf({}), rowOf({ id: 'r2', rowNumber: 3, kind: 'EXISTING', state: 'SKIPPED', action: 'SKIP' })]
  open(1)
  expect(screen.queryByRole('button', { name: /^Actualizar/ })).toBeNull()
  await click(/^Omitir la fila 2/)
  expect(mockApi.updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'r1', action: 'SKIP' }])
  await click('Con errores: 1')
  expect(mockFilters).toContainEqual({ kind: null, state: 'BLOCKED', search: '' })
})

it('un borrador que ya no existe empieza de nuevo y el historial abre un reporte', async () => {
  window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ jobId: 'perdido', idempotencyKey: 'k', fileName: 'x', step: 1 }))
  open()
  expect(screen.getByText(/ya no está disponible/)).toBeInTheDocument()
  expect(window.sessionStorage.getItem(STORAGE_KEY)).toBeNull()
  mockJob = jobOf({ id: 'job-9', status: 'COMPLETED', fileName: 'viejo.xlsx', report: { created: 5, updated: 0, restored: 0, skipped: 0, failed: 0, durationMs: 1 } }, { toCreate: 5 })
  await click('Importaciones anteriores')
  await click('viejo.xlsx')
  expect(screen.getByText('Creados')).toBeInTheDocument()
  expect(mockNotify).not.toHaveBeenCalled()
})
