/* eslint-disable no-undef, no-console, @typescript-eslint/no-require-imports -- Node CommonJS dev script */
'use strict'

/**
 * `npm run dev:https` — HTTPS origin for the dev front + backend (camera on LAN phones).
 *
 * Requires `next dev` and the backend already running on this machine.
 *   DEV_HTTPS_PORT     port to listen on (default 3443)
 *   PORT               `next dev` port (default 3000)
 *   POS_DEV_BACKEND_PORT backend port (default 4000)
 *
 * The self-signed certificate lives in .dev-https/ (*.pem is git-ignored) and is
 * regenerated when the LAN IP changes or it is about to expire.
 */

const { execFileSync } = require('node:child_process')
const { X509Certificate } = require('node:crypto')
const fs = require('node:fs')
const https = require('node:https')
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')

const { createDevHttpsGateway } = require('./gateway.cjs')

const CERT_DIR = path.join(__dirname, '..', '..', '.dev-https')
const KEY_FILE = path.join(CERT_DIR, 'key.pem')
const CERT_FILE = path.join(CERT_DIR, 'cert.pem')
const RENEW_BEFORE_MS = 7 * 24 * 60 * 60 * 1000

const portFrom = (raw, fallback) => {
  const port = Number(raw)
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : fallback
}

/** Same selection as lanIpv4() in next.config.mjs (Wi-Fi first, no virtual adapters). */
const lanIpv4 = () => {
  const virtual = /^(lo|docker|br-|veth|vmnet|vboxnet|utun|awdl|llw|bridge|tun|tap|zt|tailscale|wg)/i
  const preferred = /^(en0|wlan|wl|wi-?fi|wireless|eth0|en1|ethernet)/i
  const candidates = []
  for (const [name, configs] of Object.entries(os.networkInterfaces())) {
    if (!configs || virtual.test(name)) {continue}
    for (const config of configs) {
      if (config.family === 'IPv4' && !config.internal && !config.address.startsWith('169.254.')) {
        candidates.push({ name, address: config.address })
      }
    }
  }
  return (candidates.find(item => preferred.test(item.name)) ?? candidates[0])?.address ?? null
}

const subjectAltName = (hostnames) =>
  hostnames.map(name => `${net.isIP(name) ? 'IP' : 'DNS'}:${name}`).join(',')

const certificateCovers = (hostnames) => {
  try {
    const cert = new X509Certificate(fs.readFileSync(CERT_FILE))
    fs.accessSync(KEY_FILE)
    const fresh = new Date(cert.validTo).getTime() - Date.now() > RENEW_BEFORE_MS
    return fresh && hostnames.every(name => (net.isIP(name) ? cert.checkIP(name) : cert.checkHost(name)) !== undefined)
  } catch {
    return false
  }
}

const ensureCertificate = (hostnames) => {
  if (certificateCovers(hostnames)) {return false}
  fs.mkdirSync(CERT_DIR, { recursive: true })
  try {
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes',
      '-keyout', KEY_FILE, '-out', CERT_FILE, '-days', '365',
      '-subj', '/CN=POS dev LAN',
      '-addext', `subjectAltName=${subjectAltName(hostnames)}`,
      '-addext', 'basicConstraints=critical,CA:FALSE',
      '-addext', 'keyUsage=critical,digitalSignature',
      '-addext', 'extendedKeyUsage=serverAuth'
    ], { stdio: ['ignore', 'ignore', 'pipe'] })
  } catch (error) {
    throw new Error(`No se pudo generar el certificado con openssl: ${error.stderr?.toString().trim() || error.message}`)
  }
  fs.chmodSync(KEY_FILE, 0o600)
  return true
}

const reachable = (port) => new Promise((resolve) => {
  const socket = net.connect({ host: '127.0.0.1', port })
  socket.setTimeout(1500)
  socket.once('connect', () => {socket.destroy(); resolve(true)})
  socket.once('timeout', () => {socket.destroy(); resolve(false)})
  socket.once('error', () => resolve(false))
})

async function main() {
  const port = portFrom(process.env.DEV_HTTPS_PORT, 3443)
  const frontendPort = portFrom(process.env.PORT, 3000)
  const backendPort = portFrom(process.env.POS_DEV_BACKEND_PORT, 4000)
  const lanIp = lanIpv4()
  const hostnames = [...(lanIp ? [lanIp] : []), 'localhost', '127.0.0.1']

  const created = ensureCertificate(hostnames)
  const gateway = createDevHttpsGateway({ frontendPort, backendPort, hostnames, port: () => port })
  const server = https.createServer({ key: fs.readFileSync(KEY_FILE), cert: fs.readFileSync(CERT_FILE) }, gateway.onRequest)
  server.on('upgrade', gateway.onUpgrade)
  server.on('error', (error) => {
    console.error(error.code === 'EADDRINUSE'
      ? `El puerto ${port} está en uso. Define DEV_HTTPS_PORT con otro puerto.`
      : `HTTPS de desarrollo: ${error.message}`)
    process.exit(1)
  })

  server.listen(port, '0.0.0.0', async () => {
    console.log(`\nHTTPS de desarrollo: https://${lanIp ?? 'localhost'}:${port}`)
    console.log(`  front → http://localhost:${frontendPort} · backend → http://localhost:${backendPort}`)
    if (created) {console.log('  Certificado nuevo (.dev-https/): cada dispositivo debe aceptarlo otra vez.')}
    console.log('  En el teléfono: abrir la dirección, «Configuración avanzada» → «Continuar», e iniciar sesión.')
    if (!lanIp) {console.warn('  Sin IP de red local: solo accesible desde este equipo.')}
    if (!await reachable(frontendPort)) {console.warn(`  Aviso: nada responde en el puerto ${frontendPort} (next dev).`)}
    if (!await reachable(backendPort)) {console.warn(`  Aviso: nada responde en el puerto ${backendPort} (backend).`)}
  })

  const stop = () => {server.close(); process.exit(0)}
  process.on('SIGINT', stop)
  process.on('SIGTERM', stop)
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
