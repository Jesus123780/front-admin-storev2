/**
 * HTTPS origin of this same app, for the one thing plain http cannot do on a LAN address:
 * live camera access (browsers require a secure context). Development only: it is the
 * gateway started with `npm run dev:https`. The packaged app publishes none.
 */
const HOSTNAME = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/i
const LOOPBACK = /^(localhost|127(?:\.\d{1,3}){3})$/i

export const secureGatewayPort = (env: NodeJS.ProcessEnv): number => {
  const port = Number(env.DEV_HTTPS_PORT ?? 3443)
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : 3443
}

/**
 * @param input - Host the page was requested with, environment and gateway probe.
 * @param input.host - `Host` header of the request (may carry a port).
 * @param input.env - Process environment.
 * @param input.isOpen - Whether something listens on the gateway port of this machine.
 * @returns e.g. `https://192.168.1.20:3443`, or null when there is no secure origin to offer.
 */
export const resolveSecureOrigin = async ({ host, env, isOpen }: {
  host: string | null
  env: NodeJS.ProcessEnv
  isOpen: (port: number) => Promise<boolean>
}): Promise<string | null> => {
  if (env.NODE_ENV === 'production') {return null}
  const hostname = (host ?? '').trim().replace(/:\d+$/, '')
  // localhost is already a secure context: nothing to offer there.
  if (!HOSTNAME.test(hostname) || LOOPBACK.test(hostname)) {return null}
  const port = secureGatewayPort(env)
  return await isOpen(port) ? `https://${hostname}:${port}` : null
}
