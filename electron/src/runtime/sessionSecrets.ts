import { createHmac, randomBytes } from 'node:crypto'
import {
 existsSync, readFileSync, writeFileSync 
} from 'node:fs'
import { join } from 'node:path'

/**
 * Secretos de sesión del backend LOCAL, propios de cada instalación.
 *
 * El binario del backend ya no lleva el `.env` del desarrollador: JWT_SECRET (y los derivados) no pueden ser
 * iguales en todas las instalaciones ni viajar dentro del instalador. Se derivan con HMAC del secreto de la
 * instalación (cifrado con safeStorage). Si safeStorage no está disponible se usa una clave aleatoria local con
 * permisos 0600, en la misma carpeta que la base de datos que protege. Lo que ya venga en el entorno gana.
 */
export interface SessionSecrets { JWT_SECRET: string, JWT_REFRESH_SECRET: string, OTP_SECRET: string }

const derive = (base: string, label: string): string => createHmac('sha256', base).update(`pos-local:${label}`).digest('base64url')

export const localSigningKey = (dataDir: string): string => {
  const file = join(dataDir, 'session-signing-key')
  if (existsSync(file)) {
    const value = readFileSync(file, 'utf8').trim()
    if (value.length >= 32) {return value}
  }
  const value = randomBytes(48).toString('base64url')
  writeFileSync(file, value, { mode: 0o600 })
  return value
}

export const sessionSecrets = (dataDir: string, installationSecret: string | undefined, env: Readonly<Record<string, string | undefined>> = process.env): SessionSecrets => {
  const base = installationSecret && installationSecret.length >= 32 ? installationSecret : localSigningKey(dataDir)
  return {
    JWT_SECRET: env.JWT_SECRET || derive(base, 'jwt'),
    JWT_REFRESH_SECRET: env.JWT_REFRESH_SECRET || derive(base, 'jwt-refresh'),
    OTP_SECRET: env.OTP_SECRET || derive(base, 'otp')
  }
}
