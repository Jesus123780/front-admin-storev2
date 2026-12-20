import {
  fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import PrintersSettings from './index'

jest.mock('./ReceiptTemplate', () => ({ __esModule: true, default: () => null }))

const profile = { widthDots: 384, codePage: 'cp850', codePageId: 2, cut: 'full', cutFeed: 3, autoCut: 'if-missing', drawer: false, raster: 'gs-v0', qr: 'native', kanjiOff: true, dither: 'threshold', threshold: 128 }
const dev = (name: string, extra: Record<string, unknown> = {}) => ({
  name, alias: null, transport: 'cups', removable: true, transient: false, hidden: false, description: '', protocol: 'escpos', model: null, state: 'ready', reasons: [],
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
  AwesomeModal: ({ show, children, onCancel, onConfirm, confirm }: { show: boolean, children: React.ReactNode, onCancel: () => void, onConfirm: () => void, confirm: string }) => show
    ? <div><button onClick={onCancel} type='button'>Cancelar</button><button onClick={onConfirm} type='button'>{confirm}</button>{children}</div>
    : null,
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
  it('clear queue: only printers with pending jobs, asks first and sends the printer name', async () => {
    mutations.ClearPrinterQueue = jest.fn(async () => ({ data: { clearPrinterQueue: { ...overview!, devices: [dev('Xprinter'), dev('Cocina', { state: 'stopped', pendingJobs: 0 })] } } }))
    render(<PrintersSettings />)
    expect(screen.getAllByRole('button', { name: 'Limpiar cola' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar cola' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Se cancelarán los 10 trabajos pendientes de Cocina')
    expect(mutations.ClearPrinterQueue).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'Limpiar cola' })[1])
    await waitFor(() => expect(mutations.ClearPrinterQueue).toHaveBeenCalledWith({ variables: { name: 'Cocina' } }))
    await waitFor(() => expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cola limpiada', backgroundColor: 'success' })))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
  it('clear queue: cancelling the confirmation sends nothing; without permission the button is disabled; a failure is reported and keeps the dialog', async () => {
    render(<PrintersSettings />)
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar cola' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(mutations.ClearPrinterQueue).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Limpiar cola' }))
    mutations.ClearPrinterQueue = jest.fn(async () => { throw new Error('boom') })
    fireEvent.click(screen.getAllByRole('button', { name: 'Limpiar cola' })[1])
    await waitFor(() => expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ backgroundColor: 'error' })))
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
  })
  it('remove printer: asks first, sends the name, and only for printers installed in the OS', async () => {
    mutations.RemovePrinter = jest.fn(async () => ({ data: { removePrinter: { ...overview!, devices: [dev('Xprinter')] } } }))
    overview = { ...overview!, devices: [...(overview!.devices as unknown[]), dev('Red', { transport: 'tcp', removable: false })] as never }
    render(<PrintersSettings />)
    expect(screen.getAllByRole('button', { name: 'Eliminar' })).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: 'Eliminar' })[1])
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Se eliminará Cocina')
    expect(mutations.RemovePrinter).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar impresora' }))
    await waitFor(() => expect(mutations.RemovePrinter).toHaveBeenCalledWith({ variables: { name: 'Cocina' } }))
    await waitFor(() => expect(sendNotification).toHaveBeenCalledWith(expect.objectContaining({ title: 'Impresora eliminada', backgroundColor: 'success' })))
  })
  it('network copy: shows the note, hides it with its name and lists it again from the hidden section', async () => {
    overview = { ...overview!, devices: [dev('Xprinter', { isSystemDefault: true }), dev('Copia', { transient: true, removable: false })] }
    mutations.SetPrinterHidden = jest.fn(async () => ({ data: { setPrinterHidden: { ...overview!, devices: [dev('Xprinter'), dev('Copia', { transient: true, removable: false, hidden: true })] } } }))
    render(<PrintersSettings />)
    expect(screen.getByText('Copia de red de la impresora original; no se puede eliminar.')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Ocultar' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar' }))
    await waitFor(() => expect(mutations.SetPrinterHidden).toHaveBeenCalledWith({ variables: { name: 'Copia', hidden: true } }))
  })
  it('hidden printers are listed apart with a Mostrar action', async () => {
    overview = { ...overview!, devices: [dev('Xprinter', { isSystemDefault: true }), dev('Copia', { transient: true, removable: false, hidden: true })] }
    render(<PrintersSettings />)
    expect(screen.getByText('Impresoras ocultas')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Configurar Copia' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar' }))
    await waitFor(() => expect(mutations.SetPrinterHidden).toHaveBeenCalledWith({ variables: { name: 'Copia', hidden: false } }))
  })
  it('clear queue is disabled without settings:update', () => {
    canEdit = false
    render(<PrintersSettings />)
    expect(screen.getByRole('button', { name: 'Limpiar cola' })).toBeDisabled()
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
