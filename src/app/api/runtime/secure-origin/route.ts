import net from 'node:net'

import { resolveSecureOrigin } from '@/server/runtime/secureOrigin'

// Read on every request: the gateway can be started or stopped at any time.
export const dynamic = 'force-dynamic'

const isOpen = (port: number): Promise<boolean> => new Promise((resolve) => {
  const socket = net.connect({ host: '127.0.0.1', port })
  socket.setTimeout(300)
  socket.once('connect', () => { socket.destroy(); resolve(true) })
  socket.once('timeout', () => { socket.destroy(); resolve(false) })
  socket.once('error', () => resolve(false))
})

export async function GET (request: Request) {
  const origin = await resolveSecureOrigin({ host: request.headers.get('host'), env: process.env, isOpen })
  return Response.json({ origin }, {
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin'
    }
  })
}
