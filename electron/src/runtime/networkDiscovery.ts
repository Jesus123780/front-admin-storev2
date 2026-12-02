import { execFile } from 'node:child_process'
import { type NetworkInterfaceInfo, networkInterfaces } from 'node:os'

/** Virtual / tunnel / VPN interfaces never represent the shop LAN. */
const VIRTUAL_INTERFACE = /^(lo\d*$|loopback|docker|br-|veth|vEthernet|vmnet|vbox|utun|awdl|llw|bridge|tun|tap|zt|tailscale|wg|ppp|ipsec|wintun|zerotier)/i
/** Wi‑Fi / primary Ethernet first (macOS en0, Linux wlan/eth, Windows "Wi-Fi"/"Ethernet"). */
const PREFERRED_INTERFACE = /^(en0|wlan|wl|wi-?fi|wireless|eth0|en1|ethernet)/i

type Interfaces = NodeJS.Dict<NetworkInterfaceInfo[]>

/**
 * IPv4 other LAN devices can use to reach this machine. An explicit
 * interface (POS_LAN_INTERFACE) or address (POS_LAN_IPV4) wins; IPv6 is not
 * advertised because link-local scopes make shareable URLs unreliable.
 */
export function lanIpv4(env: NodeJS.ProcessEnv = process.env, interfaces: Interfaces = networkInterfaces()): string | null {
  const candidates: Array<{ name: string; address: string }> = []
  for (const [name, configs] of Object.entries(interfaces)) {
    if (!configs) {continue}
    if (env.POS_LAN_INTERFACE ? name !== env.POS_LAN_INTERFACE : VIRTUAL_INTERFACE.test(name)) {continue}
    for (const config of configs) {
      if (config.family !== 'IPv4' || config.internal || config.address.startsWith('169.254.')) {continue}
      if (env.POS_LAN_IPV4 && env.POS_LAN_IPV4 !== config.address) {continue}
      candidates.push({ name, address: config.address })
    }
  }
  const preferred = candidates.find((candidate) => PREFERRED_INTERFACE.test(candidate.name))
  return (preferred ?? candidates[0])?.address ?? null
}

/** Read hardware metadata off the main thread. Unknown adapters fail closed on desktop. */
export function physicalLanReader(env: NodeJS.ProcessEnv, onDiscovery: () => void): () => string | null {
  let physical = new Set<string>()
  let nextProbe = 0
  let pending = false
  const windows = process.platform === 'win32'
  return () => {
    const interfaces = networkInterfaces()
    if (!pending && Date.now() >= nextProbe && (windows || process.platform === 'darwin')) {
      pending = true
      const command = windows ? 'powershell.exe' : '/usr/sbin/ioreg'
      const args = windows
        ? ['-NoProfile', '-NonInteractive', '-Command',
          '[Console]::OutputEncoding = [Text.UTF8Encoding]::new(); Get-NetAdapter -Physical | Where-Object Status -eq Up | ForEach-Object Name']
        : ['-r', '-c', 'IOEthernetInterface', '-d', '1', '-l']
      execFile(command, args, { timeout: 4000, windowsHide: true }, (error, output) => {
        pending = false
        nextProbe = Date.now() + 15_000
        if (error) {return}
        physical = new Set(windows
          ? output.split(/\r?\n/).map(name => name.trim().toLowerCase()).filter(Boolean)
          : [...output.matchAll(/"BSD Name" = "(en\d+)"/g)]
            .map(([, name]) => name))
        onDiscovery()
      })
    }
    if (env.POS_LAN_INTERFACE || env.POS_LAN_IPV4) {return lanIpv4(env, interfaces)}
    return lanIpv4(env, Object.fromEntries(Object.entries(interfaces)
      .filter(([name]) => physical.has(name.toLowerCase()))))
  }
}

/** Polls the LAN address and reports changes (Wi‑Fi switch, DHCP renewal, cable unplugged). */
export function watchLanAddress(
  onChange: (next: string | null, previous: string | null) => void,
  intervalMs = 15_000,
  read: () => string | null = () => lanIpv4()
): () => void {
  let current = read()
  const timer = setInterval(() => {
    const next = read()
    if (next !== current) {
      const previous = current
      current = next
      onChange(next, previous)
    }
  }, intervalMs)
  timer.unref()
  return () => clearInterval(timer)
}
