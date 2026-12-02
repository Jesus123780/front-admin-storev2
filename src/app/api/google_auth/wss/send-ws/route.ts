import { ensureRealtimeHub, originMatchesHost } from '@/server/realtime/realtimeHub'

/**
 * Same-origin JSON only. /api/* is not covered by the middleware, and a
 * cross-site `no-cors` POST (text/plain) would otherwise reach every client.
 */
const isSameOriginJson = (req: Request): boolean => {
  const fetchSite = req.headers.get('sec-fetch-site')
  if (fetchSite && fetchSite !== 'same-origin') {return false}
  if (!originMatchesHost(req.headers.get('origin'), req.headers.get('host'))) {return false}
  return (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() === 'application/json'
}

export async function POST(req: Request) {
  if (!isSameOriginJson(req)) {
    return new Response('Forbidden', { status: 403 })
  }
  try {
    const body = await req.json()
    const { message } = body

    if (!message || typeof message !== 'string') {
      return new Response('Missing message', { status: 400 })
    }

    // Broadcast through the shared hub; it is never closed per request.
    const hub = await ensureRealtimeHub()
    hub.broadcast(message)

    return new Response(JSON.stringify({ success: true }))
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('Error sending WS message:', err instanceof Error ? err.message : 'unknown')
    return new Response('Internal Server Error', { status: 500 })
  }
}
