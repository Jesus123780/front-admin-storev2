/**
 * Consulta de actualizaciones: al arrancar y luego de forma periódica, sin duplicar
 * consultas mientras una descarga está en curso.
 */
type Listener = (...args: unknown[]) => void

const listeners: Record<string, Listener> = {}
const checkForUpdates = jest.fn(async () => undefined)

jest.mock('electron', () => ({
  app: { isPackaged: true, getVersion: () => '1.0.20' },
  BrowserWindow: class {},
  ipcMain: { handle: jest.fn() },
  shell: { openExternal: jest.fn() }
}))
jest.mock('electron-log', () => ({ info: jest.fn(), error: jest.fn() }))
jest.mock('electron-updater', () => ({
  autoUpdater: {
    checkForUpdates,
    on: (name: string, listener: Listener) => { listeners[name] = listener },
    quitAndInstall: jest.fn()
  }
}))

const flush = async (): Promise<void> => { await Promise.resolve(); await Promise.resolve() }

describe('initializeAutoUpdater: consulta periódica', () => {
  // Solo Windows y macOS se actualizan: sin fijarla, la prueba falla en el Linux de CI.
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
  beforeAll(() => { Object.defineProperty(process, 'platform', { ...platform, value: 'win32' }) })
  afterAll(() => { Object.defineProperty(process, 'platform', platform) })

  beforeEach(() => {
    jest.useFakeTimers()
    jest.resetModules()
    checkForUpdates.mockClear()
  })
  afterEach(() => { jest.useRealTimers() })

  it('consulta al arrancar y de nuevo en cada intervalo', async () => {
    const { initializeAutoUpdater, UPDATE_CHECK_INTERVAL_MS } = await import('./autoUpdater')
    initializeAutoUpdater(() => null)
    await flush()
    expect(checkForUpdates).toHaveBeenCalledTimes(1)

    jest.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
    await flush()
    expect(checkForUpdates).toHaveBeenCalledTimes(2)

    jest.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
    await flush()
    expect(checkForUpdates).toHaveBeenCalledTimes(3)
  })

  it('no consulta mientras se descarga ni después de descargar', async () => {
    const { initializeAutoUpdater, UPDATE_CHECK_INTERVAL_MS } = await import('./autoUpdater')
    initializeAutoUpdater(() => null)
    await flush()

    listeners['download-progress']({ percent: 40, transferred: 1, total: 2, bytesPerSecond: 1 })
    jest.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
    await flush()
    expect(checkForUpdates).toHaveBeenCalledTimes(1)

    listeners['update-downloaded']({ version: '1.0.21' })
    jest.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
    await flush()
    expect(checkForUpdates).toHaveBeenCalledTimes(1)
  })
})
