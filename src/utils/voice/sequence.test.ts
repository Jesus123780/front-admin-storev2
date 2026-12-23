import fs from 'node:fs'
import path from 'node:path'

import { amountKeys, eventKeys, moneyKeys, toAnnounceableCents, toAnnounceableMoney, type VoiceEvents } from './sequence'

const voiceDir = path.join(process.cwd(), 'public/voice/es-pos')
const manifest = JSON.parse(fs.readFileSync(path.join(voiceDir, 'manifest.json'), 'utf8')) as Record<string, { texto: string, archivo: string }>
const installed = JSON.parse(fs.readFileSync(path.join(voiceDir, 'eventos.json'), 'utf8')) as VoiceEvents
const has = (key: string) => key in manifest
const spoken = (keys: string[]) => keys.map(key => manifest[key].texto).join(' ')

describe('paquete de voz instalado (Voz-POS)', () => {
  it('cada clip existe y es FLAC local, sin las demostraciones', () => {
    for (const { archivo } of Object.values(manifest)) {
      expect(archivo).toMatch(/^(avisos|moneda|numeros)\/[a-z0-9-]+\.flac$/)
      expect(fs.existsSync(path.join(voiceDir, archivo))).toBe(true)
    }
    expect(fs.existsSync(path.join(voiceDir, 'ejemplos'))).toBe(false)
  })

  it('cubre todos los casos de uso y cada evento apunta a un clip', () => {
    expect(Object.keys(installed).sort()).toEqual(['alternativa', 'cambio', 'confirmado', 'gracias', 'pago', 'pendiente', 'rechazo', 'total'])
    for (const event of Object.values(installed)) {expect(has(event.clip)).toBe(true)}
  })

  it('secuencias de Claude.md con datos reales', () => {
    expect(eventKeys('total', 25500, has, installed)).toEqual(['el-total-a-pagar-es-de', 'veinticinco', 'mil', 'quinientos', 'pesos'])
    expect(eventKeys('pago', 25500, has, installed)).toEqual(['pago-recibido-por', 'veinticinco', 'mil', 'quinientos', 'pesos'])
    expect(eventKeys('cambio', 4500, has, installed)).toEqual(['tu-cambio-es-de', 'cuatro', 'mil', 'quinientos', 'pesos'])
    expect(eventKeys('confirmado', undefined, has, installed)).toEqual(['pago-recibido'])
    expect(eventKeys('total', 0, has, installed)).toEqual(['el-total-a-pagar-es-de', 'cero', 'pesos'])
    expect(spoken(eventKeys('pendiente', undefined, has, installed))).toBe('El pago está pendiente de confirmación.')
  })

  it('todo importe de 0 a 999.999.999 se dice con clips del paquete', () => {
    for (let i = 0; i < 1000; i++) {
      for (const n of [i, i * 1000, i * 1_000_000, 999_999_999 - i, i * 1001, i * 1_001_001]) {
        if (n > 999_999_999) {continue}
        for (const key of amountKeys(n, has)) {expect(has(key)).toBe(true)}
      }
    }
  })
})

describe('amountKeys', () => {
  const none = () => false

  it.each([
    [0, 'cero pesos'], [1, 'un peso'], [21, 'veintiun pesos'], [31, 'treinta y un pesos'], [100, 'cien pesos'],
    [101, 'ciento un pesos'], [1000, 'mil pesos'], [1001, 'mil un pesos'], [2000, 'dos-mil pesos'],
    [25500, 'veinticinco mil quinientos pesos'], [101000, 'ciento un mil pesos'], [1000000, 'un millon de pesos'],
    [2000000, 'dos millones de pesos'], [1000001, 'un millon un pesos'], [101000000, 'ciento un millones de pesos'],
    [999999999, 'novecientos noventa y nueve millones novecientos noventa y nueve mil novecientos noventa y nueve pesos']
  ])('solo con palabras sueltas, %i → %s', (n, expected) => {
    expect(amountKeys(n, none).join(' ')).toBe(expected)
  })

  it('prefiere importe completo y luego bloques del paquete', () => {
    const has = (key: string) => ['importe-25500', 'mil-38', 'cop-41', 'de-pesos'].includes(key)
    expect(amountKeys(25500, has)).toEqual(['importe-25500'])
    expect(amountKeys(38641, has)).toEqual(['mil-38', 'seiscientos', 'cop-41'])
    expect(amountKeys(3000000, has)).toEqual(['tres', 'millones', 'de-pesos'])
  })

  it.each([-1, 0.4, Number.NaN, 1e9])('rechaza %p', (n) => {
    expect(() => amountKeys(n, none)).toThrow(RangeError)
  })
})

describe('eventKeys', () => {
  const events: VoiceEvents = {
    total: { clip: 'el-total-a-pagar-es-de', monto: true },
    cambio: { clip: 'tu-cambio-es-de', monto: true },
    'sin-cobro': { clip: 'aviso-sin-cobro', monto: false },
    confirmado: { clip: 'pago-recibido', monto: false }
  }

  it('usa la frase completa si existe, si no inicio + importe', () => {
    expect(eventKeys('total', 25500, key => key === 'total-25500', events)).toEqual(['total-25500'])
    expect(eventKeys('total', 21, () => false, events)).toEqual(['el-total-a-pagar-es-de', 'veintiun', 'pesos'])
  })

  it('cero: total sin saldo (si existe la locución); cambio de cero sin locución', () => {
    expect(eventKeys('total', 0, () => false, events)).toEqual(['aviso-sin-cobro'])
    expect(eventKeys('pago', 0, () => false, { pago: { clip: 'p', monto: true } })).toEqual(['p', 'cero', 'pesos'])
    expect(eventKeys('cambio', 0, () => false, events)).toEqual([])
  })

  it('eventos sin monto y desconocidos', () => {
    expect(eventKeys('confirmado', undefined, () => false, events)).toEqual(['pago-recibido'])
    expect(() => eventKeys('bienvenida', undefined, () => false, events)).toThrow()
  })
})

describe('toAnnounceableMoney', () => {
  it('acepta COP en rango con hasta dos decimales', () => {
    expect(toAnnounceableMoney(25500)).toEqual({ pesos: 25500, cents: 0 })
    expect(toAnnounceableMoney(100.5)).toEqual({ pesos: 100, cents: 50 })
    expect(toAnnounceableMoney(0.01)).toEqual({ pesos: 0, cents: 1 })
    expect(toAnnounceableMoney(0.07 + 0.1)).toEqual({ pesos: 0, cents: 17 })
    expect(toAnnounceableMoney(999_999_999.99)).toEqual({ pesos: 999_999_999, cents: 99 })
    expect(toAnnounceableCents(100.5)).toBe(10050)
  })

  it.each([0.001, 100.505, -1, 1_000_000_000, Number.NaN, Infinity, '25500', null, undefined])('omite %p', (value) => {
    expect(toAnnounceableMoney(value)).toBeNull()
    expect(toAnnounceableCents(value)).toBeNull()
  })
})

describe('centavos', () => {
  const words = (key: string) => !key.includes('-')
  it('concuerda peso/centavo y une con «con»', () => {
    expect(moneyKeys({ pesos: 100, cents: 50 }, words)).toEqual(['cien', 'pesos', 'con', 'cincuenta', 'centavos'])
    expect(moneyKeys({ pesos: 1, cents: 1 }, words)).toEqual(['un', 'peso', 'con', 'un', 'centavo'])
    expect(moneyKeys({ pesos: 0, cents: 25 }, words)).toEqual(['veinticinco', 'centavos'])
    expect(moneyKeys({ pesos: 1_000_000, cents: 5 }, words)).toEqual(['un', 'millon', 'de', 'pesos', 'con', 'cinco', 'centavos'])
    expect(moneyKeys({ pesos: 25500, cents: 0 }, words)).toEqual(amountKeys(25500, words))
  })

  it('con centavos no usa la locución completa del importe entero', () => {
    const events: VoiceEvents = { total: { clip: 'el-total', monto: true } }
    const hasPhrase = (key: string) => key === 'total-100' || words(key)
    expect(eventKeys('total', 100, hasPhrase, events)).toEqual(['total-100'])
    expect(eventKeys('total', 100.5, hasPhrase, events)).toEqual(['el-total', 'cien', 'pesos', 'con', 'cincuenta', 'centavos'])
  })

  // Fallo conocido: faltan los clips «con», «centavo» y «centavos» en public/voice/es-pos.
  // Al agregarlos, estas dos pruebas avisan y se vuelve a `it`.
  it.failing('el paquete instalado dice el total de 100,50', () => {
    expect(spoken(eventKeys('total', 100.5, has, installed))).toBe('El total a pagar es de cien pesos con cincuenta centavos.')
  })

  it.failing('el paquete instalado resuelve todos los centavos de 1 a 99', () => {
    for (let cents = 1; cents <= 99; cents++) {
      for (const key of eventKeys('total', 1 + cents / 100, has, installed)) {expect(has(key)).toBe(true)}
    }
  })
})
