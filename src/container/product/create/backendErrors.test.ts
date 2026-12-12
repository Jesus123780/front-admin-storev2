import {
 backendErrorFields, translateFieldError, translateProductResult 
} from './backendErrors'

describe('translateProductResult', () => {
  it('traduce los mensajes fijos del backend', () => {
    expect(translateProductResult({ success: true, message: 'product created successfully' })).toBe('Producto creado correctamente.')
    expect(translateProductResult({ success: false, message: 'Failed to create product status type' })).toMatch(/No fue posible crear/)
    expect(translateProductResult({ success: false, message: 'Session expired' })).toMatch(/sesión ha expirado/)
  })

  it('conserva los mensajes que ya vienen redactados para el usuario', () => {
    const duplicate = 'Ya existe un producto con este SKU en tu tienda. Usa otro SKU o déjalo vacío para generarlo automáticamente.'
    expect(translateProductResult({ success: false, message: duplicate })).toBe(duplicate)
  })

  it('explica los errores de validación por campo en lugar del texto de Joi', () => {
    const result = {
      success: false,
      message: 'Error de validación',
      errors: [
        { message: '"ProPrice" must be less than or equal to 999999999999.99', path: ['ProPrice'], type: 'number.max' },
        { message: '"ProBarCode" length must be less than or equal to 50 characters long', path: ['ProBarCode'], type: 'string.max' },
        { message: '"stock" must be an integer', path: ['stock'], type: 'number.integer' }
      ]
    }
    expect(translateProductResult(result)).toBe('El precio supera el máximo permitido. El código de barras supera el máximo permitido. El inventario debe ser un número entero.')
    expect(backendErrorFields(result)).toEqual(['ProPrice', 'ProBarCode', 'stock'])
  })

  it('cubre mínimo, opción inválida, obligatorio y campo desconocido', () => {
    expect(translateFieldError({ path: ['ValueDelivery'], type: 'number.min' })).toBe('El domicilio es menor al mínimo permitido.')
    expect(translateFieldError({ path: ['taxCode'], type: 'any.only' })).toBe('La categoría de impuesto no es una opción válida.')
    expect(translateFieldError({ path: ['pName'], type: 'string.empty' })).toBe('El nombre es obligatorio.')
    expect(translateFieldError({ path: ['otro'], type: 'x' })).toMatch(/servidor no aceptó/)
    expect(backendErrorFields({ errors: [{ path: ['pName'] }, { path: ['minStock'] }, { path: ['maxStock'] }] })).toEqual(['names', 'stock'])
  })

  it('usa el texto de respaldo sin respuesta ni mensaje', () => {
    expect(translateProductResult(null)).toBe('No fue posible guardar los datos del producto.')
    expect(translateProductResult({ success: false, message: '  ' }, 'Falló')).toBe('Falló')
    expect(backendErrorFields(undefined)).toEqual([])
  })
})
