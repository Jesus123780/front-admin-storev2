import {
  toAmount, validateAvailability, validateDetails, validateExtras
} from './validation'

const validDetails = {
  names: 'Combo Hamburguesa',
  values: {
    ProPrice: '1000',
    ProDescuento: '10000',
    ValueDelivery: '1000',
    carProId: 'cat-1',
    ProDescription: '',
    // Campos extra que antes rompían el esquema Joi
    pCode: '',
    maxStock: null,
    ProBarCode: ''
  } as Record<string, unknown>
}

describe('toAmount', () => {
  it('convierte montos y trata vacío como null', () => {
    expect(toAmount('1000.5')).toBe(1000.5)
    expect(toAmount(0)).toBe(0)
    expect(toAmount('')).toBeNull()
    expect(toAmount(undefined)).toBeNull()
    expect(toAmount('abc')).toBeNaN()
  })
})

describe('validateDetails', () => {
  it('acepta un producto completo aunque tenga campos opcionales vacíos', () => {
    expect(validateDetails(validDetails).isValid).toBe(true)
  })

  it('solo exige el nombre: precio y categoría pueden quedar vacíos', () => {
    const empty = validateDetails({ names: ' ', values: { ProPrice: '', carProId: '' } })
    expect(empty.isValid).toBe(false)
    expect(empty.firstError).toBe('Escribe el nombre del producto.')
    expect(validateDetails({ names: 'Combo', values: { ProPrice: '', carProId: '' } }).isValid).toBe(true)
    expect(validateDetails({ names: 'Combo', values: { ProPrice: '-1' } }).errors.ProPrice).toBeDefined()
  })

  it('el precio anterior es opcional pero debe superar al precio actual', () => {
    expect(validateDetails({ ...validDetails, values: { ...validDetails.values, ProDescuento: '' } }).isValid).toBe(true)
    expect(validateDetails({ ...validDetails, values: { ...validDetails.values, ProDescuento: '900' } }).errors.ProDescuento).toBeDefined()
  })

  it('ignora el domicilio con envío gratis', () => {
    const values = { ...validDetails.values, ValueDelivery: '-5' }
    expect(validateDetails({ ...validDetails, values }).isValid).toBe(false)
    expect(validateDetails({ ...validDetails, values, freeShipping: true }).isValid).toBe(true)
  })

  it('bloquea con inventario inválido o descripción larga', () => {
    expect(validateDetails({ ...validDetails, stockConfigValid: false }).errors.stock).toBeDefined()
    const values = { ...validDetails.values, ProDescription: 'x'.repeat(181) }
    expect(validateDetails({ ...validDetails, values }).errors.ProDescription).toBeDefined()
  })
})

describe('validateExtras', () => {
  it('bloquea solo si una lista no puede cumplir su regla', () => {
    expect(validateExtras(null).isValid).toBe(true)
    expect(validateExtras('Agrega opciones a «Salsas».').firstError).toBe('Agrega opciones a «Salsas».')
  })
})

describe('validateAvailability', () => {
  const base = { alwaysAvailable: false, specificSchedule: true, selectedDays: [1], dayConfigs: {} }

  it('siempre disponible es válido sin días', () => {
    expect(validateAvailability({ ...base, alwaysAvailable: true, specificSchedule: false, selectedDays: [] }).isValid).toBe(true)
  })

  it('requiere modo, días y horas coherentes', () => {
    expect(validateAvailability({ ...base, specificSchedule: false }).isValid).toBe(false)
    expect(validateAvailability({ ...base, selectedDays: [] }).errors.days).toBeDefined()
    expect(validateAvailability(base).errors.hours).toBeDefined()
    expect(validateAvailability({ ...base, dayConfigs: { 1: { startTime: '18:00', endTime: '09:00' } } }).isValid).toBe(false)
    expect(validateAvailability({ ...base, dayConfigs: { 1: { startTime: '09:00', endTime: '18:00' } } }).isValid).toBe(true)
  })
})
