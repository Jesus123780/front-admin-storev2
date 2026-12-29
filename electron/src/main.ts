import {
 randomBytes, randomUUID, timingSafeEqual 
} from 'node:crypto'
import {
 existsSync, readFileSync, writeFileSync 
} from 'node:fs'
import { createServer, type Server } from 'node:http'
import { dirname, join } from 'node:path'

import { is } from '@electron-toolkit/utils'
import dotenv from 'dotenv'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  MenuItem,
  Notification,
  powerMonitor,
  safeStorage,
  shell
} from 'electron'
import log from 'electron-log'

import { attachRealtimeHub } from '../../src/server/realtime/realtimeHub'
import { readRuntimeConfig } from '../../src/server/runtime/runtimeConfig'
import { BRAND_NAME } from '../../src/utils/brand'
import { backendLog } from './runtime/backendLog'
import { logEvent } from './runtime/log'
import { type RuntimeEndpoints, ServiceOrchestrator } from './runtime/serviceOrchestrator'
import { ServiceRegistry } from './runtime/serviceRegistry'
import { sessionSecrets } from './runtime/sessionSecrets'
import {
 createWindowReloader, isAbortedNavigation, type WindowReloader 
} from './runtime/windowReloader'
import { authCallbackPage, type AuthCallbackStatus } from './services/authCallbackPage'
import { initializeAutoUpdater } from './services/autoUpdater'
import { createBackendRecovery } from './services/backendRecovery'
import { registerBackupFolderChannel } from './services/backupFolder'
import { resolveDbLock } from './services/dbLockRecovery'
import {
  findProtocolUrl, HANDOFF_PROTOCOL, handoffPageUrl, parseHandoffUrl
} from './services/desktopHandoff'
import { DesktopWhatsapp, SERVICE_ENTRY } from './services/desktopWhatsapp'
import { DeviceIdentity } from './services/deviceIdentity'
import { appOrigins, windowOpenDecision } from './services/externalNavigation'
import {
  askSecret, fiscalMasterKey, loadFiscalCredential, registerFiscalChannels
} from './services/fiscalCredentials'
import { ensureLanCertificate } from './services/lanCertificate'
import { registerLogsFolderChannel } from './services/logsFolder'
import {
  NativeNotices, NOTICE_CHANNELS, NoticePreference, registerNoticeChannels
} from './services/nativeNotices'
import { QUIT_CHANNEL, requestQuit } from './services/quitRequest'
import { backendExecutable, withoutPlanEnv } from './services/startBackend'

// Main-process console (runtime/log events, orchestrator, services) also goes to main.log:
// without this, start failures such as a locked database left no trace in the log file.
Object.assign(console, log.functions)

// Solo en desarrollo: la app instalada no toma configuración de un .env del directorio desde donde se abre.
if (!app.isPackaged) {dotenv.config()}

/** Carpeta de main.log (electron-log); el registro del backend queda al lado. */
const logsFolder = (): string => dirname(log.transports.file.getFile().path)

declare const __AUTH_BROKER_SIGNING_PUBLIC_KEY__: string

let mainWindow: BrowserWindow | null = null
let lanSettingsFile: string | undefined
let whatsapp: DesktopWhatsapp | undefined
/** Entorno del backend de esta instalación; lo reutiliza la carga de credenciales fiscales. */
let backendBaseEnv: NodeJS.ProcessEnv | undefined
let orchestrator: ServiceOrchestrator | undefined
let endpoints: RuntimeEndpoints | undefined
/** Set by before-quit: no reloads or new work once shutdown started. */
let shuttingDown = false
const reloaders = new WeakMap<BrowserWindow, WindowReloader>()
let authCallbackServer: Server | null = null
let authCallbackTimer: NodeJS.Timeout | null = null

const closeAuthCallback = (): void => {
  if (authCallbackTimer) {clearTimeout(authCallbackTimer); authCallbackTimer = null}
  if (authCallbackServer) {
    const server = authCallbackServer
    authCallbackServer = null
    server.close()
  }
}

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

const installationId = (dataDir: string): string => {
  const file = join(dataDir, 'installation-id')
  try {
    const value = readFileSync(file, 'utf8').trim()
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {return value}
  } catch { /* first launch */ }
  const value = randomUUID()
  writeFileSync(file, value, { mode: 0o600 })
  return value
}

const installationSecret = (dataDir: string): string | undefined => {
  const file = join(dataDir, 'identity-installation-secret')
  if (!safeStorage.isEncryptionAvailable()) {return undefined}
  try {
    return safeStorage.decryptString(readFileSync(file))
  } catch {
    if (existsSync(file)) {
      logEvent('identity', 'installation_secret_unavailable')
      return undefined
    }
    const secret = randomBytes(48).toString('base64url')
    try {
      writeFileSync(file, safeStorage.encryptString(secret), { mode: 0o600 })
      return secret
    } catch {
      logEvent('identity', 'installation_secret_unavailable')
      return undefined
    }
  }
}

const frontendPort = (url: string): number => Number(new URL(url).port) || 80

export const createWindow = async (): Promise<number | undefined> => {
  const window = new BrowserWindow({
    width: 900,
    height: 670,
    title: BRAND_NAME,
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
  initializeAutoUpdater(() => mainWindow, async () => {
    await Promise.allSettled([orchestrator?.stop(), whatsapp?.stop()])
  })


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
  const persistentInstallationId = installationId(dataDir)
  const persistentInstallationSecret = installationSecret(dataDir)
  process.env.POS_INSTALLATION_ID = persistentInstallationId
  if (process.env.POS_WHATSAPP_ENABLED !== '0' && existsSync(join(resources, SERVICE_ENTRY))) {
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
  backendBaseEnv = {
    ...(app.isPackaged ? withoutPlanEnv(process.env) : process.env),
    AUTH_BROKER_URL: process.env.AUTH_BROKER_URL || 'https://auth-broker-service.vercel.app',
    AUTH_BROKER_ENABLED: process.env.AUTH_BROKER_ENABLED ?? 'true',
    AUTH_BROKER_SIGNING_PUBLIC_KEY: process.env.AUTH_BROKER_SIGNING_PUBLIC_KEY || __AUTH_BROKER_SIGNING_PUBLIC_KEY__,
    POS_INSTALLATION_ID: persistentInstallationId,
    POS_INSTALLATION_SECRET: persistentInstallationSecret,
    // Secretos de sesión del backend local por instalación (el binario ya no lleva el .env).
    ...sessionSecrets(dataDir, persistentInstallationSecret),
    POS_LAN_ENABLED: process.env.POS_LAN_ENABLED ?? (storedLanEnabled ? '1' : '0'),
    // Cifra las credenciales de facturación electrónica: solo la recibe el backend, nunca la página ni WhatsApp.
    POS_FISCAL_MASTER_KEY: fiscalMasterKey(dataDir, safeStorage)
  }
  orchestrator = new ServiceOrchestrator({
    registry,
    nextDir: join(app.getAppPath(), 'app'),
    backendExecutable: backendExecutable(),
    baseEnv: backendBaseEnv,
    runtimeEnv: process.env,
    backendOutput: backendLog(join(logsFolder(), 'backend.log')),
    onBackendLost: () => { void recoverBackend() },
    // https side of the LAN gateway: phones need a secure context for the live camera.
    lanCertificate: address => ensureLanCertificate(join(dataDir, 'lan-https'), address),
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
  void orchestrator.startBackend().then(async (ready) => {
    logEvent('orchestrator', 'services_ready', {
      frontendUrl: ready.frontendUrl,
      backendUrl: ready.backendUrl,
      lanUrl: ready.lanUrl
    })
    await recoverBackend()
  })
}

/** Aviso sobre la ventana principal si existe; devuelve el botón elegido. */
const askUser = async (options: Electron.MessageBoxOptions): Promise<number> => {
  const window = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined
  const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options)
  return response
}

/** Sin backend la página no puede avisar ni llegar a los registros. Devuelve true para volver a iniciarlo. */
const reportStartFailure = async (detail: string): Promise<boolean> => {
  for (;;) {
    const response = await askUser({
      type: 'error',
      message: 'El servidor local no está funcionando',
      detail: `${detail}.\n\nMientras tanto no se pueden registrar ventas. Pulsa «Reintentar». Si se repite, no borres nada: escribe a soporte y adjunta los registros.`,
      buttons: ['Reintentar', 'Abrir carpeta de registros', 'Cerrar'],
      defaultId: 0,
      cancelId: 2,
      noLink: true
    })
    if (response !== 1 || shuttingDown) {return response === 0}
    // Abrir los registros no quita la opción de reintentar.
    await shell.openPath(logsFolder())
  }
}

/** La app se cierra a continuación: sin este aviso, para la persona simplemente no abre. */
const reportFatalStart = (error: unknown): void => {
  if (shuttingDown) {return}
  dialog.showErrorBox(`${BRAND_NAME} no pudo abrir`, `${error instanceof Error ? error.message : 'Error desconocido'}\n\nVuelve a abrir la aplicación. Si se repite, escribe a soporte y adjunta los registros de esta carpeta:\n${logsFolder()}`)
}

/**
 * The backend refuses to start while another live server uses the same SQLite file
 * (typically a development server): the user is told which process it is and offered to stop it.
 * Any other failure, at startup or after a crash, is reported with a retry.
 */
const recoverBackend = createBackendRecovery({
  failure: () => orchestrator?.backendStartFailure(),
  stopping: () => shuttingDown,
  resolveLock: async owner => await resolveDbLock(owner, {
    ask: async prompt => await askUser({ type: 'warning', ...prompt, defaultId: 0, cancelId: prompt.buttons.length - 1, noLink: true })
  }),
  reportFailure: reportStartFailure,
  retry: async () => { await orchestrator?.retryBackend() }
})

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
        label: 'Ver dirección en la red local',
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
// The data folder never follows the product name: it holds the device
// identity, sessions and local installation of machines already in use. For the same reason `name` in
// package.json stays: macOS uses it as the keychain entry that encrypts the session secrets.
app.setPath('userData', join(app.getPath('appData'), 'nextjs_approuter_electron'))

const primaryInstance = process.env.NODE_ENV === 'test' || app.requestSingleInstanceLock()

// `pos-app://open?code=…` (opened from the signed-in browser): redeemed by the running
// app on its own /handoff page. Held until the window has loaded when the app was cold-started.
let pendingProtocolUrl: string | null = findProtocolUrl(process.argv)

const openProtocolUrl = (raw: string): void => {
  const handoff = parseHandoffUrl(raw)
  if (!handoff) {
    console.warn('[Main] Enlace de protocolo ignorado (no válido)')
    return
  }
  const window = mainWindow ?? BrowserWindow.getAllWindows()[0]
  const current = window && !window.isDestroyed() ? window.webContents.getURL() : ''
  if (!window || !current.startsWith('http')) {
    pendingProtocolUrl = raw
    return
  }
  if (window.isMinimized()) {window.restore()}
  window.show()
  window.focus()
  void window.loadURL(handoffPageUrl(current, handoff)).catch(console.error)
}

if (!primaryInstance) {
  app.quit()
} else if (process.env.NODE_ENV !== 'test') {
  if (app.isPackaged) {app.setAsDefaultProtocolClient(HANDOFF_PROTOCOL)}
  // Windows descarta los avisos si este id no es el del acceso directo del instalador (build.appId).
  if (app.isPackaged && process.platform === 'win32') {app.setAppUserModelId('com.saybackend.nextjs-electronJ')}

  // window.open / target=_blank never create a second window (single-window app): internal routes navigate the
  // window that asked; other http(s) pages go to the system browser so they never get the preload bridge;
  // anything else (about:blank included) is denied.
  // App origins are read on each call: endpoints change when services restart.
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      const origins = appOrigins([endpoints?.frontendUrl, endpoints?.lanUrl, endpoints?.lanSecureUrl, is.dev ? devUrl() : null])
      const decision = windowOpenDecision(url, origins)
      if (decision.action === 'display') {
        return { action: 'allow', overrideBrowserWindowOptions: { width: 900, height: 700, autoHideMenuBar: true } }
      }
      if (decision.action === 'navigate') {
        void contents.loadURL(decision.url).catch(() => logEvent('window', 'internal_navigation_failed'))
      } else if (decision.action === 'external') {
        void shell.openExternal(decision.url).catch(() => logEvent('window', 'external_open_failed'))
      } else {
        logEvent('window', 'window_open_denied')
      }
      return { action: 'deny' }
    })
    // La pantalla del cliente no sobrevive a la caja que la abrió: sola mantendría viva la aplicación.
    contents.on('did-create-window', child => {
      contents.once('destroyed', () => { if (!child.isDestroyed()) {child.close()} })
    })
  })

  app.on('second-instance', (_event, argv) => {
    const window = mainWindow ?? BrowserWindow.getAllWindows()[0]
    if (window && !window.isDestroyed()) {
      if (window.isMinimized()) {window.restore()}
      window.focus()
    }
    const url = findProtocolUrl(argv)
    if (url) {openProtocolUrl(url)}
  })

  // Synchronous for the preload: the page must have the runtime config before
  // any of its scripts run (Next's async chunks can beat /api/runtime/config.js).
  ipcMain.on('runtime:get-config', (event) => {
    event.returnValue = readRuntimeConfig(process.env)
  })

  // Stable id of this computer for the devices list; never the installation id or a secret.
  const deviceIdentity = new DeviceIdentity(app.getPath('userData'))
  ipcMain.handle('device:get-id', () => deviceIdentity.get())
  ipcMain.handle('device:adopt-id', (_event, candidate: unknown) => deviceIdentity.adopt(candidate))

  // Botón de apagado del menú: solo la ventana principal puede pedirlo y siempre con confirmación.
  ipcMain.handle(QUIT_CHANNEL, async (event) => {
    const window = mainWindow
    if (!window || window.isDestroyed() || event.sender !== window.webContents) {
      throw new Error('Solicitud IPC no autorizada')
    }
    return await requestQuit({
      appName: BRAND_NAME,
      ask: async (prompt) => (await dialog.showMessageBox(window, prompt)).response,
      quit: () => app.quit()
    })
  })

  // Referencias vivas: sin ellas el recolector descarta el aviso y se pierde el clic.
  const liveNotices = new Set<Notification>()
  const nativeNotices = new NativeNotices({
    supported: () => Notification.isSupported(),
    preference: new NoticePreference(app.getPath('userData')),
    windowFocused: () => Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isFocused()),
    show: ({ title, body, onClick }) => {
      // Sin sonido del sistema: la página ya reproduce el suyo según volumen y horario de silencio.
      const notice = new Notification({ title, body, silent: true })
      const release = (): void => { liveNotices.delete(notice) }
      liveNotices.add(notice)
      notice.on('click', () => { release(); onClick() })
      notice.on('close', release)
      notice.on('failed', () => { release(); logEvent('notices', 'show_failed') })
      notice.show()
    },
    open: path => {
      const window = mainWindow
      if (!window || window.isDestroyed()) {return}
      if (window.isMinimized()) {window.restore()}
      window.show()
      window.focus()
      if (path) {window.webContents.send(NOTICE_CHANNELS.OPEN, path)}
    }
  })
  registerNoticeChannels(ipcMain, nativeNotices, {
    mainPage: () => mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null,
    frontendUrl: () => is.dev ? devUrl() : endpoints?.frontendUrl
  })

  registerBackupFolderChannel(ipcMain, {
    mainPage: () => mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null,
    frontendUrl: () => is.dev ? devUrl() : endpoints?.frontendUrl,
    pick: async () => {
      const window = mainWindow
      if (!window) {return null}
      const title = 'Elige la carpeta para las copias de seguridad'
      return (await dialog.showOpenDialog(window, { title, message: title, buttonLabel: 'Usar esta carpeta', properties: ['openDirectory', 'createDirectory'] })).filePaths[0] ?? null
    }
  })

  registerLogsFolderChannel(ipcMain, {
    mainPage: () => mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null,
    frontendUrl: () => is.dev ? devUrl() : endpoints?.frontendUrl,
    open: async () => await shell.openPath(logsFolder())
  })

  registerFiscalChannels(ipcMain, {
    mainPage: () => mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null,
    frontendUrl: () => endpoints?.frontendUrl,
    available: () => Boolean(backendBaseEnv?.POS_FISCAL_MASTER_KEY) && process.platform !== 'linux',
    load: async request => {
      const window = mainWindow
      if (!window || !backendBaseEnv) {throw new Error('Solicitud IPC no autorizada')}
      return await loadFiscalCredential(request, {
        executable: backendExecutable(),
        env: backendBaseEnv,
        pickFile: async title => (await dialog.showOpenDialog(window, { title, message: title, properties: ['openFile'], filters: [{ name: 'Certificados', extensions: ['pem', 'key', 'crt', 'cer'] }] })).filePaths[0] ?? null,
        ask: text => askSecret(text, BRAND_NAME)
      })
    }
  })

  app.whenReady().then(async () => {
    try {
      await startServices()
      // Lid opened / resumed: WhatsApp sessions reconcile without waiting for their timers.
      powerMonitor.on('resume', () => {
        logEvent('power', 'resume', {})
        whatsapp?.notifyResume()
      })
      const portApp = await createWindow()
      installLanMenu()
      if (pendingProtocolUrl) {
        const url = pendingProtocolUrl
        pendingProtocolUrl = null
        openProtocolUrl(url)
      }
      if (portApp === undefined) {
        throw new Error('No fue posible iniciar el servidor Next.js')
      }
      console.log('Electron app started on port:', portApp)
      console.log('App version:', app.getVersion())

      ipcMain.handle('auth-broker:prepare', async (event) => {
        const senderUrl = event.senderFrame?.url
        const senderWindow = BrowserWindow.fromWebContents(event.sender)
        if (!senderUrl || !senderWindow || senderWindow.isDestroyed()) {
          throw new Error('No se pudo validar la solicitud de autenticación.')
        }
        const origin = new URL(senderUrl).origin
        const trustedOrigins = [endpoints?.frontendUrl, endpoints?.lanUrl]
          .filter((value): value is string => Boolean(value))
          .map(value => new URL(value).origin)
        if (!trustedOrigins.includes(origin) && !(is.dev && new URL(devUrl()).origin === origin)) {
          throw new Error('Origen de autenticación no permitido.')
        }
        closeAuthCallback()
        const callbackSecret = randomBytes(48).toString('base64url')
        const secretBytes = Buffer.from(callbackSecret)
        const server = createServer((request, response) => {
          if (request.method !== 'POST' || request.url !== '/auth-broker-callback' ||
              !request.headers['content-type']?.startsWith('application/x-www-form-urlencoded')) {
            response.writeHead(404).end()
            return
          }
          let body = ''
          request.setEncoding('utf8')
          request.on('data', (chunk: string) => {
            body += chunk
            if (body.length > 16_384) {request.destroy()}
          })
          request.on('end', () => {
            const form = new URLSearchParams(body)
            const suppliedSecret = Buffer.from(form.get('callbackSecret') ?? '')
            const secretMatches = suppliedSecret.length === secretBytes.length && timingSafeEqual(secretBytes, suppliedSecret)
            const transactionId = form.get('transactionId') ?? ''
            const status = form.get('status') ?? ''
            const assertion = form.get('assertion') ?? ''
            if (!secretMatches || !/^[0-9a-f-]{36}$/i.test(transactionId) ||
                !['success', 'cancelled', 'failed'].includes(status) ||
                (status === 'success' && (!/^[-A-Za-z0-9._]+$/.test(assertion) || assertion.length > 8192))) {
              response.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Invalid authentication handoff')
              return
            }
            response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
              .end(authCallbackPage(status as AuthCallbackStatus))
            event.sender.send('auth-broker:result', { transactionId, status, ...(status === 'success' ? { assertion } : {}) })
            // The login finished in the browser: bring the app back to the front on its own.
            if (!senderWindow.isDestroyed()) {
              if (senderWindow.isMinimized()) {senderWindow.restore()}
              senderWindow.show()
              app.focus({ steal: true })
              senderWindow.focus()
            }
            closeAuthCallback()
          })
        })
        await new Promise<void>((resolve, reject) => {
          server.once('error', reject)
          server.listen(0, '127.0.0.1', () => {
            server.removeListener('error', reject)
            resolve()
          })
        })
        authCallbackServer = server
        authCallbackTimer = setTimeout(closeAuthCallback, 540_000)
        const address = server.address()
        if (!address || typeof address === 'string') {closeAuthCallback(); throw new Error('No se pudo abrir el retorno local de autenticación.')}
        return { callbackUrl: `http://127.0.0.1:${address.port}/auth-broker-callback`, callbackSecret }
      })

      // Only open the configured central authorization page in the system browser.
      ipcMain.handle('auth-broker:open', async (event, rawUrl: unknown) => {
        const senderUrl = event.senderFrame?.url
        const senderWindow = BrowserWindow.fromWebContents(event.sender)
        if (!senderUrl || !senderWindow || senderWindow.isDestroyed() || typeof rawUrl !== 'string') {
          throw new Error('No se pudo validar la solicitud de autenticación.')
        }
        const origin = new URL(senderUrl).origin
        const isRuntimeOrigin = [endpoints?.frontendUrl, endpoints?.lanUrl]
          .some(value => value && new URL(value).origin === origin)
        const isDevelopmentOrigin = is.dev && new URL(devUrl()).origin === origin
        if (!isRuntimeOrigin && !isDevelopmentOrigin) {
          throw new Error('Origen de autenticación no permitido.')
        }
        const authOrigin = new URL(process.env.AUTH_BROKER_URL || 'https://auth-broker-service.vercel.app').origin
        const target = new URL(rawUrl)
        if (target.protocol !== 'https:' || target.origin !== authOrigin || !/^\/authorize\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(target.pathname) || !target.searchParams.has('state') || target.searchParams.size !== 1 || target.searchParams.get('state')!.length > 4096 || target.hash) {
          throw new Error('Dirección de autenticación no permitida.')
        }
        await shell.openExternal(target.toString())
      })

      // Read-only, non-secret view of the effective endpoints.
      ipcMain.handle('runtime:get-endpoints', () => endpoints ?? null)

      ipcMain.on('ping', () => console.log('pong'))

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
          void createWindow().catch(console.error)
        }
      })
    } catch (error) {
      console.error('Error starting app:', error)
      reportFatalStart(error)
      app.quit()
    }
  }).catch((error: unknown) => {
    console.error('Electron app.whenReady failed:', error)
    reportFatalStart(error)
    app.quit()
  })

  // Orderly shutdown: stop the backend (drains print jobs) before exiting.
  // A backend still starting is cancelled (its process is stopped too).
  app.on('before-quit', (event) => {
    if (shuttingDown) {return}
    shuttingDown = true
    closeAuthCallback()
    if (!orchestrator) {return}
    event.preventDefault()
    void Promise.allSettled([orchestrator.stop(), whatsapp?.stop()]).finally(() => app.quit())
  })

  app.on('open-url', (event, data) => {
    event.preventDefault()
    if (data.startsWith(`${HANDOFF_PROTOCOL}://`)) {
      openProtocolUrl(data)
      return
    }
    const window = BrowserWindow.getFocusedWindow() ?? mainWindow
    if (window && !window.isDestroyed()) {
      window.webContents.send('login-success', data)
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {app.quit()}
  })
}
