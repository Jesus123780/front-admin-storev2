import { ensureRealtimeHub } from '@/server/realtime/realtimeHub'

export const dynamic = 'force-dynamic'

/** WebSocket URL of the shared realtime hub, built for the host the caller used. */
export async function GET(req: Request) {
  const { endpoint } = await ensureRealtimeHub()
  const page = new URL(req.url)
  const protocol = page.protocol === 'https:' ? 'wss:' : 'ws:'
  const port = endpoint.sameOrigin ? page.port : String(endpoint.port)
  const url = `${protocol}//${page.hostname}${port ? `:${port}` : ''}${endpoint.path}`
  return Response.json({ url }, { headers: { 'Cache-Control': 'no-store' } })
}
