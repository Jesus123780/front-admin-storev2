/**
 * Selección de clips de la voz es-CO (port tipado de voz.mjs del paquete Voz-POS-CO).
 * Prioridad: frase completa del evento (pago-25500) → importe completo (importe-25500) →
 * bloques (mil-25, cop-500) → palabras sueltas.
 */
export const MAX_ANNOUNCEABLE_PESOS = 999_999_999

export interface VoiceEventDefinition {
  clip: string
  monto: boolean
}
export type VoiceEvents = Readonly<Record<string, VoiceEventDefinition>>
export type HasClip = (key: string) => boolean

const UNITS = 'cero un dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiun veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve'.split(' ')
const TENS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa']
const HUNDREDS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos']

const assertPesos = (n: number): void => {
  if (!Number.isSafeInteger(n) || n < 0 || n > MAX_ANNOUNCEABLE_PESOS) {
    throw new RangeError('Se esperan pesos enteros de 0 a 999.999.999')
  }
}

const simple = (n: number): string[] => {
  if (n < 30) {return [UNITS[n]]}
  if (n < 100) {return [TENS[Math.floor(n / 10)], ...(n % 10 ? ['y', UNITS[n % 10]] : [])]}
  return [n === 100 ? 'cien' : HUNDREDS[Math.floor(n / 100)], ...(n % 100 ? simple(n % 100) : [])]
}

type GroupKind = 'millon' | 'mil' | 'cop'

/**
 * @param n pesos enteros entre 0 y 999.999.999
 * @param has indica si el paquete tiene un clip
 * @returns claves de clip en orden de reproducción
 */
export function amountKeys (n: number, has: HasClip): string[] {
  assertPesos(n)
  if (has(`importe-${n}`)) {return [`importe-${n}`]}
  if (n === 0) {return ['cero', 'pesos']}
  const keys: string[] = []
  // Sin bloque del paquete se usan palabras sueltas, con concordancia (un peso, un millón).
  const fallback = (x: number, kind: GroupKind, whole: boolean): string[] => {
    if (kind === 'millon') {return x === 1 && whole ? ['un', 'millon'] : [...simple(x), 'millones']}
    if (kind === 'mil') {return [...simple(x), 'mil']}
    return [...simple(x), n === 1 ? 'peso' : 'pesos']
  }
  const group = (value: number, kind: GroupKind): void => {
    let x = value
    if (!x) {return}
    if (x > 100 && x % 100) {
      keys.push(HUNDREDS[Math.floor(x / 100)])
      x %= 100
    }
    if (kind === 'mil' && x === 1 && Math.floor(n / 1000) % 1000 === 1) {keys.push('mil')}
    else if (kind === 'mil' && x === 2) {keys.push('dos-mil')}
    else if (has(`${kind}-${x}`)) {keys.push(`${kind}-${x}`)}
    else {keys.push(...fallback(x, kind, x === value))}
  }
  const millions = Math.floor(n / 1e6)
  // 101 millones requiere el plural aunque el último bloque sea «un».
  if (millions > 100 && millions % 100 === 1) {keys.push(...simple(millions), 'millones')}
  else {group(millions, 'millon')}
  if (n % 1e6 === 0) {return [...keys, ...(has('de-pesos') ? ['de-pesos'] : ['de', 'pesos'])]}
  group(Math.floor(n / 1000) % 1000, 'mil')
  if (n % 1000) {group(n % 1000, 'cop')}
  else {keys.push('pesos')}
  return keys
}

/** Importe en COP partido en pesos y centavos (el POS maneja hasta 2 decimales). */
export interface Money {
  pesos: number
  cents: number
}

const centsKeys = (cents: number): string[] => cents === 1 ? ['un', 'centavo'] : [...simple(cents), 'centavos']

/**
 * «cien pesos con cincuenta centavos», «cincuenta centavos», «un peso con un centavo».
 * @param money pesos enteros en rango y centavos 0–99
 */
export function moneyKeys (money: Money, has: HasClip): string[] {
  if (!Number.isInteger(money.cents) || money.cents < 0 || money.cents > 99) {
    throw new RangeError('Se esperan centavos enteros de 0 a 99')
  }
  if (money.cents === 0) {return amountKeys(money.pesos, has)}
  if (money.pesos === 0) {return centsKeys(money.cents)}
  return [...amountKeys(money.pesos, has), 'con', ...centsKeys(money.cents)]
}

/**
 * @param event evento del paquete (total, pago, cambio…)
 * @param amount importe en COP (hasta 2 decimales) si el evento lleva monto
 * @returns claves de clip; vacío si el evento con monto no aplica (p. ej. cambio de 0)
 */
export function eventKeys (event: string, amount: number | undefined, has: HasClip, events: VoiceEvents): string[] {
  const definition = Object.prototype.hasOwnProperty.call(events, event) ? events[event] : undefined
  if (!definition) {throw new Error(`Evento de voz desconocido: ${event}`)}
  if (!definition.monto) {return [definition.clip]}
  const money = toAnnounceableMoney(amount)
  if (!money) {throw new RangeError('Importe no anunciable')}
  if (money.pesos === 0 && money.cents === 0) {
    const free = events['sin-cobro']
    if (event === 'total' && free) {return [free.clip]}
    if (event === 'cambio') {return []}
  }
  const phrase = `${event}-${money.pesos}`
  return money.cents === 0 && has(phrase) ? [phrase] : [definition.clip, ...moneyKeys(money, has)]
}

/**
 * El POS maneja COP con hasta 2 decimales. Se anuncian importes de 0 a 999.999.999,99 con sus
 * centavos; más decimales, negativos o fuera de rango devuelven null y el anuncio omite el importe
 * sin tocar la venta.
 */
export function toAnnounceableMoney (value: unknown): Money | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {return null}
  const total = Math.round(value * 100)
  if (Math.abs(value * 100 - total) > 1e-6) {return null}
  const pesos = Math.floor(total / 100)
  return pesos <= MAX_ANNOUNCEABLE_PESOS ? { pesos, cents: total % 100 } : null
}

/** Importe anunciable en centavos enteros (para restar sin errores de coma flotante), o null. */
export function toAnnounceableCents (value: unknown): number | null {
  const money = toAnnounceableMoney(value)
  return money ? money.pesos * 100 + money.cents : null
}
