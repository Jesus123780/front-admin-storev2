import { ApolloError } from '@apollo/client'
import {
 fireEvent, render, screen, waitFor
} from '@testing-library/react'
import React from 'react'

import { ClientsView } from './index'

const mockPush = jest.fn()
let mockFiscalEnabled = false
jest.mock('../fiscal/CustomerFiscalDialog', () => ({ CustomerFiscalDialog: ({ client }: { client: { cliId: string } }) => <div>datos fiscales de {client.cliId}</div> }))
const mockNotify = jest.fn()
const mockAllowed = new Set<string>()
const mockListCalls: Array<Record<string, unknown>> = []
const mockRefetch = jest.fn(() => Promise.resolve({}))
const mockSetStatus = jest.fn()
const mockDelete = jest.fn()
const mockEdit = jest.fn()
const mockCreate = jest.fn()
const mockList: {
  clients: Array<Record<string, unknown>>
  loading: boolean
  error: unknown
  counts: { active: number, inactive: number } | null
  pagination: { currentPage: number, totalPages: number, totalRecords: number } | null
} = { clients: [], loading: false, error: null, counts: null, pagination: null }

jest.mock('next/navigation', () => ({ useRouter: () => ({ push: (...args: unknown[]) => mockPush(...args) }) }))

jest.mock('../../context/AccessContext', () => ({
  useAccess: () => ({
    ready: true,
    canOperation: (name: string) => mockAllowed.has(name)
  })
}))

jest.mock('../../context/Context', () => {
  const React = jest.requireActual<typeof import('react')>('react')
  return {
    Context: React.createContext({ sendNotification: (...args: unknown[]) => mockNotify(...args) })
  }
})

jest.mock('npm-pkg-hook', () => ({
  CLIENT_STATE: { INACTIVE: 0, ACTIVE: 1, DELETED: -1 },
  useGetClients: (args: Record<string, unknown>) => {
    mockListCalls.push(args)
    return [
      mockList.clients,
      {
        loading: mockList.loading,
        buttonLoading: false,
        error: mockList.error,
        pagination: mockList.pagination,
        counts: mockList.counts,
        refetch: mockRefetch
      }
    ]
  },
  useSetClientStatus: () => [(...args: unknown[]) => mockSetStatus(...args), { loading: false }],
  useFiscalEnabled: () => mockFiscalEnabled,
  useDeleteClients: () => [(...args: unknown[]) => mockDelete(...args), { loading: false }],
  useEditClient: () => [(...args: unknown[]) => mockEdit(...args), { loading: false }],
  useCreateClient: () => [(...args: unknown[]) => mockCreate(...args), { loading: false }],
  useColorByLetters: () => ({
    color: '#111',
    bgColor: '#eee',
    borderColor: '#999',
    getCustomColors: () => ({ key: 0, color: '#111', borderColor: '#999', bgColor: '#eee' })
  })
}))

const ana = {
  cliId: 'c1',
  clientName: 'Ana',
  clientLastName: 'Gómez',
  ccClient: '1001',
  clientNumber: '3001234567',
  ClientAddress: 'Mesa 4',
  gender: 1,
  clState: 1,
  createAt: '2026-12-01T10:00:00.000Z',
  updateAt: '2026-12-01T10:00:00.000Z'
}

const luis = { ...ana, cliId: 'c2', clientName: 'Luis', clientLastName: 'Pérez', ccClient: '2002', clState: 0 }

const allowAll = () => {
  ['createClients', 'editOneClient', 'setClientStatus', 'deleteClient'].forEach(name => mockAllowed.add(name))
}

const renderView = (status: 'active' | 'inactive' = 'active') => render(<ClientsView status={status} />)

beforeEach(() => {
  jest.clearAllMocks()
  mockAllowed.clear()
  allowAll()
  mockList.clients = [ana, luis]
  mockList.loading = false
  mockList.error = null
  mockList.counts = { active: 1, inactive: 1 }
  mockList.pagination = { currentPage: 1, totalPages: 1, totalRecords: 2 }
  mockSetStatus.mockResolvedValue({ data: { setClientStatus: { success: true, message: 'Cliente desactivado con éxito' } } })
  mockDelete.mockResolvedValue({ data: { deleteClient: { success: true, message: 'Cliente eliminado con éxito' } } })
  mockEdit.mockResolvedValue({ data: { editOneClient: { success: true, message: 'Cliente actualizado con éxito' } } })
  mockCreate.mockResolvedValue({ data: { createClients: { success: true, message: 'Cliente registrado' } } })
})

describe('navegación por estado (sincronizada con la ruta)', () => {
  it('muestra contadores por estado y navega a /clients/inactive al elegir Inactivos', () => {
    renderView('active')
    expect(screen.getByLabelText('1 activos')).toBeInTheDocument()
    expect(screen.getByLabelText('1 inactivos')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Inactivos'))
    expect(mockPush).toHaveBeenCalledWith('/clients/inactive')
  })

  it('consulta el estado de la ruta y solicita contadores', () => {
    renderView('inactive')
    const last = mockListCalls[mockListCalls.length - 1]
    expect(last).toMatchObject({ status: 'inactive', withCounts: true, max: 30, page: 1 })
  })

  it('no navega si se selecciona el estado ya activo', () => {
    renderView('active')
    fireEvent.click(screen.getByText('Activos'))
    expect(mockPush).not.toHaveBeenCalled()
  })
})

describe('acciones por fila y permisos', () => {
  it('ofrece los datos para factura solo con la facturación electrónica activa y permiso', () => {
    const { unmount } = renderView('active')
    expect(screen.queryAllByRole('button', { name: /Datos para factura/ })).toHaveLength(0)
    unmount()
    mockFiscalEnabled = true
    try {
      mockAllowed.add('setFiscalCustomer')
      renderView('active')
      fireEvent.click(screen.getAllByRole('button', { name: /Datos para factura/ })[0])
      expect(screen.getByText(/datos fiscales de/)).toBeInTheDocument()
    } finally { mockFiscalEnabled = false }
  })

  it('muestra desactivar a activos y reactivar a inactivos', () => {
    renderView('active')
    expect(screen.getByRole('button', { name: 'Desactivar Ana Gómez' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reactivar Luis Pérez' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reactivar Ana Gómez' })).not.toBeInTheDocument()
  })

  it('oculta las acciones para las que el usuario no tiene permiso', () => {
    mockAllowed.clear()
    renderView('active')
    expect(screen.queryByRole('button', { name: 'Desactivar Ana Gómez' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar Ana Gómez' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar Ana Gómez' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ver detalles de Ana Gómez' })).toBeInTheDocument()
  })

  it('no ejecuta el alta sin permiso de creación', () => {
    mockAllowed.delete('createClients')
    mockList.clients = []
    mockList.counts = { active: 0, inactive: 0 }
    mockList.pagination = { currentPage: 1, totalPages: 1, totalRecords: 0 }
    renderView('active')
    expect(screen.queryByRole('button', { name: /Nuevo cliente/ })).not.toBeInTheDocument()
  })

  it('abre el detalle en solo lectura sin ejecutar mutaciones', () => {
    renderView('active')
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalles de Ana Gómez' }))
    expect(screen.getByText('Detalle del cliente')).toBeInTheDocument()
    expect(screen.getByText('1001')).toBeInTheDocument()
    expect(screen.getByText('Disponible en punto de venta')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '3001234567' })).toHaveAttribute('href', 'tel:3001234567')
    expect(mockEdit).not.toHaveBeenCalled()
    expect(mockSetStatus).not.toHaveBeenCalled()
  })
})

describe('desactivar, reactivar y eliminar (con confirmación)', () => {
  it('desactiva tras confirmar y envía clState 0 al backend', async () => {
    renderView('active')
    fireEvent.click(screen.getByRole('button', { name: 'Desactivar Ana Gómez' }))
    expect(screen.getByText('Desactivar cliente')).toBeInTheDocument()
    expect(screen.getByText(/se conservan/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Desactivar' }))
    await waitFor(() => expect(mockSetStatus).toHaveBeenCalledWith({ variables: { cliId: 'c1', clState: 0 } }))
    await waitFor(() => expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({ backgroundColor: 'success' })))
  })

  it('reactiva con clState 1 sin crear registros', async () => {
    renderView('inactive')
    fireEvent.click(screen.getByRole('button', { name: 'Reactivar Luis Pérez' }))
    fireEvent.click(screen.getByRole('button', { name: 'Reactivar' }))
    await waitFor(() => expect(mockSetStatus).toHaveBeenCalledWith({ variables: { cliId: 'c2', clState: 1 } }))
    expect(mockCreate).not.toHaveBeenCalled()
  })

  it('informa el motivo cuando eliminar está restringido por historial', async () => {
    mockDelete.mockResolvedValueOnce({
      data: { deleteClient: { success: false, code: 'HAS_HISTORY', message: 'El cliente tiene ventas asociadas y no puede eliminarse.' } }
    })
    renderView('active')
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Ana Gómez' }))
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }))

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith({ variables: { cliId: 'c1', clState: -1 } }))
    await waitFor(() => expect(mockNotify).toHaveBeenCalledWith(expect.objectContaining({
      backgroundColor: 'error',
      description: 'El cliente tiene ventas asociadas y no puede eliminarse.'
    })))
  })

  it('no elimina si el usuario cancela la confirmación', () => {
    renderView('active')
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar Ana Gómez' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(mockDelete).not.toHaveBeenCalled()
  })
})

describe('edición', () => {
  it('precarga datos, bloquea guardar sin cambios y envía la versión conocida', async () => {
    renderView('active')
    fireEvent.click(screen.getByRole('button', { name: 'Editar Ana Gómez' }))

    // Sin cambios reales no se envía nada al backend.
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('No hay cambios para guardar.')).toBeInTheDocument()
    expect(mockEdit).not.toHaveBeenCalled()

    fireEvent.change(screen.getByDisplayValue('Ana'), { target: { value: 'Ana B' } })

    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(mockEdit).toHaveBeenCalledTimes(1))
    expect(mockEdit.mock.calls[0][0]).toMatchObject({
      variables: {
        input: expect.objectContaining({ cliId: 'c1', clientName: 'Ana B', updateAt: ana.updateAt })
      }
    })
  })

  it('muestra error de validación del backend sin cerrar el diálogo', async () => {
    renderView('active')
    fireEvent.click(screen.getByRole('button', { name: 'Editar Ana Gómez' }))
    fireEvent.change(screen.getByDisplayValue('Ana'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('El nombre es obligatorio')).toBeInTheDocument()
    expect(mockEdit).not.toHaveBeenCalled()
  })

  it('ante conflicto de concurrencia recarga la lista', async () => {
    mockEdit.mockResolvedValueOnce({
      data: { editOneClient: { success: false, code: 'CONFLICT', message: 'Cambió' } }
    })
    renderView('active')
    fireEvent.click(screen.getByRole('button', { name: 'Editar Ana Gómez' }))
    fireEvent.change(screen.getByDisplayValue('Ana'), { target: { value: 'Ana B' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    await waitFor(() => expect(mockRefetch).toHaveBeenCalled())
  })

  it('evita el doble envío mientras la mutación está en curso', async () => {
    let resolve: (value: unknown) => void = () => {}
    mockEdit.mockImplementation(() => new Promise(r => { resolve = r }))
    renderView('active')
    fireEvent.click(screen.getByRole('button', { name: 'Editar Ana Gómez' }))
    fireEvent.change(screen.getByDisplayValue('Ana'), { target: { value: 'Ana B' } })

    const save = screen.getByRole('button', { name: 'Guardar cambios' })
    fireEvent.click(save)
    fireEvent.click(save)
    fireEvent.click(save)
    await waitFor(() => expect(mockEdit).toHaveBeenCalled())

    expect(mockEdit).toHaveBeenCalledTimes(1)
    resolve({ data: { editOneClient: { success: true, message: 'ok' } } })
    await waitFor(() => expect(screen.queryByText('Editar cliente')).not.toBeInTheDocument())
  })
})

describe('creación', () => {
  it('registra un cliente nuevo y cierra el diálogo tras la confirmación del backend', async () => {
    renderView('active')
    fireEvent.click(screen.getByRole('button', { name: /Nuevo cliente/ }))
    fireEvent.change(screen.getByRole('textbox', { name: /Nombre/ }), { target: { value: 'Marta' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar cliente' }))

    await waitFor(() => expect(mockCreate).toHaveBeenCalledWith({
      variables: { input: expect.objectContaining({ clientName: 'Marta', gender: 1 }) }
    }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Guardar cliente' })).not.toBeInTheDocument())
  })
})

describe('estados de pantalla', () => {
  it('distingue lista vacía de búsqueda sin resultados', () => {
    mockList.clients = []
    mockList.counts = { active: 0, inactive: 0 }
    mockList.pagination = { currentPage: 1, totalPages: 1, totalRecords: 0 }
    const { unmount } = renderView('active')
    expect(screen.getByText('Aún no hay clientes activos')).toBeInTheDocument()
    unmount()

    renderView('active')
    fireEvent.change(screen.getByPlaceholderText(/Buscar por nombre/), { target: { value: 'zzz' } })
    expect(screen.getByText('Sin resultados')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Limpiar filtros' }).length).toBeGreaterThan(0)
  })

  it('muestra esqueleto durante la carga inicial', () => {
    mockList.clients = []
    mockList.loading = true
    mockList.pagination = null
    renderView('active')
    expect(screen.getByLabelText('Cargando clientes')).toBeInTheDocument()
  })

  it('explica cuando el backend local no responde, con reintento', () => {
    mockList.clients = []
    mockList.error = new ApolloError({ networkError: new Error('ECONNREFUSED') })
    mockList.pagination = null
    renderView('active')
    expect(screen.getByText(/No hay conexión con el servidor local/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(mockRefetch).toHaveBeenCalled()
  })

  it('no navega al hacer clic en la fila', () => {
    renderView('active')
    fireEvent.click(screen.getByText('Ana Gómez'))
    expect(mockPush).not.toHaveBeenCalled()
    expect(screen.getByRole('group', { name: 'Acciones de Ana Gómez' })).toBeInTheDocument()
  })
})

describe('copiar datos', () => {
  it('ofrece copiar nombre, documento, teléfono, fecha y nota en cada fila', () => {
    renderView('active')
    for (const field of ['nombre', 'documento', 'teléfono', 'fecha de registro', 'dirección o nota']) {
      expect(screen.getByRole('button', { name: `Copiar ${field} de Ana Gómez` })).toBeInTheDocument()
    }
  })

  it('copia el valor sin formato y no abre ningún diálogo ni navega', async () => {
    const writeText = jest.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    renderView('active')

    fireEvent.click(screen.getByRole('button', { name: 'Copiar documento de Ana Gómez' }))

    await waitFor(() => expect(writeText).toHaveBeenCalledWith('1001'))
    expect(mockPush).not.toHaveBeenCalled()
    expect(screen.queryByText('Detalle del cliente')).not.toBeInTheDocument()
  })

  it('en el detalle ofrece copiar cada dato existente y omite los vacíos', () => {
    mockList.clients = [{ ...ana, ClientAddress: null }]
    renderView('active')
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalles de Ana Gómez' }))

    for (const label of ['Copiar nombre', 'Copiar teléfono', 'Copiar documento', 'Copiar género', 'Copiar cliente desde', 'Copiar última modificación']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: 'Copiar dirección o nota' })).not.toBeInTheDocument()
  })

  it.each([
    ['cargando', { loading: true, error: null }],
    ['con error', { loading: false, error: new Error('sin red') }]
  ])('%s sin datos no afirma que hay cero clientes', (_name, state) => {
    Object.assign(mockList, state, { clients: [], counts: null, pagination: null })
    renderView('active')
    expect(screen.queryByText('0 activos')).not.toBeInTheDocument()
    expect(screen.queryByText('0 resultados')).not.toBeInTheDocument()
  })

  it('con cero clientes confirmados sí lo dice', () => {
    Object.assign(mockList, { clients: [], pagination: { currentPage: 1, totalPages: 1, totalRecords: 0 } })
    renderView('active')
    expect(screen.getByText('0 activos')).toBeInTheDocument()
  })
})
