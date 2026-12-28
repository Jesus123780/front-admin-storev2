import {
 act, fireEvent, render, screen, waitFor, within 
} from '@testing-library/react'
import type { DocumentNode, OperationDefinitionNode } from 'graphql'

import { BackupNotice } from '../../Layout/BackupNotice'
import BackupsSettings from './index'
import type { DataBackupStatus } from './queries'

const base: DataBackupStatus = {
  supported: true, isMainComputer: true, running: false, alert: 'NO_EXTERNAL', lastVerifiedAt: '2026-11-10T15:00:00.000Z', lastVerifiedBytes: 5 * 1024 * 1024,
  lastAttemptAt: '2026-11-10T15:00:00.000Z', lastError: null, copies: 3, freeBytes: 50 * 1024 ** 3, localFolder: '/Users/ana/app_data/backups', external: null
}
const folder = { path: '/Volumes/USB', sameDisk: false, configuredAt: '2026-11-09T15:00:00.000Z', configuredBy: 'Ana Prueba', lastVerifiedAt: '2026-11-10T15:00:00.000Z', lastAttemptAt: '2026-11-10T15:00:00.000Z', lastError: null }

let mockStatus: DataBackupStatus | undefined
let mockError: Error | undefined
let mockOwner = true
let mockPath = '/dashboard'
let mockSkipped = false
const mockCalls: Record<string, jest.Mock> = {}
const mockRefetch = jest.fn(async () => ({}))
const mockPolling = { startPolling: jest.fn(), stopPolling: jest.fn() }
const nameOf = (document: DocumentNode): string => (document.definitions.find(item => item.kind === 'OperationDefinition') as OperationDefinitionNode).name?.value ?? ''

/** Igual que el cliente de la aplicación (`mutate.errorPolicy: 'all'`): sin `errorPolicy: 'none'`, un rechazo se resuelve con `errors`. */
const mockLikeClient = (call: (...args: unknown[]) => Promise<unknown>, options?: { errorPolicy?: string }) => async (...args: unknown[]): Promise<unknown> =>
  await call(...args).catch((error: unknown) => { if (options?.errorPolicy === 'none') {throw error} return { data: null, errors: [error] } })

jest.mock('@apollo/client', () => ({
  ...jest.requireActual<object>('@apollo/client'),
  useQuery: (_document: unknown, options: { skip?: boolean }) => {
    mockSkipped = options.skip === true
    return { data: mockSkipped || !mockStatus ? undefined : { dataBackupStatus: mockStatus }, error: mockError, loading: false, refetch: mockRefetch, ...mockPolling }
  },
  useMutation: (document: DocumentNode, options?: { errorPolicy?: string }) => {
    const call = mockCalls[nameOf(document)] ??= jest.fn(async () => ({}))
    return [mockLikeClient(call, options), { loading: false }]
  }
}))
jest.mock('../../../context/AccessContext', () => ({ useAccess: () => ({ isOwner: mockOwner, ready: true }) }))
jest.mock('next/navigation', () => ({ usePathname: () => mockPath }))

const bridge = window as Window & { posBackups?: { pickFolder: jest.Mock }, posLogs?: { openFolder: jest.Mock } }

beforeEach(() => {
  for (const mock of Object.values(mockCalls)) {mock.mockReset().mockResolvedValue({})}
  mockRefetch.mockClear(); mockPolling.startPolling.mockClear()
  mockStatus = { ...base }; mockError = undefined; mockOwner = true; mockPath = '/dashboard'
  delete bridge.posBackups
  delete bridge.posLogs
  window.localStorage.clear()
})

describe('poco espacio en el equipo principal', () => {
  it('avisa en cualquier pantalla, sin poder posponerlo, y la de copias dice cuánto queda', () => {
    mockStatus = { ...base, alert: 'LOW_SPACE', freeBytes: 1.5 * 1024 ** 3 }
    mockPath = '/orders/create'
    const { unmount } = render(<BackupNotice idStore='s-1' />)
    expect(screen.getByRole('status').textContent).toContain('Queda poco espacio en el equipo principal')
    expect(screen.queryByRole('button', { name: 'Ahora no' })).toBeNull()
    unmount()
    render(<BackupsSettings />)
    expect(screen.getByText('1,5 GB')).toBeInTheDocument()
  })
})

describe('registros para soporte', () => {
  it('solo en la aplicación de escritorio; abre la carpeta y avisa si el sistema no pudo', async () => {
    const { unmount } = render(<BackupsSettings />)
    expect(screen.queryByText('Registros de este equipo')).toBeNull()
    unmount()
    const openFolder = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    bridge.posLogs = { openFolder }
    render(<BackupsSettings />)
    fireEvent.click(screen.getByText('Registros de este equipo'))
    fireEvent.click(screen.getByRole('button', { name: 'Abrir carpeta de registros' }))
    expect(await screen.findByText('No pudimos abrir la carpeta de registros.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir carpeta de registros' }))
    await waitFor(() => { expect(screen.queryByText('No pudimos abrir la carpeta de registros.')).toBeNull() })
    expect(openFolder).toHaveBeenCalledTimes(2)
  })
})

describe('pantalla de copias de seguridad', () => {
  it('no consulta ni muestra nada a quien no es propietario', () => {
    mockOwner = false
    render(<BackupsSettings />)
    expect(mockSkipped).toBe(true)
    expect(screen.getByText('Solo el propietario puede ver esta pantalla')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /copia ahora/i })).toBeNull()
  })

  it('en el navegador guarda la ruta escrita y muestra el motivo del rechazo', async () => {
    render(<BackupsSettings />)
    const input = screen.getByRole('textbox')
    fireEvent.click(screen.getByRole('button', { name: 'Usar esta carpeta' }))
    expect(await screen.findByText('Escribe la ruta de la carpeta.')).toBeInTheDocument()
    expect(mockCalls.SetDataBackupFolder).not.toHaveBeenCalled()

    mockCalls.SetDataBackupFolder.mockRejectedValueOnce({ graphQLErrors: [{ message: 'No encontramos esa carpeta.', extensions: { code: 'BAD_USER_INPUT' } }] })
    fireEvent.change(input, { target: { value: ' /Volumes/USB ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Usar esta carpeta' }))
    expect(await screen.findByText('No encontramos esa carpeta.')).toBeInTheDocument()
    expect(mockCalls.SetDataBackupFolder).toHaveBeenCalledWith({ variables: { path: '/Volumes/USB' } })
  })

  it('en la aplicación de escritorio usa el selector del sistema; cancelar no cambia nada', async () => {
    bridge.posBackups = { pickFolder: jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce('E:\\Copias') }
    render(<BackupsSettings />)
    expect(screen.queryByRole('textbox')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Elegir carpeta' })) })
    expect(mockCalls.SetDataBackupFolder).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Elegir carpeta' })) })
    expect(mockCalls.SetDataBackupFolder).toHaveBeenCalledWith({ variables: { path: 'E:\\Copias' } })
  })

  it('desde otro equipo solo se ve el estado', () => {
    mockStatus = { ...base, isMainComputer: false, localFolder: null, alert: 'NONE', external: { ...folder, path: null } }
    render(<BackupsSettings />)
    expect(screen.getByText('Estás en otro equipo')).toBeInTheDocument()
    for (const name of [/copia ahora/i, /cambiar carpeta/i, /dejar de copiar/i]) {expect(screen.queryByRole('button', { name })).toBeNull()}
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('con una copia en curso no deja iniciar otra y consulta más seguido', () => {
    mockStatus = { ...base, running: true }
    render(<BackupsSettings />)
    expect(screen.getByRole('button', { name: 'Copiando…' })).toBeDisabled()
    expect(mockPolling.startPolling).toHaveBeenLastCalledWith(2_000)
  })

  it('un fallo se ve aunque exista una copia anterior; no dice «verificada»', () => {
    mockStatus = { ...base, alert: 'FAILED', lastError: 'No hay espacio suficiente en el disco.', external: { ...folder, lastError: 'La carpeta no está disponible.' } }
    render(<BackupsSettings />)
    expect(screen.getByText('Falló la última copia')).toBeInTheDocument()
    expect(screen.getByText('Con problemas')).toBeInTheDocument()
    expect(screen.queryByText('Verificada')).toBeNull()
    expect(screen.getByText(/No hay espacio suficiente/)).toBeInTheDocument()
  })

  it('inicia la copia y quita la carpeta con una sola pulsación, y vuelve a consultar', async () => {
    mockStatus = { ...base, alert: 'NONE', external: folder }
    render(<BackupsSettings />)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Hacer copia ahora' })) })
    expect(mockCalls.StartDataBackup).toHaveBeenCalledTimes(1)
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Dejar de copiar aquí' })) })
    expect(mockCalls.RemoveDataBackupFolder).toHaveBeenCalledTimes(1)
    await waitFor(() => { expect(mockRefetch).toHaveBeenCalledTimes(2) })
  })

  it('en el mismo disco no usa tono de éxito ni dice «verificada» de la segunda carpeta', () => {
    mockStatus = { ...base, alert: 'SAME_DISK', external: { ...folder, sameDisk: true } }
    render(<BackupsSettings />)
    const card = screen.getByRole('region', { name: 'Segunda carpeta' })
    expect(card).toHaveTextContent('Copiada en este equipo')
    expect(within(card).queryByText('Verificada')).toBeNull()
    expect(card).toHaveTextContent('Otra partición')
    expect(screen.getByText('La segunda copia está en el mismo disco')).toBeInTheDocument()
  })

  it('dice que incluye todos los comercios y quién y cuándo eligió la carpeta', () => {
    mockStatus = { ...base, alert: 'NONE', external: folder }
    render(<BackupsSettings />)
    expect(screen.getByText(/Incluye todos los comercios registrados en este equipo/)).toBeInTheDocument()
    expect(screen.getByText(/Ana Prueba · 9 de nov/)).toBeInTheDocument()
  })

  it('repetir la restauración empieza en una carpeta nueva, sin -wal ni -shm', () => {
    render(<BackupsSettings />)
    expect(screen.getByText(/app_data-intento-1.*paso 3.*database\.sqlite-wal.*database\.sqlite-shm/)).toBeInTheDocument()
  })

  it('si no se puede consultar, no afirma que las copias estén bien', () => {
    mockStatus = undefined; mockError = new Error('red')
    render(<BackupsSettings />)
    expect(screen.getByRole('alert')).toHaveTextContent('No pudimos consultar las copias')
  })
})

describe('aviso de copias al propietario', () => {
  it.each(['FAILED', 'STALE', 'EXTERNAL_FAILED'] as const)('%s se ve en cualquier pantalla y no se puede posponer', alert => {
    mockStatus = { ...base, alert }; mockPath = '/orders'
    render(<BackupNotice idStore='s1' />)
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Revisar copias' })).toHaveAttribute('href', '/configuration/backups')
    expect(screen.queryByRole('button', { name: 'Ahora no' })).toBeNull()
  })

  it.each(['NO_EXTERNAL', 'SAME_DISK'] as const)('%s no aparece mientras se vende y se puede posponer', alert => {
    mockStatus = { ...base, alert }
    mockPath = '/orders'
    const { rerender, unmount } = render(<BackupNotice idStore='s1' />)
    expect(screen.queryByRole('status')).toBeNull()
    mockPath = '/dashboard'
    rerender(<BackupNotice idStore='s1' />)
    fireEvent.click(screen.getByRole('button', { name: 'Ahora no' }))
    expect(screen.queryByRole('status')).toBeNull()
    unmount()
    render(<BackupNotice idStore='s1' />)
    expect(screen.queryByRole('status')).toBeNull()
    // Posponer lo leve no calla un fallo.
    mockStatus = { ...base, alert: 'FAILED' }
    render(<BackupNotice idStore='s1' />)
    expect(screen.getByRole('status')).toBeInTheDocument()
  })

  it('no aparece con todo al día, en la propia pantalla ni para otros roles', () => {
    mockStatus = { ...base, alert: 'NONE' }
    const { container, rerender } = render(<BackupNotice idStore='s1' />)
    expect(container).toBeEmptyDOMElement()
    mockStatus = { ...base, alert: 'FAILED' }; mockPath = '/configuration/backups'
    rerender(<BackupNotice idStore='s1' />)
    expect(container).toBeEmptyDOMElement()
    mockPath = '/orders'; mockOwner = false
    rerender(<BackupNotice idStore='s1' />)
    expect(container).toBeEmptyDOMElement()
    expect(mockSkipped).toBe(true)
  })
})
