import type { IpcRendererEvent } from 'electron'
import { contextBridge, ipcRenderer } from 'electron'

import type { ElectronUpdaterAPI, UpdaterEvent } from '../src/shared/updater.types'


/**
 * API heredada: mantenida para NO romper las llamadas de la aplicación.
 * Aviso de seguridad: una API IPC genérica permite invocar canales arbitrarios.
 * Migrar paulatinamente las funciones existentes a métodos allowlist explícitos.
 */
contextBridge.exposeInMainWorld('electron', {
  ipcRenderer: {
    send: (channel: string, data: unknown) => ipcRenderer.send(channel, data),
    on: (channel: string, listener: (event: unknown, ...args: unknown[]) => void) =>
      ipcRenderer.on(channel, listener),
    subscribe: (channel: string, callback: (payload: unknown) => void) => {
      const listener = (_event: IpcRendererEvent, payload: unknown): void => {
        callback(payload)
      }
      ipcRenderer.on(channel, listener)
      return () => ipcRenderer.removeListener(channel, listener)
    },
    invoke: (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
    removeAllListeners: (channel: string) => ipcRenderer.removeAllListeners(channel),
    removeListener: (channel: string, listener: (...args: unknown[]) => void) =>
      ipcRenderer.removeListener(channel, listener),
    once: (channel: string, listener: (event: unknown, ...args: unknown[]) => void) =>
      ipcRenderer.once(channel, listener),
    sendSync: (channel: string, data: unknown) => ipcRenderer.sendSync(channel, data),
    sendToHost: (channel: string, data: unknown) => ipcRenderer.sendToHost(channel, data),
    postMessage: (channel: string, data: unknown) => ipcRenderer.postMessage(channel, data)
  }
})

/** API nueva y acotada del actualizador, separada de window.electron. */
const updater: ElectronUpdaterAPI = {
  onEvent: (callback) => {
    const listener = (_event: IpcRendererEvent, data: UpdaterEvent): void => {
      callback(data)
    }
    ipcRenderer.on('updater:event', listener)
    return () => ipcRenderer.removeListener('updater:event', listener)
  },
  getState: () => ipcRenderer.invoke('updater:get-state') as Promise<UpdaterEvent | null>,
  getVersion: () => ipcRenderer.invoke('updater:get-version') as Promise<string>,
  checkForUpdates: async () => {
    await ipcRenderer.invoke('updater:check')
  },
  install: async () => {
    await ipcRenderer.invoke('updater:install')
  }
}

contextBridge.exposeInMainWorld('updater', updater)

/**
 * Runtime config (backend URL, LAN flag) available before any page script:
 * same object /api/runtime/config.js publishes, which then leaves it as is.
 */
const runtimeConfig: unknown = ipcRenderer.sendSync('runtime:get-config')
if (runtimeConfig && typeof runtimeConfig === 'object') {
  contextBridge.exposeInMainWorld('__POS_RUNTIME__', runtimeConfig)
}

/** Read-only runtime endpoints (OS-assigned ports). Exposes no secrets or process control. */
contextBridge.exposeInMainWorld('posRuntime', {
  getEndpoints: () => ipcRenderer.invoke('runtime:get-endpoints') as Promise<{
    frontendUrl: string
    backendUrl: string
    lanUrl: string | null
    lanSecureUrl: string | null
    printManagerPort: number | null
  } | null>
})

/** Stable device id of this installation (see services/deviceIdentity). */
contextBridge.exposeInMainWorld('posDevice', {
  getId: () => ipcRenderer.invoke('device:get-id') as Promise<string | null>,
  adoptId: (candidate: string) => ipcRenderer.invoke('device:adopt-id', candidate) as Promise<string | null>
})

/** Salida de la aplicación; el proceso principal pide confirmación antes de cerrar. */
contextBridge.exposeInMainWorld('posApp', {
  quit: () => ipcRenderer.invoke('app:quit') as Promise<boolean>
})

/** Carga de credenciales fiscales con diálogos del sistema: la página solo sabe si se cargó. */
contextBridge.exposeInMainWorld('posFiscal', {
  isAvailable: () => ipcRenderer.invoke('fiscal:credentials-available') as Promise<boolean>,
  loadCredential: (request: { kind: string, storeId: string, rangeId?: string, grant: string }) =>
    ipcRenderer.invoke('fiscal:load-credential', request) as Promise<{ ok: boolean, message: string, cancelled?: boolean }>
})
