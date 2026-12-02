import { readRuntimeConfig, runtimeConfigScript } from '@/server/runtime/runtimeConfig'

// Read on every request: the backend port can change between launches/restarts.
export const dynamic = 'force-dynamic'

export function GET() {
  return new Response(runtimeConfigScript(readRuntimeConfig()), {
    headers: {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      // Not embeddable by other sites (<script src> cross-site).
      'Cross-Origin-Resource-Policy': 'same-origin'
    }
  })
}
