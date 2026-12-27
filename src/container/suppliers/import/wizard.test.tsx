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
const mockFilters: unknown[] = []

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
  useSupplierImportRows: (jobId: string | null, filter: unknown) => { mockFilters.push(filter); return { items: jobId ? mockRows : [], total: jobId ? mockRows.length : 0, loading: false, errorMessage: null } },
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
  mockJob = null; mockRows = []; mockProgress = {}; mockDenied = []; mockFilters.length = 0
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
    mockJob = jobOf({}, { totalRows: 9, existingRows: 2, archivedRows: 1, customerRows: 1, vatPendingRows: 3, toCreate: 1, unresolvedMunicipalities: [{ name: 'Armenia', rows: 2 }] })
    open(1)
    await click('Sí, son responsables')
    await click('Actualizarlos')
    await click('Restaurarlos')
    await click('También son proveedores')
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
    await click('Corregir')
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
  it('cada caso ofrece su acción y los cambios se muestran antes de guardar', async () => {
    mockJob = jobOf({}, { totalRows: 3, toCreate: 1, toUpdate: 1 })
    mockRows = [
      rowOf({ id: 'a', kind: 'DUPLICATE_IN_FILE', state: 'NEEDS_DECISION', action: 'SKIP' }),
      rowOf({ id: 'b', rowNumber: 3, kind: 'EXISTING', state: 'READY', action: 'UPDATE', changes: [{ field: 'phone', from: '300', to: '301' }] }),
      rowOf({ id: 'c', rowNumber: 4, kind: 'EXISTING', state: 'SKIPPED', action: 'SKIP' })
    ]
    open(1)
    expect(screen.getByText('phone:', { exact: false })).toHaveTextContent('phone: 300 → 301')
    await click('Usar esta fila')
    expect(mockApi.updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'a', action: 'CREATE' }])
    await click('Actualizar')
    expect(mockApi.updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'c', action: 'UPDATE' }])
  })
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
    await click('Reintentar')
    expect(mockApi.retry).toHaveBeenCalledWith('job-1')
    await click('Ver mis proveedores')
    expect(view.onClose).toHaveBeenCalled()
  })
})

it('el borrador incompleto pide volver a cargar y no deja guardar; otro archivo a la vista bloquea los pasos del anterior', async () => {
  mockJob = { ...jobOf(), summary: null }
  const view = open(1)
  expect(screen.getByText(/quedó incompleta/)).toBeInTheDocument()
  await click(/Guardar/)
  expect(screen.getByText('Primero revisa los proveedores.')).toBeInTheDocument()
  expect(mockApi.confirm).not.toHaveBeenCalled()
  await click('Volver a cargar')
  expect(mockApi.discard).toHaveBeenCalledWith('job-1')
  view.unmount()

  mockJob = jobOf({}, { totalRows: 1, toCreate: 1 })
  open(0)
  mockParse.mockResolvedValue({ fileName: 'otro.xlsx', headers: ['NIT', 'Nombre'], rows: [['1', 'Dos']], rowNumbers: [2], sheetName: null, warnings: [] })
  await act(async () => { fireEvent.change(screen.getByLabelText('Elegir archivo de proveedores'), { target: { files: [new File(['x'], 'otro.xlsx')] } }) })
  await click(/Revisar proveedores/)
  expect(screen.getByText(/Cargaste otro archivo/)).toBeInTheDocument()
  mockStart.mockResolvedValue(null)
  await click('Cargar y revisar')
  expect(mockStart).toHaveBeenCalledWith(expect.objectContaining({ replaceJobId: 'job-1' }))
  // Quitar el archivo nuevo no borra el borrador ya revisado.
  mockApi.discard.mockClear()
  await click('Quitar archivo')
  expect(mockApi.discard).not.toHaveBeenCalled()
  await click('Continuar')
  expect(screen.getByRole('button', { name: 'Todos · 1' })).toBeInTheDocument()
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
  await click('Omitir')
  expect(mockApi.updateRows).toHaveBeenLastCalledWith('job-1', [{ id: 'r1', action: 'SKIP' }])
  await click('Con errores · 1')
  expect(mockFilters.at(-1)).toMatchObject({ state: 'BLOCKED' })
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
