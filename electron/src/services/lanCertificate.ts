import {
  createPrivateKey, generateKeyPairSync, type KeyObject, randomBytes, sign, X509Certificate
} from 'node:crypto'
import {
  chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync
} from 'node:fs'
import { isIPv4 } from 'node:net'
import { join } from 'node:path'

/**
 * Certificado autofirmado del gateway de red local.
 *
 * Los navegadores solo dan cámara en vivo en un contexto seguro, así que el gateway
 * ofrece también https. No hay autoridad que firme una IP privada: el certificado es
 * propio de cada instalación y el teléfono muestra una vez el aviso de «no confiable».
 *
 * Se genera con node:crypto (sin openssl ni dependencias): el instalador de Windows
 * no trae openssl.
 */
export interface LanCertificate {
  key: string
  cert: string
}

const DAY_MS = 24 * 60 * 60 * 1000
const VALID_DAYS = 820
const RENEW_BEFORE_DAYS = 30

const OID = {
  ecdsaWithSha256: '1.2.840.10045.4.3.2',
  commonName: '2.5.4.3',
  basicConstraints: '2.5.29.19',
  keyUsage: '2.5.29.15',
  extKeyUsage: '2.5.29.37',
  subjectAltName: '2.5.29.17',
  serverAuth: '1.3.6.1.5.5.7.3.1'
}

const derLength = (length: number): Buffer => {
  if (length < 0x80) {return Buffer.from([length])}
  const bytes: number[] = []
  for (let rest = length; rest > 0; rest = Math.floor(rest / 256)) {bytes.unshift(rest % 256)}
  return Buffer.from([0x80 | bytes.length, ...bytes])
}

const tlv = (tag: number, ...content: Buffer[]): Buffer => {
  const body = Buffer.concat(content)
  return Buffer.concat([Buffer.from([tag]), derLength(body.length), body])
}

const sequence = (...items: Buffer[]): Buffer => tlv(0x30, ...items)

const integer = (bytes: Buffer): Buffer => {
  let start = 0
  while (start < bytes.length - 1 && bytes[start] === 0) {start += 1}
  const trimmed = bytes.subarray(start)
  // El bit alto marcaría un negativo: se antepone un cero.
  return tlv(0x02, trimmed[0] >= 0x80 ? Buffer.concat([Buffer.from([0]), trimmed]) : trimmed)
}

const oid = (dotted: string): Buffer => {
  const [first, second, ...rest] = dotted.split('.').map(Number)
  const bytes: number[] = [first * 40 + second]
  for (const part of rest) {
    const chunk: number[] = [part % 128]
    for (let value = Math.floor(part / 128); value > 0; value = Math.floor(value / 128)) {chunk.unshift(0x80 | (value % 128))}
    bytes.push(...chunk)
  }
  return tlv(0x06, Buffer.from(bytes))
}

const utcTime = (date: Date): Buffer => {
  const two = (value: number): string => String(value).padStart(2, '0')
  const text = two(date.getUTCFullYear() % 100) + two(date.getUTCMonth() + 1) + two(date.getUTCDate()) +
    two(date.getUTCHours()) + two(date.getUTCMinutes()) + two(date.getUTCSeconds()) + 'Z'
  return tlv(0x17, Buffer.from(text, 'ascii'))
}

const extension = (id: string, critical: boolean, value: Buffer): Buffer =>
  sequence(oid(id), ...(critical ? [tlv(0x01, Buffer.from([0xff]))] : []), tlv(0x04, value))

const name = (commonName: string): Buffer =>
  sequence(tlv(0x31, sequence(oid(OID.commonName), tlv(0x0c, Buffer.from(commonName, 'utf8')))))

const toPem = (label: string, der: Buffer): string =>
  `-----BEGIN ${label}-----\n${(der.toString('base64').match(/.{1,64}/g) ?? []).join('\n')}\n-----END ${label}-----\n`

/**
 * Certificado X.509 v3 autofirmado (ECDSA P-256, SHA-256) para una IPv4.
 * @param address - IPv4 de la red local que cubre el certificado.
 * @param now - Fecha de emisión (inyectable en pruebas).
 */
export const createLanCertificate = (address: string, now: Date = new Date()): LanCertificate => {
  if (!isIPv4(address)) {throw new Error('lan certificate: se esperaba una IPv4')}
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const algorithm = sequence(oid(OID.ecdsaWithSha256))
  const subject = name(`POS ${address}`)
  const serial = randomBytes(16)
  serial[0] = (serial[0] & 0x7f) | 0x01

  const extensions = sequence(
    extension(OID.basicConstraints, true, sequence()),
    // digitalSignature
    extension(OID.keyUsage, true, tlv(0x03, Buffer.from([0x07, 0x80]))),
    extension(OID.extKeyUsage, false, sequence(oid(OID.serverAuth))),
    extension(OID.subjectAltName, false, sequence(tlv(0x87, Buffer.from(address.split('.').map(Number)))))
  )

  const tbs = sequence(
    tlv(0xa0, integer(Buffer.from([2]))),
    integer(serial),
    algorithm,
    subject,
    // Un día hacia atrás: el reloj del teléfono puede ir atrasado.
    sequence(utcTime(new Date(now.getTime() - DAY_MS)), utcTime(new Date(now.getTime() + VALID_DAYS * DAY_MS))),
    subject,
    publicKey.export({ type: 'spki', format: 'der' }),
    tlv(0xa3, extensions)
  )
  const signature = sign('sha256', tbs, privateKey)
  const certificate = sequence(tbs, algorithm, tlv(0x03, Buffer.from([0]), signature))

  return {
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    cert: toPem('CERTIFICATE', certificate)
  }
}

/** Sirve para esta IP, la llave coincide y no vence pronto. */
export const lanCertificateCovers = (certificate: LanCertificate, address: string, now: Date = new Date()): boolean => {
  try {
    const parsed = new X509Certificate(certificate.cert)
    const key: KeyObject = createPrivateKey(certificate.key)
    return parsed.checkIP(address) !== undefined && parsed.checkPrivateKey(key) &&
      new Date(parsed.validFrom).getTime() <= now.getTime() &&
      new Date(parsed.validTo).getTime() - now.getTime() > RENEW_BEFORE_DAYS * DAY_MS
  } catch {
    return false
  }
}

/**
 * Certificado guardado en `directory`; se vuelve a generar cuando cambia la IP, falta
 * poco para que venza o los archivos no sirven. Reutilizarlo evita que el teléfono
 * vuelva a pedir la excepción en cada arranque.
 * @returns null si no se pudo leer ni generar: el gateway sigue solo con http.
 */
export const ensureLanCertificate = (directory: string, address: string, now: Date = new Date()): LanCertificate | null => {
  const keyFile = join(directory, 'key.pem')
  const certFile = join(directory, 'cert.pem')
  try {
    if (existsSync(keyFile) && existsSync(certFile)) {
      const stored = { key: readFileSync(keyFile, 'utf8'), cert: readFileSync(certFile, 'utf8') }
      if (lanCertificateCovers(stored, address, now)) {return stored}
    }
    const created = createLanCertificate(address, now)
    mkdirSync(directory, { recursive: true })
    writeFileSync(keyFile, created.key, { mode: 0o600 })
    // writeFileSync no cambia el modo de un archivo que ya existía.
    chmodSync(keyFile, 0o600)
    writeFileSync(certFile, created.cert)
    return created
  } catch {
    return null
  }
}
