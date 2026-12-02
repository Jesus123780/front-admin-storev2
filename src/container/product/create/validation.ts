/**
 * Reglas de validación del flujo de creación de producto.
 *
 * Funciones puras (sin React) para que cada paso tenga una única fuente de
 * verdad: el botón principal, los mensajes inline y el resumen del footer
 * leen el mismo resultado. Solo el nombre es obligatorio; el resto se valida
 * únicamente cuando tiene valor (precio, categoría, imagen, códigos, tags...).
 */

export const NAME_MIN_LENGTH = 2
export const NAME_MAX_LENGTH = 180
export const DESCRIPTION_MAX_LENGTH = 180

export type DetailsField =
    | 'names'
    | 'ProPrice'
    | 'ProDescuento'
    | 'ValueDelivery'
    | 'ProDescription'
    | 'taxCode'
    | 'stock'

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
    }
    freeShipping?: boolean
    /** Códigos del catálogo fiscal (vacío = aún no cargó: no se valida). */
    taxCodes?: string[]
    /** Resultado de StockSettings (mín./máx. coherentes). */
    stockConfigValid?: boolean
}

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
    'stock'
]

/** Paso 1: datos del producto. */
export const validateDetails = ({
    names,
    values,
    freeShipping = false,
    stockConfigValid = true,
    taxCodes = []
}: DetailsInput): StepValidation<DetailsField> => {
    const errors: Partial<Record<DetailsField, string>> = {}

    const name = `${names ?? ''}`.trim()
    if (name.length === 0) {
        errors.names = 'Escribe el nombre del producto.'
    } else if (name.length < NAME_MIN_LENGTH) {
        errors.names = `El nombre debe tener al menos ${NAME_MIN_LENGTH} caracteres.`
    } else if (name.length > NAME_MAX_LENGTH) {
        errors.names = `El nombre admite máximo ${NAME_MAX_LENGTH} caracteres.`
    }

    // Precio: opcional (vacío = 0). Si se escribe, debe ser un valor válido.
    const price = toAmount(values.ProPrice)
    if (price !== null && (Number.isNaN(price) || price < 0)) {
        errors.ProPrice = 'El precio debe ser un valor positivo.'
    }

    // Precio anterior: opcional. Si se usa, debe ser mayor al precio actual
    // (de lo contrario el "descuento" sería negativo o del 0%).
    const previous = toAmount(values.ProDescuento)
    if (previous !== null && previous !== 0) {
        if (Number.isNaN(previous) || previous < 0) {
            errors.ProDescuento = 'El precio anterior debe ser un valor positivo.'
        } else if (price !== null && !Number.isNaN(price) && price > 0 && previous <= price) {
            errors.ProDescuento = 'Debe ser mayor que el precio actual o déjalo vacío.'
        }
    }

    // Domicilio: opcional (0 = sin costo). Ignorado con envío gratis.
    if (!freeShipping) {
        const delivery = toAmount(values.ValueDelivery)
        if (delivery !== null && (Number.isNaN(delivery) || delivery < 0)) {
            errors.ValueDelivery = 'El domicilio no puede ser negativo.'
        }
    }

    if (`${values.ProDescription ?? ''}`.length > DESCRIPTION_MAX_LENGTH) {
        errors.ProDescription = `La descripción admite máximo ${DESCRIPTION_MAX_LENGTH} caracteres.`
    }

    const taxCode = `${values.taxCode ?? ''}`.trim()
    if (taxCode !== '' && taxCodes.length > 0 && !taxCodes.includes(taxCode)) {
        errors.taxCode = 'Elige una categoría de impuesto válida.'
    }

    if (!stockConfigValid) {
        errors.stock = 'Revisa la configuración de inventario.'
    }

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
