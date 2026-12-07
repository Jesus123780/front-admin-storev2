import { readFileSync } from 'node:fs'
import {
 createServer, type IncomingMessage, type Server, type ServerResponse 
} from 'node:http'
import { join } from 'node:path'

import next from 'next'

import { listenExclusive } from '../runtime/portAllocator'

/** Historical port of the packaged app: kept as a choice so existing local storage (per origin) survives. */
export const LEGACY_NEXT_PORT = 30011

export interface NextServerHandle {
  server: Server
  host: string
  port: number
  close: () => Promise<void>
}

export interface StartNextOptions {
  dir: string
  host: string
  preferred?: ReadonlyArray<number | null | undefined>
  createNextApp?: typeof next
  handleLocalRequest?: (req: IncomingMessage, res: ServerResponse) => boolean
}

/**
 * The packaged app ships `.next/standalone` (no next.config). Next's own
 * standalone server.js exports the build config through this variable; do
 * the same so headers, images and env from next.config keep applying.
 */
export function loadStandaloneConfig(dir: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.__NEXT_PRIVATE_STANDALONE_CONFIG) {return true}
  try {
    const file = JSON.parse(readFileSync(join(dir, '.next', 'required-server-files.json'), 'utf8')) as { config?: unknown }
    if (!file.config) {return false}
    env.__NEXT_PRIVATE_STANDALONE_CONFIG = JSON.stringify(file.config)
    return true
  } catch {
    return false
  }
}

type Handler = (req: IncomingMessage, res: ServerResponse) => Promise<void>

/**
 * Next.js production server owned by the desktop shell. The HTTP listener is
 * created here (not by Next) so the port is bound once, with fallback, and
 * the effective port is known before Next prepares.
 */
export async function startNextJSServer(options: StartNextOptions): Promise<NextServerHandle> {
  let handle: Handler | undefined
  const server = createServer((req, res) => {
    if (options.handleLocalRequest?.(req, res)) {return}
    if (!handle) {
      res.writeHead(503, { 'Retry-After': '1' }).end()
      return
    }
    void handle(req, res)
  })
  server.keepAliveTimeout = 5000

  const { port, guard } = await listenExclusive(server, {
    service: 'frontend',
    host: options.host,
    preferred: [...(options.preferred ?? []), LEGACY_NEXT_PORT]
  })

  try {
    loadStandaloneConfig(options.dir)
    // Next corre dentro de este proceso y `process.cwd()` no es la carpeta del front: las rutas
    // que leen archivos propios (p. ej. la imagen por defecto en /api/images) la toman de aquí.
    process.env.POS_APP_DIR = options.dir
    const app = (options.createNextApp ?? next)({
      dir: options.dir,
      dev: false,
      customServer: true,
      hostname: 'localhost',
      port
    })
    await app.prepare()
    handle = app.getRequestHandler() as Handler
  } catch (error) {
    server.close()
    guard?.close()
    throw error
  }

  return {
    server,
    host: options.host,
    port,
    // Upgraded (WebSocket) sockets are not closed by closeAllConnections():
    // the realtime hub must be closed first (ServiceOrchestrator.stop).
    close: async () => {
      await Promise.all([
        new Promise<void>((resolve) => {
          server.close(() => resolve())
          server.closeAllConnections()
        }),
        guard ? new Promise<void>((resolve) => guard.close(() => resolve())) : undefined
      ])
    }
  }
}
