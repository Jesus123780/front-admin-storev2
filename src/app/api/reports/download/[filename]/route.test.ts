/** @jest-environment node */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

jest.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => (name === 'session' ? { value: 'token' } : undefined) }) }))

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
