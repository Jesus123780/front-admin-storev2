import {
  act, render, screen
} from '@testing-library/react'

import { SchemaNotice } from './SchemaNotice'

let mockOwner = true
let mockBase = 'http://localhost:45123'
let mockPath = '/dashboard'
jest.mock('../../context/AccessContext', () => ({ useAccess: () => ({ isOwner: mockOwner }) }))
jest.mock('../../utils/network/backendUrl', () => ({ backendBaseUrl: () => mockBase }))
jest.mock('next/navigation', () => ({ usePathname: () => mockPath }))
jest.mock('pkg-components', () => ({ Icon: () => null }))

const originalFetch = globalThis.fetch
const health = (body: unknown, ok = true): jest.Mock => jest.fn(async () => ({ ok, json: async () => body }))
const mount = async (fetchMock: jest.Mock): Promise<void> => {
  globalThis.fetch = fetchMock as unknown as typeof fetch
  await act(async () => { render(<SchemaNotice />) })
}
beforeEach(() => { mockOwner = true; mockBase = 'http://localhost:45123'; mockPath = '/dashboard' })
afterEach(() => { globalThis.fetch = originalFetch; jest.useRealTimers() })

describe('aviso de actualización de la base sin terminar', () => {
  it('avisa con el paso a seguir y lleva al propietario a las copias', async () => {
    const fetchMock = health({ status: 'ok', schema: 'failed' })
    await mount(fetchMock)
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:45123/api/runtime/health', expect.objectContaining({ cache: 'no-store' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Una actualización de la base no terminó. Haz una copia y escribe a soporte antes de seguir.')
    expect(screen.getByRole('link', { name: 'Hacer copia' })).toHaveAttribute('href', '/configuration/backups')
  })

  it('quien no puede hacer copias ve el aviso sin el enlace', async () => {
    mockOwner = false
    await mount(health({ schema: 'failed' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it.each([
    ['la base está bien', health({ schema: 'ok' })],
    ['la respuesta no trae el estado', health({})],
    ['responde con error (equipo de la red local)', health({ schema: 'failed' }, false)],
    ['no hay conexión', jest.fn(async () => { throw new TypeError('Failed to fetch') })]
  ])('no avisa si %s', async (_name, fetchMock) => {
    await mount(fetchMock)
    expect(fetchMock).toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('sin backend publicado no consulta', async () => {
    mockBase = ''
    const fetchMock = health({ schema: 'failed' })
    await mount(fetchMock)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('perder la conexión después no borra el aviso; una lectura sana sí', async () => {
    jest.useFakeTimers()
    const fetchMock = health({ schema: 'failed' })
    await mount(fetchMock)
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await act(async () => { await jest.advanceTimersByTimeAsync(10 * 60_000) })
    expect(screen.getByRole('alert')).toBeInTheDocument()
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ schema: 'ok' }) })
    await act(async () => { await jest.advanceTimersByTimeAsync(10 * 60_000) })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
