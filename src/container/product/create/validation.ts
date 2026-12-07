/**
 * Reglas de validación del flujo de creación de producto.
 *
 * Funciones puras (sin React) para que cada paso tenga una única fuente de
 * verdad: el botón principal, los mensajes inline y el resumen del footer
 * leen el mismo resultado. Solo el nombre es obligatorio; el resto se valida
 * únicamente cuando tiene valor (precio, categoría, imagen, códigos, tags...).
 */

import { STOCK_MAX } from './StockSettings/stockMath'

export const NAME_MIN_LENGTH = 2
/** Límite del formulario; la columna `pName` admite 255 (STRING). */
export const NAME_MAX_LENGTH = 180
export const DESCRIPTION_MAX_LENGTH = 180
/** Tope del backend (Joi y modelo) para montos del producto. */
export const MONEY_MAX = 999_999_999_999.99
/** Tope de montos tal como se le muestra al usuario. */
export const MONEY_MAX_LABEL = '999.999.999.999,99'
/** Caracteres que admite un monto al escribirlo: 12 enteros + separador + 2 decimales. */
export const MONEY_MAX_LENGTH = 15
/** `ProBarCode` es STRING(50). */
export const BARCODE_MAX_LENGTH = 50
/** `pCode` (SKU) es STRING(100). */
export const SKU_MAX_LENGTH = 100
export { STOCK_MAX }

export type DetailsField =
    | 'names'
    | 'ProPrice'
    | 'ProDescuento'
    | 'ValueDelivery'
    | 'ProDescription'
    | 'taxCode'
    | 'stock'
    | 'ProBarCode'
    | 'pCode'

export interface StepValidation<F extends string = string> {
    isValid: boolean
    /** Mensaje por campo (solo campos con error). */
    errors: Partial<Record<F, string>>
    /** Primer problema, para el resumen junto al botón. */
    firstError: string | null
}

export interface DetailsInput {
    names?: string | null
    values: {
        ProPrice?: number | string | null
        ProDescuento?: number | string | null
        ValueDelivery?: number | string | null
        carProId?: string | null
        ProDescription?: string | null
        /** '' / null = hereda la categoría de la tienda. */
        taxCode?: string | null
        /** Vacío = el backend genera un EAN-13. */
        ProBarCode?: string | number | null
        /** Vacío = el backend genera el SKU ({CAT}-{NNNNNN}). */
        pCode?: string | null
    }
    /** Unidades en inventario (solo se valida con `manageStock`). */
    stock?: number | string | null
    manageStock?: boolean
    freeShipping?: boolean
    /** Códigos del catálogo fiscal (vacío = aún no cargó: no se valida). */
    taxCodes?: string[]
    /** Resultado de StockSettings (mín./máx. coherentes). */
    stockConfigValid?: boolean
    /**
     * Edición: montos que siguen como los entregó el backend. Sus reglas no
     * bloquean (un valor heredado no impide guardar otros campos).
     */
    unchanged?: readonly DetailsField[]
}

type MoneyField = 'ProPrice' | 'ProDescuento' | 'ValueDelivery'
const MONEY_FIELDS: MoneyField[] = ['ProPrice', 'ProDescuento', 'ValueDelivery']
type MoneyValues = Partial<Record<MoneyField, unknown>>

export interface DaySchedule {
    startTime?: string
    endTime?: string
}

export interface AvailabilityInput {
    alwaysAvailable: boolean
    specificSchedule: boolean
    selectedDays: Array<number | string>
    dayConfigs: Record<number | string, DaySchedule | undefined>
    dayNames?: Record<number | string, string>
}

/**
 * Convierte montos de AmountInput ("1000", "1000.5", 1000, "") a número.
 * Vacío => null. Texto no numérico => NaN (se reporta como inválido).
 */
export const toAmount = (value: unknown): number | null => {
    if (value === null || value === undefined) { return null }
    if (typeof value === 'number') { return Number.isFinite(value) ? value : Number.NaN }
    const text = `${value}`.trim()
    if (text === '') { return null }
    const parsed = Number(text)
    return Number.isFinite(parsed) ? parsed : Number.NaN
}

const build = <F extends string>(
    errors: Partial<Record<F, string>>,
    order: F[]
): StepValidation<F> => {
    const first = order.find((field) => Boolean(errors[field]))
    return {
        isValid: first === undefined,
        errors,
        firstError: first ? errors[first] ?? null : null
    }
}

const DETAILS_ORDER: DetailsField[] = [
    'names',
    'ProPrice',
    'ProDescuento',
    'ValueDelivery',
    'ProDescription',
    'taxCode',
    'stock',
    'ProBarCode',
    'pCode'
]

/** Nombre tal como se guarda: sin espacios en los extremos ni repetidos. */
export const normalizeName = (value: unknown): string =>
    `${value ?? ''}`.replace(/\s+/g, ' ').trim()

/** Código tal como lo compara el backend (sin espacios en los extremos). */
export const normalizeCode = (value: unknown): string => `${value ?? ''}`.trim()

/** Monto válido para el backend: finito, no negativo, dentro del tope y con 2 decimales como máximo. */
const moneyError = (amount: number, label: string): string | null => {
    if (Number.isNaN(amount) || amount < 0) { return `${label} debe ser un valor positivo.` }
    if (amount > MONEY_MAX) { return `${label} supera el máximo permitido (${MONEY_MAX_LABEL}).` }
    // Sobre el texto: multiplicar por 100 pierde precisión cerca del tope.
    if (/\.\d{3,}$/.test(String(amount))) { return `${label} admite máximo 2 decimales.` }
    return null
}

/**
 * Código de barras: el backend acepta EAN-13, EAN-8, UPC, CODE39 y CODE128;
 * este último cubre cualquier texto ASCII imprimible, así que esa es la regla efectiva.
 */
export const barcodeError = (value: unknown): string | null => {
    const code = normalizeCode(value)
    if (code === '') { return null }
    if (code.length > BARCODE_MAX_LENGTH) { return `El código de barras admite máximo ${BARCODE_MAX_LENGTH} caracteres.` }
    if (!/^[\x20-\x7E]+$/.test(code)) { return 'El código de barras solo admite letras sin tilde, números y símbolos básicos.' }
    return null
}

/** SKU manual: opcional; el backend lo guarda en mayúsculas. */
export const skuError = (value: unknown): string | null => {
    const sku = normalizeCode(value)
    if (sku === '') { return null }
    if (sku.length > SKU_MAX_LENGTH) { return `El SKU admite máximo ${SKU_MAX_LENGTH} caracteres.` }
    if (/\s/.test(sku)) { return 'El SKU no puede contener espacios.' }
    return null
}

/** Cantidad de inventario: entero entre 0 y el máximo de GraphQL Int. */
export const stockError = (value: unknown): string | null => {
    if (value === null || value === undefined || `${value}`.trim() === '') { return null }
    const quantity = Number(value)
    if (!Number.isInteger(quantity) || quantity < 0) { return 'El inventario debe ser un número entero igual o mayor a 0.' }
    if (quantity > STOCK_MAX) { return `El inventario admite máximo ${STOCK_MAX.toLocaleString('es-CO')} unidades.` }
    return null
}

/**
 * Montos del formulario que no cambiaron respecto al producto cargado
 * (vacío y 0 son el mismo valor). Sin producto cargado, ninguno.
 */
export const unchangedAmounts = (values: MoneyValues, loaded: MoneyValues | null | undefined): MoneyField[] => {
    if (!loaded) { return [] }
    return MONEY_FIELDS.filter((field) => (toAmount(values[field]) ?? 0) === (toAmount(loaded[field]) ?? 0))
}

/** Paso 1: datos del producto. */
export const validateDetails = ({
    names,
    values,
    freeShipping = false,
    stockConfigValid = true,
    taxCodes = [],
    stock = null,
    manageStock = false,
    unchanged = []
}: DetailsInput): StepValidation<DetailsField> => {
    const errors: Partial<Record<DetailsField, string>> = {}
    const inherited = new Set<DetailsField>(unchanged)

    const name = normalizeName(names)
    if (name.length === 0) {
        errors.names = 'Escribe el nombre del producto.'
    } else if (name.length < NAME_MIN_LENGTH) {
        errors.names = `El nombre debe tener al menos ${NAME_MIN_LENGTH} caracteres.`
    } else if (name.length > NAME_MAX_LENGTH) {
        errors.names = `El nombre admite máximo ${NAME_MAX_LENGTH} caracteres.`
    }

    // Precio: opcional (vacío = 0). Si se escribe, debe ser un valor válido.
    // Precio 0 es válido (producto gratis o de precio abierto).
    const price = toAmount(values.ProPrice)
    const priceIssue = price === null ? null : moneyError(price, 'El precio')
    if (priceIssue && !inherited.has('ProPrice')) { errors.ProPrice = priceIssue }

    // Precio anterior: opcional. Si se usa, debe ser mayor al precio actual
    // (de lo contrario el "descuento" sería negativo o del 0%).
    const previous = toAmount(values.ProDescuento)
    if (previous !== null && previous !== 0 && !inherited.has('ProDescuento')) {
        const previousIssue = moneyError(previous, 'El precio anterior')
        if (previousIssue) {
            errors.ProDescuento = previousIssue
        } else if (price !== null && !Number.isNaN(price) && price > 0 && previous <= price) {
            errors.ProDescuento = 'Debe ser mayor que el precio actual o déjalo vacío.'
        }
    }

    // Domicilio: opcional (0 = sin costo). Ignorado con envío gratis.
    if (!freeShipping && !inherited.has('ValueDelivery')) {
        const delivery = toAmount(values.ValueDelivery)
        if (delivery !== null) {
            const deliveryIssue = Number.isNaN(delivery) || delivery < 0
                ? 'El domicilio no puede ser negativo.'
                : moneyError(delivery, 'El domicilio')
            if (deliveryIssue) { errors.ValueDelivery = deliveryIssue }
        }
    }

    if (`${values.ProDescription ?? ''}`.length > DESCRIPTION_MAX_LENGTH) {
        errors.ProDescription = `La descripción admite máximo ${DESCRIPTION_MAX_LENGTH} caracteres.`
    }

    const taxCode = `${values.taxCode ?? ''}`.trim()
    if (taxCode !== '' && taxCodes.length > 0 && !taxCodes.includes(taxCode)) {
        errors.taxCode = 'Elige una categoría de impuesto válida.'
    }

    const stockIssue = manageStock ? stockError(stock) : null
    if (stockIssue) {
        errors.stock = stockIssue
    } else if (!stockConfigValid) {
        errors.stock = 'Revisa la configuración de inventario.'
    }

    const barcodeIssue = barcodeError(values.ProBarCode)
    if (barcodeIssue) { errors.ProBarCode = barcodeIssue }

    const skuIssue = skuError(values.pCode)
    if (skuIssue) { errors.pCode = skuIssue }

    return build(errors, DETAILS_ORDER)
}

/**
 * Paso 2: listas de adicionales. Cada lista necesita opciones suficientes para
 * cumplir su mínimo; el mensaje concreto viene de `useDessert`.
 */
export const validateExtras = (setupError: string | null | undefined): StepValidation<'extras'> =>
    build(setupError ? { extras: setupError } : {}, ['extras'])

const toMinutes = (time?: string): number | null => {
    const match = /^(\d{1,2}):(\d{2})/.exec(`${time ?? ''}`.trim())
    if (!match) { return null }
    const hours = Number(match[1])
    const minutes = Number(match[2])
    if (hours > 23 || minutes > 59) { return null }
    return hours * 60 + minutes
}

/** Paso 4: disponibilidad. */
export const validateAvailability = ({
    alwaysAvailable,
    specificSchedule,
    selectedDays,
    dayConfigs,
    dayNames = {}
}: AvailabilityInput): StepValidation<'mode' | 'days' | 'hours'> => {
    if (alwaysAvailable) { return build({}, []) }

    if (!specificSchedule) {
        return build({ mode: 'Elige cómo estará disponible el producto.' }, ['mode'])
    }

    if (selectedDays.length === 0) {
        return build({ days: 'Selecciona al menos un día.' }, ['days'])
    }

    for (const day of selectedDays) {
        const label = dayNames[day] ?? 'el día seleccionado'
        const start = toMinutes(dayConfigs[day]?.startTime)
        const end = toMinutes(dayConfigs[day]?.endTime)

        if (start === null || end === null) {
            return build({ hours: `Define hora de inicio y fin para ${label}.` }, ['hours'])
        }
        if (end <= start) {
            return build({ hours: `En ${label} la hora de fin debe ser posterior a la de inicio.` }, ['hours'])
        }
    }

    return build({}, [])
}
