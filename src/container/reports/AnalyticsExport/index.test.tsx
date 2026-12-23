import {
  act, fireEvent, render, screen, within
} from '@testing-library/react'
import React from 'react'

import { ReportDownloadsPanel } from './index'
import type {
  ReportCatalogCategory, ReportDefinition, ReportFormat, ReportJob
} from './reports.types'

const report = (id: string, name: string, supportedFormats: ReportFormat[], enabled = true): ReportDefinition => ({
  id,
  name,
  description: `Descripción de ${name}`,
  category: id.split('.')[0],
  enabled,
  disabledReason: enabled ? null : 'No disponible.',
  supportedFormats,
  supportsMultipleSelection: true,
  filters: [],
  availableFields: []
})

const CATEGORIES: ReportCatalogCategory[] = [
  {
    category: 'sales',
    label: 'Ventas',
    reports: [
      report('sales.daily', 'Ventas diarias', ['XLSX', 'CSV']),
      report('sales.book', 'Libro de ventas', ['XLSX']),
      report('sales.off', 'Reporte apagado', ['XLSX', 'CSV'], false)
    ]
  },
  {
    category: 'purchases',
    label: 'Compras',
    reports: [report('purchases.invoices', 'Facturas de compra', ['XLSX', 'CSV'])]
  }
]

/** Un mismo reporte publicado en dos categorías (el catálogo real lo permite). */
const SHARED: ReportCatalogCategory[] = [
  ...CATEGORIES,
  { category: 'financial', label: 'Financieros', reports: [report('sales.daily', 'Ventas diarias', ['XLSX', 'CSV']), report('financial.profit', 'Estado de resultados', ['XLSX'])] }
]

const job = (patch: Partial<ReportJob>): ReportJob => ({
  id: 'job-1',
  idStore: 's1',
  reportIds: ['sales.daily'],
  format: 'XLSX',
  startDate: '2026-01-01',
  endDate: '2026-01-31',
  timezone: 'America/Bogota',
  status: 'COMPLETED',
  progress: 100,
  stage: null,
  recordsProcessed: 10,
  fileName: 'a.xlsx',
  createdAt: '2026-02-01T10:00:00.000Z',
  durationMs: 1200,
  expiresAt: null,
  ...patch
} as ReportJob)

const mockCatalog: { categories: ReportCatalogCategory[], error: Error | null } = { categories: CATEGORIES, error: null }
const mockExport = {
  activeJob: null as ReportJob | null,
  isSubmitting: false,
  isProcessing: false,
  progress: 0,
  error: null as string | null,
  recentRequests: [] as ReportJob[],
  isLoadingRecent: false,
  recentError: null as Error | null,
  refetchRecent: jest.fn(),
  submit: jest.fn(async (_input: unknown) => undefined),
  downloadReport: jest.fn(),
  cancel: jest.fn(),
  retry: jest.fn()
}

jest.mock('npm-pkg-hook', () => ({
  getDateFormatter: () => ({ formatDateIntl: (iso: string | null | undefined) => iso ?? '—' }),
  toDate: (value: unknown) => (value ? new Date(String(value)) : null),
  useReportCatalog: () => ({ ...mockCatalog, isLoading: false, refetch: jest.fn() }),
  useReportsExport: () => mockExport,
  useThirdParties: () => ({ items: [{ id: 7, name: 'Proveedor siete' }], loading: false, errorMessage: null })
}))

interface ChildrenProps { children?: React.ReactNode, className?: string }
jest.mock('pkg-components', () => ({
  Button: ({ children, disabled, onClick, 'aria-label': ariaLabel }: ChildrenProps & { disabled?: boolean, onClick?: () => void, 'aria-label'?: string }) => (
    <button aria-label={ariaLabel} disabled={disabled} type='button' onClick={onClick}>{children}</button>
  ),
  CheckboxCube: ({ checked, disabled, indeterminate, label, onChange }: { checked: boolean, disabled?: boolean, indeterminate?: boolean, label: React.ReactNode, onChange: () => void }) => (
    <label><input aria-checked={indeterminate && !checked ? 'mixed' : checked} checked={checked} disabled={disabled} type='checkbox' onChange={onChange} />{label}</label>
  ),
  ContextualEmptyState: ({ title, description, actions = [] }: { title: string, description?: string, actions?: Array<{ id: string, label: string, onClick: () => void }> }) => (
    <div role='status'><p>{title}</p>{description && <p>{description}</p>}{actions.map(action => <button key={action.id} type='button' onClick={action.onClick}>{action.label}</button>)}</div>
  ),
  Icon: () => null,
  Options: ({ active, children, endAdornment, handleClick, label }: ChildrenProps & { active: boolean, endAdornment?: React.ReactNode, handleClick: () => void, label: React.ReactNode }) => (
    <div><button aria-expanded={active} type='button' onClick={handleClick}>{label}{endAdornment}</button>{children}</div>
  ),
  NewSelect: ({ ariaLabel, value, onValueChange }: { ariaLabel: string, value: string | null, onValueChange: (value: string | null) => void }) => (
    <button aria-label={ariaLabel} data-value={value ?? ''} type='button' onClick={() => onValueChange('7')} />
  ),
  ReportDateRangePicker: () => null,
  SearchBar: ({ ariaLabel, value, handleChange }: { ariaLabel: string, value: string, handleChange: (value: string) => void }) => (
    <input aria-label={ariaLabel} type='text' value={value} onChange={event => handleChange(event.target.value)} />
  ),
  Section: ({ children, className }: ChildrenProps) => <div className={className} role='row'>{children}</div>,
  Skeleton: () => null,
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  Table: ({ data, titles, renderBody }: { data: unknown[], titles: unknown[], renderBody: (data: unknown[], titles: unknown[], first: number) => React.ReactNode }) => <div role='table'>{renderBody(data, titles, 0)}</div>,
  TableCell: ({ children }: ChildrenProps) => <div role='cell'>{children}</div>
}))
jest.mock('@/context/Context', () => {
  const { createContext } = jest.requireActual('react')
  return { Context: createContext({ sendNotification: () => undefined }) }
})
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ canOperation: () => true }) }))
jest.mock('../../../hooks/useAppSettings', () => ({ DEFAULT_TIME_ZONE: 'America/Bogota', useStoreSettings: () => ({ settings: { timezone: 'America/Bogota' } }) }))

const radio = (name: string) => screen.getByRole('radio', { name })
const checkboxes = (name: string) => screen.getAllByRole('checkbox', { name: new RegExp(name) })
const checkbox = (name: string) => checkboxes(name)[0]
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const search = () => screen.getByRole('textbox', { name: 'Buscar reportes' })
const history = () => screen.getByRole('region', { name: 'Solicitudes recientes' })
const lastSubmit = () => mockExport.submit.mock.calls.at(-1)?.[0] as { reportIds: string[], format: string, filters: object }

describe('ReportDownloadsPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockCatalog.categories = CATEGORIES
    mockCatalog.error = null
    Object.assign(mockExport, {
      activeJob: null, isSubmitting: false, isProcessing: false, progress: 0, error: null,
      recentRequests: [], isLoadingRecent: false, recentError: null
    })
    mockExport.submit.mockImplementation(async () => undefined)
  })

  it('formato: tabindex itinerante y flechas que seleccionan y mueven el foco', () => {
    render(<ReportDownloadsPanel />)
    expect(radio('Excel')).toHaveAttribute('tabindex', '0')
    expect(radio('CSV')).toHaveAttribute('tabindex', '-1')

    fireEvent.keyDown(radio('Excel'), { key: 'ArrowRight' })
    expect(radio('CSV')).toHaveAttribute('aria-checked', 'true')
    expect(radio('CSV')).toHaveAttribute('tabindex', '0')
    expect(radio('Excel')).toHaveAttribute('tabindex', '-1')
    expect(radio('CSV')).toHaveFocus()

    fireEvent.keyDown(radio('CSV'), { key: 'ArrowDown' })
    expect(radio('Excel')).toHaveAttribute('aria-checked', 'true')
    expect(radio('Excel')).toHaveFocus()
  })

  it('catálogo: cuenta identificadores únicos y muestra los no disponibles', () => {
    render(<ReportDownloadsPanel />)
    expect(screen.getByText('4 reportes en el catálogo · 1 no disponibles')).toBeInTheDocument()
    expect(screen.getByText('0 de 3 seleccionados')).toBeInTheDocument()
    expect(checkbox('Reporte apagado')).toBeDisabled()
  })

  it('selección parcial y completa de una categoría (indeterminate)', () => {
    render(<ReportDownloadsPanel />)
    fireEvent.click(checkbox('Ventas diarias'))
    expect(checkbox('^Seleccionar todos los reportes de Ventas$')).toBePartiallyChecked()
    expect(screen.getByText('1 de 2 seleccionados')).toBeInTheDocument()

    fireEvent.click(checkbox('^Seleccionar todos los reportes de Ventas$'))
    expect(checkbox('^Seleccionar todos los reportes de Ventas$')).toBeChecked()
    expect(checkbox('Libro de ventas')).toBeChecked()
    expect(checkbox('Reporte apagado')).not.toBeChecked()

    fireEvent.click(checkbox('^Seleccionar todos los reportes de Ventas$'))
    expect(checkbox('Ventas diarias')).not.toBeChecked()
  })

  it('el contador de categoría divide entre los elegibles del formato', () => {
    render(<ReportDownloadsPanel />)
    fireEvent.click(radio('CSV'))
    fireEvent.click(checkbox('Ventas diarias'))
    expect(screen.getByText('1 de 1 seleccionado')).toBeInTheDocument()
    expect(checkbox('^Seleccionar todos los reportes de Ventas$')).toBeChecked()
  })

  it('sin acciones redundantes: «Seleccionar todos» desaparece cuando todo está elegido y «Limpiar» vacía todo', () => {
    render(<ReportDownloadsPanel />)
    expect(screen.queryByRole('button', { name: 'Limpiar selección' })).toBeNull()
    fireEvent.click(button('Seleccionar todos'))
    expect(screen.queryByRole('button', { name: 'Seleccionar todos' })).toBeNull()
    expect(screen.getByText('3 de 3 seleccionados')).toBeInTheDocument()
    fireEvent.click(button('Limpiar selección'))
    expect(screen.getByText('0 de 3 seleccionados')).toBeInTheDocument()
  })

  it('el foco no se pierde cuando «Seleccionar todos» o «Limpiar selección» se desmontan', () => {
    render(<ReportDownloadsPanel />)
    fireEvent.click(button('Seleccionar todos'))
    expect(document.activeElement).toBe(button('Limpiar selección'))
    fireEvent.click(button('Limpiar selección'))
    expect(document.activeElement).toBe(button('Seleccionar todos'))
  })

  it('sin botón complementario, el foco va al título del catálogo', () => {
    // Solo hay reportes de Excel: en CSV no hay elegibles, así que «Seleccionar todos» no existe al limpiar.
    mockCatalog.categories = [{ category: 'sales', label: 'Ventas', reports: [report('sales.book', 'Libro de ventas', ['XLSX'])] }]
    render(<ReportDownloadsPanel />)
    fireEvent.click(checkbox('Libro de ventas'))
    fireEvent.click(radio('CSV'))
    expect(screen.queryByRole('button', { name: 'Seleccionar todos' })).toBeNull()
    fireEvent.click(button('Limpiar selección'))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Catálogo de reportes' }))
  })

  it('«Seleccionar todos» en CSV conserva lo elegido que solo existe en Excel', () => {
    render(<ReportDownloadsPanel />)
    fireEvent.click(checkbox('Libro de ventas'))
    fireEvent.click(radio('CSV'))
    fireEvent.click(button('Seleccionar todos'))
    expect(screen.getByText('2 de 2 seleccionados')).toBeInTheDocument()
    fireEvent.click(radio('Excel'))
    expect(checkbox('Libro de ventas')).toBeChecked()
    expect(screen.getByText('3 de 3 seleccionados')).toBeInTheDocument()
  })

  it('un reporte compartido entre categorías se marca en ambas y se envía una sola vez', () => {
    mockCatalog.categories = SHARED
    render(<ReportDownloadsPanel />)
    expect(screen.getByText('5 reportes en el catálogo · 1 no disponibles')).toBeInTheDocument()
    fireEvent.click(button(/^Financieros/))
    fireEvent.click(checkbox('Ventas diarias'))
    expect(checkboxes('Ventas diarias').every(input => (input as HTMLInputElement).checked)).toBe(true)
    expect(checkbox('^Seleccionar todos los reportes de Financieros$')).toBePartiallyChecked()

    fireEvent.click(checkbox('^Seleccionar todos los reportes de Financieros$'))
    fireEvent.click(button('Generar 2 reportes'))
    expect(lastSubmit().reportIds).toEqual(['sales.daily', 'financial.profit'])
  })

  it('la búsqueda filtra sin perder lo elegido y avisa cuando no hay resultados', () => {
    render(<ReportDownloadsPanel />)
    fireEvent.click(checkbox('Ventas diarias'))
    fireEvent.change(search(), { target: { value: 'facturas' } })
    expect(screen.queryByRole('checkbox', { name: /Ventas diarias/ })).toBeNull()
    expect(checkbox('Facturas de compra')).toBeInTheDocument()

    fireEvent.click(checkbox('Facturas de compra'))
    fireEvent.change(search(), { target: { value: 'zzz' } })
    expect(screen.getByText('No encontramos reportes')).toBeInTheDocument()
    fireEvent.click(button('Limpiar búsqueda'))
    expect(checkbox('Ventas diarias')).toBeChecked()

    fireEvent.click(button('Generar 2 reportes'))
    expect(lastSubmit().reportIds).toEqual(['sales.daily', 'purchases.invoices'])
  })

  it('la búsqueda ignora tildes y mayúsculas', () => {
    render(<ReportDownloadsPanel />)
    fireEvent.change(search(), { target: { value: 'LÍBRO' } })
    expect(checkbox('Libro de ventas')).toBeInTheDocument()
  })

  it('envío: solo ids elegibles del formato y proveedor solo en compras', () => {
    render(<ReportDownloadsPanel />)
    fireEvent.click(checkbox('Libro de ventas'))
    fireEvent.click(checkbox('Ventas diarias'))
    fireEvent.click(checkbox('^Seleccionar todos los reportes de Compras$'))
    fireEvent.click(button('Proveedor para los reportes de compras'))
    fireEvent.click(radio('CSV'))
    expect(screen.getByText('1 reporte elegido no está disponible en CSV.')).toBeInTheDocument()
    fireEvent.click(button('Generar 2 reportes'))

    expect(mockExport.submit).toHaveBeenCalledTimes(1)
    expect(lastSubmit()).toEqual(expect.objectContaining({
      format: 'CSV',
      reportIds: ['sales.daily', 'purchases.invoices'],
      timezone: 'America/Bogota',
      filters: { 'purchases.invoices': { thirdPartyId: ['7'] } }
    }))
  })

  it('proveedor: se limpia cuando ya no queda ningún reporte de compras', () => {
    render(<ReportDownloadsPanel />)
    fireEvent.click(checkbox('^Seleccionar todos los reportes de Compras$'))
    const supplier = () => button('Proveedor para los reportes de compras')
    fireEvent.click(supplier())
    expect(supplier()).toHaveAttribute('data-value', '7')
    fireEvent.click(checkbox('^Seleccionar todos los reportes de Compras$'))
    expect(screen.queryByRole('button', { name: 'Proveedor para los reportes de compras' })).toBeNull()
    fireEvent.click(checkbox('^Seleccionar todos los reportes de Compras$'))
    expect(supplier()).toHaveAttribute('data-value', '')
  })

  it('proveedor: un catálogo vacío por error de red no lo borra', () => {
    const { rerender } = render(<ReportDownloadsPanel />)
    fireEvent.click(checkbox('^Seleccionar todos los reportes de Compras$'))
    fireEvent.click(button('Proveedor para los reportes de compras'))
    mockCatalog.categories = []
    mockCatalog.error = new Error('Failed to fetch')
    rerender(<ReportDownloadsPanel />)
    expect(screen.getByText('No se pudo cargar la lista de reportes')).toBeInTheDocument()
    expect(screen.queryByText(/no está disponible en/)).toBeNull()
    expect(screen.queryByText(/reportes en el catálogo/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Seleccionar todos' })).toBeNull()
    mockCatalog.categories = CATEGORIES
    mockCatalog.error = null
    rerender(<ReportDownloadsPanel />)
    expect(button('Proveedor para los reportes de compras')).toHaveAttribute('data-value', '7')
  })

  it('clics repetidos mientras la solicitud está en curso envían una sola vez', async () => {
    let resolve: () => void = () => undefined
    mockExport.submit.mockImplementation(() => new Promise<undefined>(done => { resolve = () => done(undefined) }))
    render(<ReportDownloadsPanel />)
    fireEvent.click(checkbox('Ventas diarias'))
    const generate = button('Generar 1 reporte')
    fireEvent.click(generate)
    fireEvent.click(generate)
    fireEvent.click(generate)
    expect(mockExport.submit).toHaveBeenCalledTimes(1)
    await act(async () => { resolve() })
    fireEvent.click(button('Generar 1 reporte'))
    expect(mockExport.submit).toHaveBeenCalledTimes(2)
  })

  it('el botón queda bloqueado mientras se solicita o se genera', () => {
    mockExport.isProcessing = true
    mockExport.activeJob = job({ status: 'PROCESSING', progress: 40, stage: 'Procesando 1/2' })
    mockExport.progress = 40
    render(<ReportDownloadsPanel />)
    fireEvent.click(checkbox('Ventas diarias'))
    expect(button('Generando…')).toBeDisabled()
    expect(screen.getByRole('progressbar', { name: 'Porcentaje de generación' })).toHaveAttribute('value', '40')
    fireEvent.click(button('Cancelar generación'))
    expect(mockExport.cancel).toHaveBeenCalledWith('job-1')
  })

  it('muestra el error de generación', () => {
    mockExport.error = 'El servidor rechazó la solicitud.'
    render(<ReportDownloadsPanel />)
    expect(screen.getByRole('alert')).toHaveTextContent('El servidor rechazó la solicitud.')
  })

  describe('historial', () => {
    it('sin registros muestra el estado vacío, no un error', () => {
      render(<ReportDownloadsPanel />)
      expect(within(history()).getByText('Aún no has generado reportes')).toBeInTheDocument()
      expect(within(history()).queryByText('No se pudo consultar el historial')).toBeNull()
    })

    it('un error de consulta se distingue del vacío y permite reintentar', () => {
      mockExport.recentError = new Error('Failed to fetch')
      render(<ReportDownloadsPanel />)
      expect(within(history()).getByText('No se pudo consultar el historial')).toBeInTheDocument()
      expect(within(history()).queryByText('Aún no has generado reportes')).toBeNull()
      fireEvent.click(within(history()).getByRole('button', { name: 'Reintentar' }))
      expect(mockExport.refetchRecent).toHaveBeenCalledTimes(1)
    })

    it('descarga, reintenta y cancela según el estado de cada solicitud', () => {
      const done = job({ id: 'done', expiresAt: '2999-01-01T00:00:00.000Z' })
      mockExport.recentRequests = [done, job({ id: 'bad', status: 'FAILED', fileName: null }), job({ id: 'run', status: 'PROCESSING', fileName: null, progress: 30 })]
      render(<ReportDownloadsPanel />)
      const rows = within(history()).getAllByRole('row')
      expect(rows).toHaveLength(3)

      fireEvent.click(within(rows[0]).getByRole('button', { name: /Descargar reporte/ }))
      expect(mockExport.downloadReport).toHaveBeenCalledWith(done)
      expect(within(rows[0]).getByText(/Disponible hasta/)).toBeInTheDocument()

      fireEvent.click(within(rows[1]).getByRole('button', { name: 'Reintentar generación del reporte bad' }))
      expect(mockExport.retry).toHaveBeenCalledWith('bad')
      expect(within(rows[1]).queryByRole('button', { name: /Descargar/ })).toBeNull()

      fireEvent.click(within(rows[2]).getByRole('button', { name: 'Cancelar reporte run' }))
      expect(mockExport.cancel).toHaveBeenCalledWith('run')
    })

    it('no permite reintentar mientras otro reporte se genera o se solicita', () => {
      mockExport.recentRequests = [job({ id: 'bad', status: 'FAILED', fileName: null })]
      mockExport.isProcessing = true
      const { unmount } = render(<ReportDownloadsPanel />)
      const retryButton = within(history()).getByRole('button', { name: 'Reintentar generación del reporte bad' })
      expect(retryButton).toBeDisabled()
      fireEvent.click(retryButton)
      expect(mockExport.retry).not.toHaveBeenCalled()
      unmount()

      mockExport.isProcessing = false
      mockExport.isSubmitting = true
      render(<ReportDownloadsPanel />)
      expect(within(history()).getByRole('button', { name: 'Reintentar generación del reporte bad' })).toBeDisabled()
    })

    it('un archivo vencido no ofrece descarga', () => {
      mockExport.recentRequests = [job({ expiresAt: '2000-01-01T00:00:00.000Z' })]
      render(<ReportDownloadsPanel />)
      expect(within(history()).getByText('Expirado')).toBeInTheDocument()
      expect(within(history()).getByText('Archivo vencido.')).toBeInTheDocument()
      expect(within(history()).queryByRole('button', { name: /Descargar/ })).toBeNull()
    })

    it('el archivo pasa a vencido sin recargar cuando llega su hora', () => {
      jest.useFakeTimers()
      try {
        jest.setSystemTime(new Date('2026-02-01T10:00:00.000Z'))
        mockExport.recentRequests = [job({ expiresAt: '2026-02-01T10:00:05.000Z' })]
        render(<ReportDownloadsPanel />)
        expect(within(history()).getByRole('button', { name: /Descargar/ })).toBeInTheDocument()
        act(() => { jest.advanceTimersByTime(6000) })
        expect(within(history()).queryByRole('button', { name: /Descargar/ })).toBeNull()
        expect(within(history()).getByText('Expirado')).toBeInTheDocument()
      } finally {
        jest.useRealTimers()
      }
    })

    it('un reporte con 0 filas lo indica', () => {
      mockExport.recentRequests = [job({ recordsProcessed: 0 })]
      render(<ReportDownloadsPanel />)
      expect(within(history()).getByText('0 filas de datos')).toBeInTheDocument()
    })
  })
})
