/** @jest-environment node */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const mockCookies: Record<string, string> = {}
jest.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => (mockCookies[name] ? { value: mockCookies[name] } : undefined) }) }))
jest.mock('../../../../../utils/network/backendUrl', () => ({ backendBaseUrl: () => 'http://back:4000' }))

/**
 * La descarga de reportes debe leer el mismo directorio de datos que el backend (PATH_EXTERNAL_OS). Antes estaba
 * fijo en ~/app_data: con otro directorio la descarga daba 404 (reproducido en el stack aislado de la auditoría).
 */
// El directorio se lee al cargar el módulo: se importa aislado después de fijar PATH_EXTERNAL_OS.
const load = async (): Promise<typeof import('./route')> => {
  let loaded: typeof import('./route') | null = null
  await jest.isolateModulesAsync(async () => { loaded = await import('./route') })
  return loaded as unknown as typeof import('./route')
}

describe('GET /api/reports/download/[filename]', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-report-dl-'))
  const fileName = '1797730996030_daf511bb_Reporte_POS_2026-12-19.xlsx'
  beforeAll(() => {
    fs.writeFileSync(path.join(dataDir, fileName), 'contenido-de-prueba')
    process.env.PATH_EXTERNAL_OS = path.relative(os.homedir(), dataDir)
  })

  const backend = jest.fn()
  const answer = (success: boolean) => backend.mockImplementation(async (_url: string, init: { body: string }) =>
    new Response(JSON.stringify({ data: { reportFile: { success, fileName: success ? JSON.parse(init.body).variables.fileName : null } } })))
  const download = async (filename: string) => {
    const { GET } = await load()
    return await GET(new Request('http://localhost/x'), { params: { filename } })
  }
  beforeEach(() => {
    Object.assign(mockCookies, { session: 'token', restaurant: '"store-a"' })
    backend.mockReset()
    answer(true)
    global.fetch = backend as never
  })
  afterAll(() => { fs.rmSync(dataDir, { recursive: true, force: true }) })

  it('pregunta al backend con la sesión y el comercio, sin comillas', async () => {
    await download(fileName)
    const [url, init] = backend.mock.calls[0]
    expect(url).toBe('http://back:4000/graphql')
    expect(init.headers).toMatchObject({ authorization: 'Bearer token', restaurant: 'store-a' })
  })

  it('dice al backend desde qué dispositivo se pide, para que exija la vinculación', async () => {
    mockCookies.pos_device = 'secreto-1'
    const { GET } = await load()
    await GET(new Request('http://localhost/x', { headers: { 'x-pos-lan-key': 'clave', 'x-pos-lan-ip': '192.168.1.9' } }), { params: { filename: fileName } })
    expect(backend.mock.calls[0][1].headers).toMatchObject({
      'x-pos-lan-key': 'clave', 'x-pos-lan-ip': '192.168.1.9', cookie: 'pos_device=secreto-1'
    })
    delete mockCookies.pos_device
    await download(fileName)
    expect(backend.mock.calls[1][1].headers).toEqual({
      'content-type': 'application/json', authorization: 'Bearer token', restaurant: 'store-a'
    })
  })

  it('sin sesión o sin comercio no sirve nada', async () => {
    mockCookies.restaurant = ''
    expect((await download(fileName)).status).toBe(403)
    mockCookies.session = ''
    expect((await download(fileName)).status).toBe(401)
    expect(backend).not.toHaveBeenCalled()
  })

  it('una sesión inventada o un reporte ajeno: el backend lo niega y no se sirve', async () => {
    answer(false)
    expect((await download(fileName)).status).toBe(403)
    backend.mockResolvedValue(new Response(JSON.stringify({ errors: [{ message: 'UNAUTHENTICATED' }] })))
    expect((await download(fileName)).status).toBe(403)
  })

  it('si el backend no responde tampoco se sirve', async () => {
    backend.mockRejectedValue(new Error('ECONNREFUSED'))
    expect((await download(fileName)).status).toBe(503)
  })

  it.each(['database.sqlite', 'jwt_keys.json', 'sin-extension'])('nunca sirve %s', async name => {
    fs.writeFileSync(path.join(dataDir, name), 'secreto')
    expect((await download(name)).status).toBe(400)
    expect(backend).not.toHaveBeenCalled()
  })

  it('sirve el archivo generado en el directorio configurado', async () => {
    const { GET } = await load()
    const response = await GET(new Request('http://localhost/api/reports/download/x'), { params: { filename: fileName } })
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('contenido-de-prueba')
  })

  it('sigue rechazando nombres que salen del directorio', async () => {
    const { GET } = await load()
    const response = await GET(new Request('http://localhost/x'), { params: { filename: '../secreto.txt' } })
    expect(response.status).toBe(400)
  })
})
