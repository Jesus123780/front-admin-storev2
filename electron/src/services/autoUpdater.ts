import type { IpcMainInvokeEvent } from 'electron'
import {
  app,
  BrowserWindow,
  ipcMain,
  shell
} from 'electron'
import log from 'electron-log'
import { autoUpdater } from 'electron-updater'

import type { UpdaterEvent } from '../shared/updater.types'

const CHANNELS = {
  EVENT: 'updater:event',
  STATE: 'updater:get-state',
  VERSION: 'updater:get-version',
  CHECK: 'updater:check',
  INSTALL: 'updater:install'
} as const

type GetWindow = () => BrowserWindow | null

/**
 * Squirrel.Mac rejects unsigned apps, so on macOS the update is announced and
 * the fixed-name installer of the latest release is opened in the browser.
 */
const MANUAL_UPDATE = process.platform === 'darwin'
const MANUAL_DOWNLOAD_URL =
  `https://github.com/Jesus123780/front-admin-storev2/releases/latest/download/Venty-Mac-${process.arch === 'arm64' ? 'arm64' : 'x64'}.dmg`

/** Una app de caja puede quedar abierta días: además del arranque, se consulta cada 4 horas. */
export const UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000

let initialized = false
let downloaded = false
let latestVersion: string | null = null
let state: UpdaterEvent | null = null
let pendingCheck: Promise<void> | null = null

const formatError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

/** Sólo se atienden solicitudes IPC de la ventana principal. */
const assertTrustedSender = (
  event: IpcMainInvokeEvent,
  getWindow: GetWindow
): void => {
  const window = getWindow()
  if (!window || window.isDestroyed() || event.sender !== window.webContents) {
    throw new Error('Solicitud IPC no autorizada')
  }
}

const emit = (getWindow: GetWindow, nextState: UpdaterEvent): void => {
  state = nextState
  log.info('[updater]', nextState.status,
    'version' in nextState ? nextState.version : '')
  const window = getWindow()
  if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) {
    window.webContents.send(CHANNELS.EVENT, nextState)
  }
}

const check = async (getWindow: GetWindow): Promise<void> => {
  // Evita llamadas concurrentes que podrían iniciar descargas duplicadas.
  if (pendingCheck) { return pendingCheck }
  if (downloaded) { return }
  // Una descarga en curso ya resolvió la consulta; otra solo duplicaría el trabajo.
  if (state?.status === 'downloading') { return }
  pendingCheck = (async () => {
    try {
      await autoUpdater.checkForUpdates()
    } catch (error: unknown) {
      log.error('[updater] Falló la consulta', error)
      emit(getWindow, { status: 'error', message: formatError(error) })
    }
  })()

  try {
    await pendingCheck
  } finally {
    pendingCheck = null
  }
}

/**
 * Se invoca una sola vez después de app.whenReady y de crear BrowserWindow.
 * Los handlers se registran también en desarrollo para que Next.js pueda
 * consultar el estado sin errores; no habrá descargas sin app empaquetada.
 */
export const initializeAutoUpdater = (
  getWindow: GetWindow,
  /**
   * Orderly stop of the local services before the installer runs: the
   * installer replaces resources/ (Chromium, Node) and must not find them in
   * use, and WhatsApp browsers must release their profiles first.
   */
  beforeInstall?: () => Promise<void>
): void => {
  if (initialized) { return }
  initialized = true

  ipcMain.handle(CHANNELS.STATE, (event) => {
    assertTrustedSender(event, getWindow)
    return state
  })

  ipcMain.handle(CHANNELS.VERSION, (event) => {
    assertTrustedSender(event, getWindow)
    return app.getVersion()
  })

  ipcMain.handle(CHANNELS.CHECK, async (event) => {
    assertTrustedSender(event, getWindow)
    if (!app.isPackaged) { return }
    await check(getWindow)
  })

  let installing = false
  ipcMain.handle(CHANNELS.INSTALL, async (event) => {
    assertTrustedSender(event, getWindow)

    if (app.isPackaged && MANUAL_UPDATE && latestVersion) {
      await shell.openExternal(MANUAL_DOWNLOAD_URL)
      return
    }
    if (!app.isPackaged || !downloaded) {
      throw new Error('No hay una actualización descargada para instalar')
    }
    if (installing) { return }
    installing = true

    try {
      await beforeInstall?.()
    } catch (error: unknown) {
      // The update still installs; the services' own stop timeouts already bounded this.
      log.error('[updater] Cierre previo incompleto', formatError(error))
    }
    autoUpdater.quitAndInstall(false, true)
  })

  console.info('[Updater] IPC registrados correctamente', {
    packaged: app.isPackaged,
    platform: process.platform,
    channels: Object.values(CHANNELS)
  })

  const supportedPlatform =
    process.platform === 'win32' ||
    process.platform === 'darwin'

  if (!app.isPackaged || !supportedPlatform) {
    log.info(
      '[updater] Desactivado: desarrollo o plataforma no soportada'
    )
    return
  }

  // Electron Builder 24.x + electron-updater 6.x.
  autoUpdater.autoDownload = !MANUAL_UPDATE
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.allowPrerelease = false
  autoUpdater.allowDowngrade = false
  autoUpdater.logger = log

  autoUpdater.on('checking-for-update', () => {
    emit(getWindow, { status: 'checking' })
  })

  autoUpdater.on('update-available', (info) => {
    latestVersion = info.version
    downloaded = false
    emit(getWindow, MANUAL_UPDATE
      ? { status: 'available', version: info.version, manual: true }
      : { status: 'available', version: info.version })
  })

  autoUpdater.on('update-not-available', () => {
    latestVersion = null
    emit(getWindow, {
      status: 'not-available',
      currentVersion: app.getVersion()
    })
  })

  autoUpdater.on('download-progress', (progress) => {
    emit(getWindow, {
      status: 'downloading',
      version: latestVersion ?? 'nueva',
      percent: Math.min(100, Math.max(0, Math.round(progress.percent))),
      transferred: progress.transferred,
      total: progress.total,
      bytesPerSecond: progress.bytesPerSecond
    })
  })

  autoUpdater.on('update-downloaded', (info) => {
    latestVersion = info.version
    downloaded = true
    emit(getWindow, { status: 'downloaded', version: info.version })
  })

  autoUpdater.on('error', (error) => {
    log.error('[updater] Error', error)
    emit(getWindow, { status: 'error', message: formatError(error) })
  })

  // Estado IPC persistido: el frontend puede montarse después de esta llamada.
  void check(getWindow)
  // unref: el temporizador no debe impedir que la app se cierre.
  setInterval(() => { void check(getWindow) }, UPDATE_CHECK_INTERVAL_MS).unref()
}
