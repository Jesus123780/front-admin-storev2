/**
 * LAN origin of this app, for links meant to be opened from another device
 * (e.g. a QR scanned with a phone). `localhost` only works on this machine.
 *
 * Web/dev only: the desktop app publishes its own LAN URL through
 * `window.posRuntime.getEndpoints()` (it knows whether LAN access is enabled).
 */
import type { NetworkInterfaceInfo } from 'node:os'

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>

const VIRTUAL = /^(lo|docker|br-|veth|vmnet|vboxnet|utun|awdl|llw|bridge|tun|tap|zt|tailscale|wg)/i
const PREFERRED = /^(en0|wlan|wl|wi-?fi|wireless|eth0|en1|ethernet)/i

/**
 * LAN IPv4 of this machine (Wi‑Fi/Ethernet first). Same rule as next.config.mjs.
 * @param interfaces - Result of `os.networkInterfaces()`.
 * @returns Address or null when the machine has no LAN interface.
 */
export const pickLanIpv4 = (interfaces: Interfaces): string | null => {
  const candidates: Array<{ name: string, address: string }> = []
  for (const [name, configs] of Object.entries(interfaces)) {
    if (!configs || VIRTUAL.test(name)) {continue}
    for (const config of configs) {
      if (config.family === 'IPv4' && !config.internal && !config.address.startsWith('169.254.')) {
        candidates.push({ name, address: config.address })
      }
    }
  }
  return (candidates.find(item => PREFERRED.test(item.name)) ?? candidates[0])?.address ?? null
}

/**
 * Origin other devices can use to reach this app, or null when it cannot be told.
 * @param input - Request URL, environment and network interfaces.
 * @param input.requestUrl - URL of the incoming request (gives protocol and port).
 * @param input.env - Process environment.
 * @param input.interfaces - Result of `os.networkInterfaces()`.
 * @returns e.g. `http://192.168.1.20:3000`, or null.
 */
export const resolveLanOrigin = ({ requestUrl, env, interfaces }: {
  requestUrl: string
  env: Readonly<Record<string, string | undefined>>
  interfaces: Interfaces
}): string | null => {
  // Desktop-managed runtime: the shell decides (LAN may be disabled); never guess here.
  if (env.POS_RUNTIME_MANAGED === '1') {return null}
  const address = pickLanIpv4(interfaces)
  if (!address) {return null}
  let url: URL
  try {
    url = new URL(requestUrl)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {return null}
  return `${url.protocol}//${address}${url.port ? `:${url.port}` : ''}`
}
