// app/api/port/route.ts
/**
 * @deprecated Returns a port that is free *now* but not reserved: another
 * process can take it before anyone binds it. Bind with `listen(0)` (see
 * electron/src/runtime/portAllocator.ts) and read the effective endpoint from
 * /api/runtime/config.js or /api/ws instead. Kept only for pkg-hook
 * `usePortFetcher` compatibility; no consumer in this app.
 */
import { getPort } from 'get-port-please'
import { NextResponse } from 'next/server'

export async function GET() {
    const port = await getPort()
    return NextResponse.json({ port })
}
