import {
  fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import PrintersSettings from './index'

jest.mock('./ReceiptTemplate', () => ({ __esModule: true, default: () => null }))

const profile = { widthDots: 384, codePage: 'cp850', codePageId: 2, cut: 'full', cutFeed: 3, autoCut: 'if-missing', drawer: false, raster: 'gs-v0', qr: 'native', kanjiOff: true, dither: 'threshold', threshold: 128 }
const dev = (name: string, extra: Record<string, unknown> = {}) => ({
  name, alias: null, transport: 'cups', description: '', protocol: 'escpos', model: null, state: 'ready', reasons: [],
  isSystemDefault: false, isConfiguredDefault: false, eligible: true, listed: true, roles: [], configuredKeys: [], provenance: [], profile, ...extra
})
let overview: Record<string, unknown> | undefined
const mutations: Record<string, jest.Mock> = {}
const sendNotification = jest.fn()
let canEdit = true
const mockButtonLabels: string[] = []
let queryError: Error | undefined
const refetch = jest.fn(async () => ({}))

jest.mock('@apollo/client', () => ({
  ...jest.requireActual('@apollo/client'),
  useQuery: () => ({ data: overview ? { printerOverview: overview } : undefined, loading: false, error: queryError, refetch }),
  useMutation: (doc: { definitions: Array<{ kind: string, name?: { value: string } }> }) => {
    const name = doc.definitions.find(d => d.kind === 'OperationDefinition')?.name?.value ?? ''
    mutations[name] ??= jest.fn(async () => ({ data: {} }))
    return [mutations[name]]
  }
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ can: () => canEdit }) }))
jest.mock('../../../context/Context', () => {
  const { createContext } = jest.requireActual('react')
  return { Context: createContext({ sendNotification: (...a: unknown[]) => sendNotification(...a) }) }
})
// Minimal doubles: the panel exposes onChange/onReset through buttons.
jest.mock('pkg-components', () => ({
  Button: ({ children, onClick, disabled }: { children: React.ReactNode, onClick?: () => void, disabled?: boolean }) => {
    mockButtonLabels.push(String(children))
    return <button disabled={disabled} onClick={onClick} type='button'>{children}</button>
  },
  StatusTag: ({ label }: { label: string }) => <span>{label}</span>,
  EmptyData: ({ title, description }: { title?: string, description?: string }) => <div><p>{title}</p><p>{description}</p></div>,
  SettingsPanel: ({ badge, onChange, onReset, readOnly, values, status }: { badge?: string, onChange: (k: string, v: unknown) => void, onReset?: (k: string[]) => void, readOnly?: boolean, values: Record<string, unknown>, status?: Record<string, string | undefined> }) => (
    <section aria-label={badge ?? 'asignaciones'} data-readonly={readOnly}>
      <output>{JSON.stringify(values)}</output>
      <p>estado {JSON.stringify(status ?? {})}</p>
      <button onClick={() => onChange(badge ? 'widthDots' : 'role:kitchen', badge ? '576' : 'Cocina')} type='button'>cambiar {badge ?? 'asignación'}</button>
      {!badge && <button onClick={() => onChange('defaultPrinter', 'Cocina')} type='button'>cambiar predeterminada</button>}
      {onReset && <button onClick={() => onReset(['widthDots'])} type='button'>restablecer {badge}</button>}
    </section>
  )
}))

beforeEach(() => {
  canEdit = true
  for (const k of Object.keys(mutations)) {delete mutations[k]}
  sendNotification.mockReset()
  refetch.mockClear()
  mockButtonLabels.length = 0
  queryError = undefined
  overview = {
    available: true, port: 8000, defaultPrinter: null, effectivePrinter: 'Xprinter', message: null, driverErrors: [], roles: [],
    devices: [dev('Xprinter', { isSystemDefault: true }), dev('Cocina', { state: 'stopped', reasons: ['paused'], pendingJobs: 10 }), dev('Office', { protocol: 'office', eligible: false, listed: false })]
  }
})

describe('PrintersSettings', () => {
  it('lists compatible printers with state, marks the one used by default and lists the rest apart', () => {
    render(<PrintersSettings />)
    expect(screen.getByRole('button', { name: 'Configurar Xprinter' })).toBeInTheDocument()
    expect(screen.getByText('Se usa por defecto')).toBeInTheDocument()
    expect(screen.getByText('En pausa')).toBeInTheDocument()
    expect(screen.getByText('10 trabajos pendientes en la cola')).toBeInTheDocument()
    expect(screen.getByText('Cola en pausa en el sistema')).toBeInTheDocument()
    expect(screen.getByText('Office')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Xprinter' })).toBeInTheDocument()
  })
  it('saves a profile change for the selected printer as typed input', async () => {
    render(<PrintersSettings />)
    fireEvent.click(screen.getByRole('button', { name: 'Configurar Cocina' }))
    fireEvent.click(screen.getByRole('button', { name: 'cambiar Cocina' }))
    await waitFor(() => expect(mutations.SavePrinterSettings).toHaveBeenCalledWith({ variables: { input: { name: 'Cocina', profile: { widthDots: 576 } } } }))
  })
  it('reset sends resetKeys; role assignment uses the role mutation', async () => {
    render(<PrintersSettings />)
    fireEvent.click(screen.getByRole('button', { name: 'restablecer Xprinter' }))
    await waitFor(() => expect(mutations.SavePrinterSettings).toHaveBeenCalledWith({ variables: { input: { name: 'Xprinter', resetKeys: ['widthDots'] } } }))
    fireEvent.click(screen.getByRole('button', { name: 'cambiar asignación' }))
    await waitFor(() => expect(mutations.AssignPrinterRole).toHaveBeenCalledWith({ variables: { role: 'kitchen', name: 'Cocina' } }))
  })
  it('test print reports an explicit failure, never a false success', async () => {
    mutations.PrintTestTicket = jest.fn(async () => ({ data: { printTestTicket: { success: false, code: 'PRINTER_STOPPED', message: 'x', uncertain: false } } }))
    render(<PrintersSettings />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Imprimir prueba' })[1])
    await waitFor(() => expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cola de impresión en pausa', description: expect.stringMatching(/Impresoras y escáneres.*Revisa los trabajos pendientes.*Reanudar/), backgroundColor: 'error' })))
  })
  it('without settings:update the panels are read-only and test print is disabled', () => {
    canEdit = false
    render(<PrintersSettings />)
    expect(screen.getByRole('region', { name: 'Xprinter' })).toHaveAttribute('data-readonly', 'true')
    expect(screen.getAllByRole('button', { name: 'Imprimir prueba' })[0]).toBeDisabled()
  })
  it('explains when there are no compatible printers or the print server is not on this machine', () => {
    overview = { ...overview!, devices: [], effectivePrinter: null }
    const { unmount } = render(<PrintersSettings />)
    expect(screen.getByText('No hay impresoras de tickets')).toBeInTheDocument()
    unmount()
    overview = { ...overview!, available: false, message: 'El servidor de impresión no está activo en este equipo.' }
    render(<PrintersSettings />)
    expect(screen.getByText('Impresión no disponible en este equipo')).toBeInTheDocument()
  })
  it('test print does not refetch the overview (state comes from mutation results)', async () => {
    mutations.PrintTestTicket = jest.fn(async () => ({ data: { printTestTicket: { success: true, message: 'ok', uncertain: false } } }))
    render(<PrintersSettings />)
    fireEvent.click(screen.getAllByRole('button', { name: 'Imprimir prueba' })[0])
    await waitFor(() => expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Prueba enviada', backgroundColor: 'success' })))
    expect(refetch).not.toHaveBeenCalled()
  })
  it('query error: full-page Spanish message only when nothing is loaded; never the raw technical message', async () => {
    queryError = new Error('Network error: Failed to fetch')
    overview = undefined
    const { unmount } = render(<PrintersSettings />)
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo consultar las impresoras.')
    expect(screen.queryByText(/Failed to fetch/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(refetch).toHaveBeenCalledTimes(1)
    unmount()
    overview = { available: true, port: 8000, defaultPrinter: null, effectivePrinter: 'Xprinter', message: null, driverErrors: [], roles: [], devices: [dev('Xprinter')] }
    render(<PrintersSettings />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Xprinter' })).toBeInTheDocument()
  })
  it('field status is per printer: a save on A (even a late one) never marks B as saved', async () => {
    let resolveSave: (v: unknown) => void = () => undefined
    mutations.SavePrinterSettings = jest.fn(() => new Promise(r => { resolveSave = r }))
    render(<PrintersSettings />)
    fireEvent.click(screen.getByRole('button', { name: 'cambiar Xprinter' }))
    expect(screen.getByRole('region', { name: 'Xprinter' })).toHaveTextContent('estado {"widthDots":"saving"}')
    fireEvent.click(screen.getByRole('button', { name: 'Configurar Cocina' }))
    resolveSave({ data: { savePrinterSettings: dev('Xprinter') } })
    await waitFor(() => expect(mutations.SavePrinterSettings).toHaveBeenCalledTimes(1))
    await screen.findByRole('region', { name: 'Cocina' })
    await new Promise(r => setTimeout(r, 0))
    expect(screen.getByRole('region', { name: 'Cocina' })).toHaveTextContent('estado {}')
    fireEvent.click(screen.getByRole('button', { name: 'Configurar Xprinter' }))
    await waitFor(() => expect(screen.getByRole('region', { name: 'Xprinter' })).toHaveTextContent('estado {"widthDots":"saved"}'))
  })
  describe('errorPolicy "all": a mutation resolved with { errors, data: null } is a failure, never "saved"', () => {
    const rejected = { errors: [{ message: 'La impresora no existe', extensions: { code: 'PRINTER_NOT_FOUND' } }], data: null }
    it.each([
      ['SavePrinterSettings', 'cambiar Xprinter', 'Xprinter', 'widthDots', 'No se guardó el cambio'],
      ['AssignPrinterRole', 'cambiar asignación', 'asignaciones', 'role:kitchen', 'No se guardó la asignación'],
      ['SetDefaultPrinter', 'cambiar predeterminada', 'asignaciones', 'defaultPrinter', 'No se guardó la asignación']
    ])('%s marks the field as error and notifies', async (mutation, button, region, key, title) => {
      mutations[mutation] = jest.fn(async () => rejected)
      render(<PrintersSettings />)
      fireEvent.click(screen.getByRole('button', { name: button }))
      await waitFor(() => expect(sendNotification).toHaveBeenCalledWith({ title, description: 'La impresora no existe', backgroundColor: 'error' }))
      expect(screen.getByRole('region', { name: region })).toHaveTextContent(`estado {"${key}":"error"}`)
    })
    it.each([
      ['SavePrinterSettings', 'restablecer Xprinter'],
      ['RefreshPrinters', 'Buscar impresoras'],
      ['PrintTestTicket', 'Imprimir prueba']
    ])('%s notifies instead of failing silently', async (mutation, button) => {
      mutations[mutation] = jest.fn(async () => rejected)
      render(<PrintersSettings />)
      fireEvent.click(screen.getAllByRole('button', { name: button })[0])
      await waitFor(() => expect(sendNotification).toHaveBeenCalledWith({ title: 'No se pudo completar', description: 'La impresora no existe', backgroundColor: 'error' }))
    })
    it('a resolved response without the expected field is not a success either', async () => {
      mutations.AssignPrinterRole = jest.fn(async () => ({ data: null }))
      render(<PrintersSettings />)
      fireEvent.click(screen.getByRole('button', { name: 'cambiar asignación' }))
      await waitFor(() => expect(screen.getByRole('region', { name: 'asignaciones' })).toHaveTextContent('estado {"role:kitchen":"error"}'))
    })
  })
  it('query with data and error (errorPolicy "all") still renders the printers', () => {
    queryError = new Error('parcial')
    render(<PrintersSettings />)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(mockButtonLabels).not.toContain('Reintentar') // not even for one render
    expect(screen.getByRole('region', { name: 'Xprinter' })).toBeInTheDocument()
  })
})
