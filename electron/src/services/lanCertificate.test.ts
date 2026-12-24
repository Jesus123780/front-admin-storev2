import { X509Certificate } from 'node:crypto'
import {
  mkdtempSync, readFileSync, rmSync, statSync, writeFileSync
} from 'node:fs'
import { createServer, get } from 'node:https'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
 createLanCertificate, ensureLanCertificate, lanCertificateCovers 
} from './lanCertificate'

const DAY_MS = 24 * 60 * 60 * 1000

describe('certificado del gateway de red local', () => {
  let directory: string
  beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'lan-cert-')) })
  afterEach(() => { rmSync(directory, { recursive: true, force: true }) })

  it('genera un certificado de servidor válido para la IP', () => {
    const created = createLanCertificate('192.168.10.10')
    const parsed = new X509Certificate(created.cert)
    expect(parsed.checkIP('192.168.10.10')).toBe('192.168.10.10')
    expect(parsed.checkIP('192.168.10.11')).toBeUndefined()
    expect(parsed.subject).toContain('POS 192.168.10.10')
    expect(parsed.ca).toBe(false)
    expect(parsed.verify(parsed.publicKey)).toBe(true)
    expect(parsed.keyUsage).toContain('1.3.6.1.5.5.7.3.1')
    expect(lanCertificateCovers(created, '192.168.10.10')).toBe(true)
  })

  it('un cliente TLS que confía en él completa la conexión verificando la IP', async () => {
    const created = createLanCertificate('127.0.0.1')
    const server = createServer(created, (_req, res) => { res.end('ok') })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    try {
      const body = await new Promise<string>((resolve, reject) => {
        get({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, ca: created.cert, agent: false }, (res) => {
          let text = ''
          res.setEncoding('utf8')
          res.on('data', (chunk: string) => { text += chunk })
          res.on('end', () => resolve(text))
        }).on('error', reject)
      })
      expect(body).toBe('ok')
    } finally {
      await new Promise(resolve => server.close(resolve))
    }
  })

  it('rechaza lo que no es una IPv4', () => {
    expect(() => createLanCertificate('example.com')).toThrow('IPv4')
  })

  it('reutiliza el guardado y deja la llave privada solo para el usuario', () => {
    const first = ensureLanCertificate(directory, '192.168.10.10')
    const second = ensureLanCertificate(directory, '192.168.10.10')
    expect(first).not.toBeNull()
    expect(second?.cert).toBe(first?.cert)
    if (process.platform !== 'win32') {
      expect(statSync(join(directory, 'key.pem')).mode & 0o777).toBe(0o600)
    }
  })

  it('lo regenera cuando cambia la IP, está por vencer o los archivos no sirven', () => {
    const first = ensureLanCertificate(directory, '192.168.10.10')
    const moved = ensureLanCertificate(directory, '192.168.10.20')
    expect(moved?.cert).not.toBe(first?.cert)
    expect(lanCertificateCovers(moved!, '192.168.10.20')).toBe(true)

    const later = new Date(Date.now() + 800 * DAY_MS)
    expect(lanCertificateCovers(moved!, '192.168.10.20', later)).toBe(false)
    expect(ensureLanCertificate(directory, '192.168.10.20', later)?.cert).not.toBe(moved?.cert)

    writeFileSync(join(directory, 'cert.pem'), 'basura')
    const repaired = ensureLanCertificate(directory, '192.168.10.20')
    expect(repaired && lanCertificateCovers(repaired, '192.168.10.20')).toBe(true)
    expect(readFileSync(join(directory, 'cert.pem'), 'utf8')).toBe(repaired?.cert)
  })

  it('no acepta una llave que no corresponde al certificado', () => {
    const one = createLanCertificate('192.168.10.10')
    const other = createLanCertificate('192.168.10.10')
    expect(lanCertificateCovers({ cert: one.cert, key: other.key }, '192.168.10.10')).toBe(false)
  })

  it('devuelve null si no puede escribir, sin lanzar', () => {
    const file = join(directory, 'archivo')
    writeFileSync(file, 'x')
    expect(ensureLanCertificate(join(file, 'dentro'), '192.168.10.10')).toBeNull()
  })
})
