import { ensureRealtimeHub } from '@/server/realtime/realtimeHub'

export const dynamic = 'force-dynamic'

/** Effective realtime endpoint. The hub is created once per process (see realtimeHub.ts). */
export async function GET() {
  try {
    const { endpoint } = await ensureRealtimeHub()
    return Response.json({ active: true, ...endpoint }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return Response.json({ active: false, port: null, error: message }, { status: 503 })
  }
}
