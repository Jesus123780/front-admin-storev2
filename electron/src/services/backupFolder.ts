import { isLocalPageUrl } from './fiscalCredentials'

export const PICK_BACKUP_FOLDER_CHANNEL = 'backups:pick-folder'

interface PickEvent { sender: unknown, senderFrame: { url: string } | null }
interface BackupFolderDeps {
  /** Página de la ventana principal; null si no hay ventana. */
  mainPage: () => unknown
  frontendUrl: () => string | undefined
  /** Selector del sistema; null si la persona cancela. */
  pick: () => Promise<string | null>
}

/**
 * Selector nativo de la carpeta de copias, solo para la ventana principal con la página local. Aquí no se escribe nada:
 * el backend valida la ruta y exige propietario y equipo principal.
 */
export const registerBackupFolderChannel = (ipc: { handle: (channel: string, listener: (event: PickEvent) => unknown) => void }, deps: BackupFolderDeps): void => {
  let open: Promise<string | null> | null = null
  ipc.handle(PICK_BACKUP_FOLDER_CHANNEL, async event => {
    const page = deps.mainPage()
    if (!page || event.sender !== page || !isLocalPageUrl(event.senderFrame?.url, deps.frontendUrl())) {throw new Error('Solicitud IPC no autorizada')}
    // Dos clics no abren dos selectores.
    open ??= deps.pick().finally(() => { open = null })
    return await open
  })
}
