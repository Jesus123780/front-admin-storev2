import { isLocalPageUrl } from './fiscalCredentials'

export const OPEN_LOGS_FOLDER_CHANNEL = 'logs:open-folder'

interface OpenEvent { sender: unknown, senderFrame: { url: string } | null }
interface LogsFolderDeps {
  /** Página de la ventana principal; null si no hay ventana. */
  mainPage: () => unknown
  frontendUrl: () => string | undefined
  /** shell.openPath de la carpeta de registros: '' si se abrió, o el error del sistema. */
  open: () => Promise<string>
}

/** Abre la carpeta de registros en el explorador del sistema. La página no recibe la ruta ni el contenido. */
export const registerLogsFolderChannel = (ipc: { handle: (channel: string, listener: (event: OpenEvent) => unknown) => void }, deps: LogsFolderDeps): void => {
  ipc.handle(OPEN_LOGS_FOLDER_CHANNEL, async event => {
    const page = deps.mainPage()
    if (!page || event.sender !== page || !isLocalPageUrl(event.senderFrame?.url, deps.frontendUrl())) {throw new Error('Solicitud IPC no autorizada')}
    return (await deps.open()) === ''
  })
}
