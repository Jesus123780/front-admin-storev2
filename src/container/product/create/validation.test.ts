import {
BARCODE_MAX_LENGTH,   barcodeError, MONEY_MAX, NAME_MAX_LENGTH, normalizeName, SKU_MAX_LENGTH, skuError, STOCK_MAX, stockError,
  toAmount, unchangedAmounts, validateAvailability, validateDetails, validateExtras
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

describe('validateDetails: impuesto', () => {
    const base = { names: 'Hamburguesa', values: { ProPrice: 10000 } }
    const taxCodes = ['IVA_19', 'INC_8']

    it('acepta heredar (vacío) y códigos del catálogo', () => {
        expect(validateDetails({ ...base, taxCodes }).errors.taxCode).toBeUndefined()
        expect(validateDetails({ ...base, values: { ...base.values, taxCode: 'INC_8' }, taxCodes }).errors.taxCode).toBeUndefined()
    })

    it('rechaza códigos fuera del catálogo', () => {
        const result = validateDetails({ ...base, values: { ...base.values, taxCode: 'IVA_21' }, taxCodes })
        expect(result.isValid).toBe(false)
        expect(result.errors.taxCode).toBe('Elige una categoría de impuesto válida.')
    })

    it('no bloquea si el catálogo aún no cargó', () => {
        expect(validateDetails({ ...base, values: { ...base.values, taxCode: 'IVA_21' } }).errors.taxCode).toBeUndefined()
    })
})

describe('validateDetails: límites del backend', () => {
  const withValues = (values: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    validateDetails({ ...validDetails, values: { ...validDetails.values, ...values }, ...extra })

  it('nombre: obligatorio, mínimo 2, máximo 180, espacios no cuentan', () => {
    expect(validateDetails({ names: '   ', values: {} }).errors.names).toBe('Escribe el nombre del producto.')
    expect(validateDetails({ names: 'A', values: {} }).errors.names).toMatch(/al menos 2/)
    expect(validateDetails({ names: 'x'.repeat(NAME_MAX_LENGTH), values: {} }).isValid).toBe(true)
    expect(validateDetails({ names: 'x'.repeat(NAME_MAX_LENGTH + 1), values: {} }).errors.names).toMatch(/máximo 180/)
    expect(normalizeName('  Combo   doble \n')).toBe('Combo doble')
  })

  it('precio: 0 es válido; rechaza negativo, no numérico, más de 2 decimales y por encima del tope', () => {
    expect(withValues({ ProPrice: 0, ProDescuento: '' }).isValid).toBe(true)
    expect(withValues({ ProPrice: '0', ProDescuento: '' }).isValid).toBe(true)
    expect(withValues({ ProPrice: MONEY_MAX, ProDescuento: '' }).isValid).toBe(true)
    expect(withValues({ ProPrice: '999999999999.99', ProDescuento: '' }).isValid).toBe(true)
    expect(withValues({ ProPrice: '1000000000000', ProDescuento: '' }).errors.ProPrice).toMatch(/máximo permitido/)
    expect(withValues({ ProPrice: '1e30', ProDescuento: '' }).errors.ProPrice).toMatch(/máximo permitido/)
    expect(withValues({ ProPrice: '10.999', ProDescuento: '' }).errors.ProPrice).toMatch(/2 decimales/)
    expect(withValues({ ProPrice: 'abc' }).errors.ProPrice).toBeDefined()
    expect(withValues({ ProPrice: '-0.01' }).errors.ProPrice).toBeDefined()
    expect(withValues({ ProPrice: Number.POSITIVE_INFINITY }).errors.ProPrice).toBeDefined()
  })

  it('precio anterior: vacío o 0 se ignoran; respeta tope y debe superar al precio', () => {
    expect(withValues({ ProDescuento: 0 }).isValid).toBe(true)
    expect(withValues({ ProDescuento: null }).isValid).toBe(true)
    expect(withValues({ ProDescuento: '1000' }).errors.ProDescuento).toMatch(/mayor que el precio/)
    expect(withValues({ ProDescuento: '1000000000000' }).errors.ProDescuento).toMatch(/máximo permitido/)
    expect(withValues({ ProDescuento: '-1' }).errors.ProDescuento).toBeDefined()
    // Con precio 0 (gratis) cualquier precio anterior positivo es coherente.
    expect(withValues({ ProPrice: 0, ProDescuento: '500' }).isValid).toBe(true)
  })

  it('domicilio: 0 válido, tope y negativo; con envío gratis no se valida', () => {
    expect(withValues({ ValueDelivery: 0 }).isValid).toBe(true)
    expect(withValues({ ValueDelivery: '1000000000000' }).errors.ValueDelivery).toMatch(/máximo permitido/)
    expect(withValues({ ValueDelivery: '1000000000000' }, { freeShipping: true }).isValid).toBe(true)
  })

  it('código de barras: opcional, máximo 50 y solo ASCII imprimible', () => {
    expect(barcodeError('')).toBeNull()
    expect(barcodeError('   ')).toBeNull()
    expect(barcodeError(7701234567897)).toBeNull()
    expect(barcodeError('ABC-123 $/+%')).toBeNull()
    expect(barcodeError('x'.repeat(BARCODE_MAX_LENGTH))).toBeNull()
    expect(barcodeError('x'.repeat(BARCODE_MAX_LENGTH + 1))).toMatch(/máximo 50/)
    expect(barcodeError('CÓDIGO-ñ')).toMatch(/sin tilde/)
    expect(barcodeError('123\t456')).toBeDefined()
    expect(withValues({ ProBarCode: '😀' }).errors.ProBarCode).toBeDefined()
  })

  it('SKU: opcional, máximo 100 y sin espacios internos', () => {
    expect(skuError('')).toBeNull()
    expect(skuError('  ham-000123  ')).toBeNull()
    expect(skuError('x'.repeat(SKU_MAX_LENGTH))).toBeNull()
    expect(skuError('x'.repeat(SKU_MAX_LENGTH + 1))).toMatch(/máximo 100/)
    expect(skuError('HAM 000123')).toMatch(/espacios/)
    expect(withValues({ pCode: 'A B' }).errors.pCode).toBeDefined()
  })

  it('inventario: entero entre 0 y el máximo de GraphQL Int, solo si se controla', () => {
    expect(stockError(0)).toBeNull()
    expect(stockError(STOCK_MAX)).toBeNull()
    expect(stockError(STOCK_MAX + 1)).toMatch(/máximo/)
    expect(stockError(-1)).toBeDefined()
    expect(stockError(1.5)).toBeDefined()
    expect(stockError('abc')).toBeDefined()
    expect(stockError('')).toBeNull()
    expect(withValues({}, { stock: STOCK_MAX + 1, manageStock: true }).errors.stock).toMatch(/máximo/)
    expect(withValues({}, { stock: STOCK_MAX + 1, manageStock: false }).isValid).toBe(true)
  })

  it('el primer error sigue el orden visual del formulario', () => {
    const result = validateDetails({ names: '', values: { ProPrice: '-1', ProBarCode: 'ñ', pCode: 'a b' } })
    expect(result.firstError).toBe('Escribe el nombre del producto.')
    expect(Object.keys(result.errors)).toEqual(expect.arrayContaining(['names', 'ProPrice', 'ProBarCode', 'pCode']))
  })
})

describe('validateDetails: edición con valores heredados', () => {
  // Producto antiguo: «precio anterior» menor al precio y precio con 3 decimales.
  const loaded = { ProPrice: 1500.125, ProDescuento: 10, ValueDelivery: 2.999 }
  const legacy = { names: 'Combo', values: { ProPrice: '1500.125', ProDescuento: '10', ValueDelivery: '2.999' } }

  it('la creación sigue bloqueando esos valores', () => {
    const result = validateDetails(legacy)
    expect(Object.keys(result.errors).sort()).toEqual(['ProDescuento', 'ProPrice', 'ValueDelivery'])
  })

  it('los montos sin cambios no bloquean guardar otros campos', () => {
    const unchanged = unchangedAmounts(legacy.values, loaded)
    expect(unchanged).toEqual(['ProPrice', 'ProDescuento', 'ValueDelivery'])
    expect(validateDetails({ ...legacy, names: 'Combo renombrado', unchanged })).toMatchObject({ isValid: true, errors: {} })
  })

  it('solo bloquea el monto que el usuario cambió', () => {
    const values = { ...legacy.values, ProDescuento: '20' }
    const unchanged = unchangedAmounts(values, loaded)
    expect(unchanged).toEqual(['ProPrice', 'ValueDelivery'])
    const result = validateDetails({ ...legacy, values, unchanged })
    expect(Object.keys(result.errors)).toEqual(['ProDescuento'])

    const price = { ...legacy.values, ProPrice: '1500.1255' }
    expect(Object.keys(validateDetails({ ...legacy, values: price, unchanged: unchangedAmounts(price, loaded) }).errors)).toEqual(['ProPrice'])

    const delivery = { ...legacy.values, ValueDelivery: '-1' }
    expect(Object.keys(validateDetails({ ...legacy, values: delivery, unchanged: unchangedAmounts(delivery, loaded) }).errors)).toEqual(['ValueDelivery'])
  })

  it('el resto de reglas no se relaja', () => {
    const unchanged = unchangedAmounts(legacy.values, loaded)
    expect(validateDetails({ ...legacy, names: ' ', unchanged }).errors.names).toBeDefined()
  })

  it('vacío y 0 son el mismo monto; sin producto cargado nada se da por heredado', () => {
    expect(unchangedAmounts({ ProPrice: '', ProDescuento: '', ValueDelivery: null }, { ProPrice: 0, ProDescuento: null })).toEqual(['ProPrice', 'ProDescuento', 'ValueDelivery'])
    expect(unchangedAmounts({ ProPrice: '10' }, { ProPrice: 10.5 })).toEqual(['ProDescuento', 'ValueDelivery'])
    expect(unchangedAmounts(legacy.values, null)).toEqual([])
    expect(unchangedAmounts({ ProPrice: '', ProDescuento: 0 }, undefined)).toEqual([])
    expect(unchangedAmounts({ ProPrice: 'abc' }, { ProPrice: 'abc' })).not.toContain('ProPrice')
  })
})
