/**
 * Traduce las respuestas del backend de productos a mensajes para el usuario.
 *
 * El backend sigue siendo la fuente de verdad: aquí solo se explica su
 * respuesta. Los mensajes que ya llegan en español (SKU o código de barras
 * duplicado, permisos de impuesto...) se muestran tal cual.
 */

export interface BackendFieldError {
    message?: string | null
    path?: Array<string | number> | null
    /** Tipo de Joi: `number.max`, `string.max`, `any.only`... */
    type?: string | null
}

export interface BackendProductResult {
    success?: boolean | null
    message?: string | null
    errors?: BackendFieldError[] | null
}

const FIELD_LABELS: Record<string, string> = {
    pName: 'El nombre',
    ProPrice: 'El precio',
    ProDescuento: 'El precio anterior',
    ValueDelivery: 'El domicilio',
    valueDelivery: 'El domicilio',
    ProDescription: 'La descripción',
    ProBarCode: 'El código de barras',
    pCode: 'El SKU',
    stock: 'El inventario',
    minStock: 'El stock mínimo',
    maxStock: 'El stock máximo',
    taxCode: 'La categoría de impuesto',
    priceIncludesTax: 'La opción «el precio incluye impuesto»',
    supplyType: 'El tipo de producto',
    measureUnit: 'La unidad de medida',
    itemType: 'El tipo de ítem',
    carProId: 'La categoría',
    vat: 'El impuesto'
}

/** Mensajes fijos del backend (inglés o técnicos) → texto para el usuario. */
const KNOWN_MESSAGES: Record<string, string> = {
    'product created successfully': 'Producto creado correctamente.',
    'Failed to create product status type': 'No fue posible crear el producto. Intenta nuevamente.',
    'Product with this ID already exists and has been updated': 'El producto ya existía y se actualizó su estado.',
    'Product with this ID already exists, updating data': 'El producto ya existe.',
    'Session expired': 'La sesión ha expirado. Vuelve a iniciar sesión.',
    'Error de validación': 'Hay datos que el servidor no aceptó. Revisa el formulario.'
}

const reasonFor = (type: string): string => {
    if (type.endsWith('.max')) { return 'supera el máximo permitido' }
    if (type.endsWith('.min')) { return 'es menor al mínimo permitido' }
    if (type.endsWith('.integer')) { return 'debe ser un número entero' }
    if (type.endsWith('.base')) { return 'tiene un formato no válido' }
    if (type.endsWith('.empty') || type === 'any.required') { return 'es obligatorio' }
    if (type === 'any.only') { return 'no es una opción válida' }
    return 'no es válido'
}

/** Explica un error de validación de campo devuelto por el backend. */
export const translateFieldError = (error: BackendFieldError): string => {
    const field = `${error?.path?.[0] ?? ''}`
    const label = FIELD_LABELS[field]
    if (!label) { return 'Hay un dato que el servidor no aceptó. Revisa el formulario.' }
    return `${label} ${reasonFor(`${error?.type ?? ''}`)}.`
}

/** Mensaje único para notificar el resultado de guardar un producto. */
export const translateProductResult = (
    result: BackendProductResult | null | undefined,
    fallback = 'No fue posible guardar los datos del producto.'
): string => {
    const fieldErrors = (result?.errors ?? []).filter(Boolean)
    if (fieldErrors.length > 0) {
        return [...new Set(fieldErrors.map(translateFieldError))].join(' ')
    }
    const message = `${result?.message ?? ''}`.trim()
    if (message === '') { return fallback }
    return KNOWN_MESSAGES[message] ?? message
}

/** Campos del formulario señalados por el backend (para marcarlos y enfocarlos). */
export const backendErrorFields = (result: BackendProductResult | null | undefined): string[] => {
    const aliases: Record<string, string> = { pName: 'names', valueDelivery: 'ValueDelivery', minStock: 'stock', maxStock: 'stock' }
    const fields = (result?.errors ?? []).map((error) => `${error?.path?.[0] ?? ''}`).filter(Boolean)
    return [...new Set(fields.map((field) => aliases[field] ?? field))]
}
