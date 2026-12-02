import type { Server } from 'node:http'

export const LOOPBACK = '127.0.0.1'

export async function listenLocal(server: Server, host = LOOPBACK): Promise<number> {
  return await new Promise((resolve, reject) => {
    const onError = (error: Error) => reject(error)
    server.once('error', onError)
    server.listen(0, host, () => {
      server.removeListener('error', onError)
      const address = server.address()
      if (address && typeof address === 'object') resolve(address.port)
      else reject(new Error('No se pudo confirmar el puerto del servicio'))
    })
  })
}

export function closeLocal(server: Server): void {
  server.close()
  server.closeAllConnections()
}
