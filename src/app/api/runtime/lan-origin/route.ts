import os from 'node:os'

import { resolveLanOrigin } from '@/server/runtime/lanOrigin'

// Read on every request: the network (and the port) can change between launches.
export const dynamic = 'force-dynamic'

export function GET (request: Request) {
  const origin = resolveLanOrigin({ requestUrl: request.url, env: process.env, interfaces: os.networkInterfaces() })
  return Response.json({ origin }, {
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin'
    }
  })
}
