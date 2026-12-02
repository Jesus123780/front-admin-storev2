import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { is } from '@electron-toolkit/utils'
import dotenv from 'dotenv'
import {
 app,
 BrowserWindow,
 dialog,
 ipcMain,
 Menu,
 MenuItem
} from 'electron'

import { attachRealtimeHub } from '../../src/server/realtime/realtimeHub'
import { readRuntimeConfig } from '../../src/server/runtime/runtimeConfig'
import { startGoogleAuth, takeDesktopGoogleIdentity } from './auth'
import { logEvent } from './runtime/log'
import { type RuntimeEndpoints, ServiceOrchestrator } from './runtime/serviceOrchestrator'
import { ServiceRegistry } from './runtime/serviceRegistry'
import {
 createWindowReloader, isAbortedNavigation, type WindowReloader 
} from './runtime/windowReloader'
import { initializeAutoUpdater } from './services/autoUpdater'
import { DesktopWhatsapp } from './services/desktopWhatsapp'
import { backendExecutable } from './services/startBackend'

dotenv.config()

let mainWindow: BrowserWindow | null = null
let lanSettingsFile: string | undefined
let whatsapp: DesktopWhatsapp | undefined
let orchestrator: ServiceOrchestrator | undefined
let endpoints: RuntimeEndpoints | undefined
/** Set by before-quit: no reloads or new work once shutdown started. */
let shuttingDown = false
const reloaders = new WeakMap<BrowserWindow, WindowReloader>()

/**
 * Loads the page; an ERR_ABORTED means another navigation replaced this one
 * (e.g. a redirect or a reload), not a failure, so the window stays open.
 */
const loadPage = async (window: BrowserWindow, url: string): Promise<void> => {
  try {
    await window.loadURL(url)
  } catch (error) {
    if (!isAbortedNavigation(error)) {throw error}
    logEvent('window', 'initial_load_replaced')
  }
}

/** Dev: Next runs from `npm run dev` (POS_DEV_URL overrides the default port). */
const devUrl = (): string => process.env.POS_DEV_URL || 'http://localhost:3000'

const frontendPort = (url: string): number => Number(new URL(url).port) || 80

export const createWindow = async (): Promise<number | undefined> => {
  const window = new BrowserWindow({
    width: 900,
    height: 670,
    // Light by default (matches the app's default theme): no dark flash
    // while the renderer loads, whatever the OS appearance is.
    backgroundColor: '#ffffff',
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  mainWindow = window
  reloaders.set(window, createWindowReloader(window.webContents, () => !shuttingDown))

  console.info('[Main] Inicializando updater')
console.info('[Main] Archivo Electron ejecutado:', __filename)
console.info('[Main] Versión de Electron:', process.versions.electron)

  // No comprobar actualizaciones en dev; el servicio conserva su estado en Main.
  initializeAutoUpdater(() => mainWindow)


  window.once('ready-to-show', () => {
    if (!window.isDestroyed()) {window.show()}
  })

  window.on('closed', () => {
    if (mainWindow === window) {mainWindow = null}
  })

  if (is.dev) {
    const url = devUrl()
    await loadPage(window, url)
    return frontendPort(url)
  }

  if (!endpoints) {
    if (!window.isDestroyed()) {window.close()}
    return undefined
  }
  // Services are started once; recreating the window (macOS) reuses them.
  await loadPage(window, endpoints.frontendUrl)
  return frontendPort(endpoints.frontendUrl)
}

/** Starts local services once (production). Ports are OS-assigned with fallback. */
const startServices = async (): Promise<void> => {
  if (is.dev || orchestrator) {return}
  const resources = join(process.resourcesPath, 'whatsapp-service')
  const dataDir = app.getPath('userData')
  if (existsSync(join(resources, 'browser.json'))) {
    whatsapp = new DesktopWhatsapp(resources, join(dataDir, 'whatsapp-service'))
  }
  lanSettingsFile = join(dataDir, 'lan-settings.json')
  let storedLanEnabled = false
  try {
    storedLanEnabled = JSON.parse(readFileSync(lanSettingsFile, 'utf8')).enabled === true
  } catch {
    // Fresh installations keep LAN disabled.
  }
  const registry = new ServiceRegistry(join(dataDir, 'runtime', 'services.json'))
  orchestrator = new ServiceOrchestrator({
    registry,
    nextDir: join(app.getAppPath(), 'app'),
    backendExecutable: backendExecutable(),
    baseEnv: {
      ...process.env,
      POS_LAN_ENABLED: process.env.POS_LAN_ENABLED ?? (storedLanEnabled ? '1' : '0')
    },
    runtimeEnv: process.env,
    whatsapp,
    attachRealtime: server => attachRealtimeHub(server, whatsapp?.handleUpgrade),
    onEndpointsChanged: (next) => {
      const changed = next.backendUrl !== endpoints?.backendUrl
      endpoints = next
      // The page reads the backend URL at load: reload only when it moved,
      // and never in the middle of a load (deferred until it settles).
      if (changed && !shuttingDown) {
        for (const window of BrowserWindow.getAllWindows()) {reloaders.get(window)?.request()}
      }
    }
  })
  // The window opens as soon as the page can be served; the backend starts in
  // the background and onEndpointsChanged reloads the window once it is ready.
  endpoints = await orchestrator.startFrontend()
  whatsapp?.start()
  void orchestrator.startBackend().then((ready) => {
    logEvent('orchestrator', 'services_ready', {
      frontendUrl: ready.frontendUrl,
      backendUrl: ready.backendUrl,
      lanUrl: ready.lanUrl
    })
  })
}

const installLanMenu = (): void => {
  const menu = Menu.getApplicationMenu()
  const configFile = lanSettingsFile
  if (!menu || !configFile || !orchestrator) {return}
  menu.append(new MenuItem({
    label: 'Red local',
    submenu: [
      {
        label: 'Permitir acceso desde la red local',
        type: 'checkbox',
        checked: process.env.POS_LAN_ENABLED === '1',
        click: (item) => {
          try {
            writeFileSync(configFile, JSON.stringify({ enabled: item.checked }), { mode: 0o600 })
          } catch {
            item.checked = !item.checked
            dialog.showErrorBox('Red local', 'No se pudo guardar la configuración.')
            return
          }
          void orchestrator?.setLanEnabled(item.checked)
        }
      },
      {
        label: 'Ver dirección de Venty',
        click: () => {
          const url = orchestrator?.endpoints().lanUrl
          void dialog.showMessageBox({
            title: 'Red local',
            message: url ?? 'El acceso por red local no está disponible.',
            detail: url ? 'Abre esta dirección desde un dispositivo de la misma red.' : undefined
          })
        }
      }
    ]
  }))
  Menu.setApplicationMenu(menu)
}

// One instance per machine: two copies would compete for the database,
// printers and ports. A second launch focuses the running window.
const primaryInstance = process.env.NODE_ENV === 'test' || app.requestSingleInstanceLock()

if (!primaryInstance) {
  app.quit()
} else if (process.env.NODE_ENV !== 'test') {
  app.on('second-instance', () => {
    const window = mainWindow ?? BrowserWindow.getAllWindows()[0]
    if (window && !window.isDestroyed()) {
      if (window.isMinimized()) {window.restore()}
      window.focus()
    }
  })

  // Synchronous for the preload: the page must have the runtime config before
  // any of its scripts run (Next's async chunks can beat /api/runtime/config.js).
  ipcMain.on('runtime:get-config', (event) => {
    event.returnValue = readRuntimeConfig(process.env)
  })

  // One-time handoff of the Desktop Google identity to the page that started it.
  ipcMain.handle('google-auth:redeem', (event, code: unknown) => {
    const url = event.senderFrame?.url
    if (!url) {return null}
    return takeDesktopGoogleIdentity(code, new URL(url).origin, event.sender) ?? null
  })

  app.whenReady().then(async () => {
    try {
      await startServices()
      const portApp = await createWindow()
      installLanMenu()
      if (portApp === undefined) {
        throw new Error('No fue posible iniciar el servidor Next.js')
      }
      console.log('Electron app started on port:', portApp)
      console.log('App version:', app.getVersion())

      ipcMain.handle('start-google-auth', async () => {
        const focusedWindow = BrowserWindow.getFocusedWindow()
        if (!focusedWindow) {return}
        await startGoogleAuth(focusedWindow)
      })

      // Read-only, non-secret view of the effective endpoints.
      ipcMain.handle('runtime:get-endpoints', () => endpoints ?? null)

      ipcMain.on('ping', () => console.log('pong'))
      ipcMain.on('google-auth-success', (_event, userData) => {
        console.log('Datos del usuario autenticado:', userData)
      })

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
          void createWindow().catch(console.error)
        }
      })
    } catch (error) {
      console.error('Error starting app:', error)
      app.quit()
    }
  }).catch((error: unknown) => {
    console.error('Electron app.whenReady failed:', error)
    app.quit()
  })

  // Orderly shutdown: stop the backend (drains print jobs) before exiting.
  // A backend still starting is cancelled (its process is stopped too).
  app.on('before-quit', (event) => {
    if (shuttingDown) {return}
    shuttingDown = true
    if (!orchestrator) {return}
    event.preventDefault()
    void Promise.allSettled([orchestrator.stop(), whatsapp?.stop()]).finally(() => app.quit())
  })

  app.on('open-url', (event, data) => {
    event.preventDefault()
    const window = BrowserWindow.getFocusedWindow() ?? mainWindow
    if (window && !window.isDestroyed()) {
      window.webContents.send('login-success', data)
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {app.quit()}
  })
}
