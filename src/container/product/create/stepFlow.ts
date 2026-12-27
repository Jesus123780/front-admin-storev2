/**
 * Reglas del flujo por pasos de creación/edición de producto.
 *
 * Funciones puras: el encabezado de pasos y el botón principal consultan lo
 * mismo, así que hacer clic en un paso nunca se salta lo que valida «Continuar».
 */

import { toMeasureUnit } from '../measure-unit/measureUnit'
import {
 normalizeCode, normalizeName, toAmount 
} from './validation'

export type StepStatus = 'current' | 'completed' | 'pending' | 'blocked' | 'error'

export interface StepFlowState {
    /** Paso en pantalla. */
    active: number
    /** Paso más avanzado que el usuario ya visitó. */
    furthest: number
    /** Validez de cada paso (por índice). */
    valid: readonly boolean[]
    /** Pasos cuyos errores ya se mostraron al usuario. */
    revealed?: readonly boolean[]
    /** Identificador devuelto por el backend; null = el producto aún no existe. */
    productId: string | null
    /** Hay cambios en Detalles que el backend todavía no tiene. */
    detailsDirty: boolean
    /** Hay una petición de guardado en curso. */
    busy: boolean
}

export interface StepMove {
    allowed: boolean
    /** Motivo cuando no se permite (para el usuario). */
    reason: string | null
    /** Primer paso que impide avanzar. */
    blockedBy: number | null
    /** Antes de moverse hay que crear o actualizar el producto. */
    requiresSave: boolean
}

const move = (allowed: boolean, extra: Partial<StepMove> = {}): StepMove => ({
    allowed,
    reason: null,
    blockedBy: null,
    requiresSave: false,
    ...extra
})

/** Qué debe pasar con el producto al salir de Detalles hacia adelante. */
export const detailsAction = (productId: string | null, dirty: boolean): 'create' | 'update' | 'none' => {
    if (!productId) { return 'create' }
    return dirty ? 'update' : 'none'
}

/**
 * ¿Se puede ir del paso actual a `target`?
 * - Retroceder siempre se permite (salvo con un guardado en curso).
 * - Avanzar exige que cada paso intermedio sea válido y, si el producto no
 *   existe o Detalles cambió, guardar primero.
 */
export const resolveStepMove = (state: StepFlowState, target: number): StepMove => {
    const count = state.valid.length
    if (!Number.isInteger(target) || target < 0 || target >= count) {
        return move(false, { reason: 'Ese paso no existe.' })
    }
    if (state.busy) {
        return move(false, { reason: 'Espera a que termine el guardado.' })
    }
    if (target <= state.active) { return move(true) }

    for (let step = state.active; step < target; step += 1) {
        if (!state.valid[step]) {
            return move(false, { reason: 'Corrige los errores de este paso antes de avanzar.', blockedBy: step })
        }
    }
    // Un producto sin crear solo puede nacer desde Detalles.
    if (!state.productId && state.active !== 0) {
        return move(false, { reason: 'Primero crea el producto en Detalles.', blockedBy: 0 })
    }
    const action = state.active === 0 ? detailsAction(state.productId, state.detailsDirty) : 'none'
    return move(true, { requiresSave: action !== 'none' })
}

/** Estado visual de cada paso. */
export const resolveStepStatuses = (state: StepFlowState): StepStatus[] =>
    state.valid.map((isValid, step) => {
        if (state.revealed?.[step] && !isValid) { return 'error' }
        if (step === state.active) { return 'current' }
        if (step < state.active || step <= state.furthest) {
            return isValid ? 'completed' : 'error'
        }
        return resolveStepMove({ ...state, busy: false }, step).allowed ? 'pending' : 'blocked'
    })

export interface PrimaryAction {
    label: string
    busyLabel: string
}

/** Texto del botón principal según el paso y el estado del producto. */
export const resolvePrimaryAction = (
    state: Pick<StepFlowState, 'active' | 'productId' | 'detailsDirty'> & { stepCount: number }
): PrimaryAction => {
    if (state.active === 0) {
        const action = detailsAction(state.productId, state.detailsDirty)
        if (action === 'create') { return { label: 'Crear y continuar', busyLabel: 'Creando producto…' } }
        if (action === 'update') { return { label: 'Guardar y continuar', busyLabel: 'Guardando cambios…' } }
        return { label: 'Continuar', busyLabel: 'Cargando…' }
    }
    if (state.active === state.stepCount - 1) { return { label: 'Finalizar', busyLabel: 'Guardando…' } }
    return { label: 'Continuar', busyLabel: 'Cargando…' }
}

/* -------------------------------------------------------------------------
 * Producto en curso
 * ----------------------------------------------------------------------- */

export interface ProductIdSource {
    /** Identificador que el formulario ya tiene (producto creado o hidratado). */
    pId?: string | null
    /** Parámetro `food` de la URL. */
    food?: string | null
    /** `food` de un flujo ya terminado o cancelado. */
    dismissedFood?: string | null
    /** Formulario embebido en otra pantalla (p. ej. la venta): la URL no es suya. */
    embedded?: boolean
}

/**
 * Producto en curso. Embebido nunca se toma de la URL: `food` pertenece a la
 * pantalla anfitriona y apuntaría a un producto de otro flujo.
 */
export const resolveProductId = ({
 pId, food, dismissedFood = null, embedded = false 
}: ProductIdSource): string => {
    if (pId) { return String(pId) }
    if (embedded) { return '' }
    return food && food !== dismissedFood ? String(food) : ''
}

/**
 * Se está retomando un producto existente (p. ej. recarga con `?food=`) y el
 * backend aún no entrega sus datos: no hay contra qué comparar ni qué guardar.
 */
export const isResumingProduct = (state: {
    productId: string | null
    savedDetails: unknown
    /** Hay un guardado propio en curso (crear deja el producto sin snapshot un instante). */
    saving?: boolean
}): boolean => Boolean(state.productId) && state.savedDetails === null && !state.saving

export type ResumeOutcome = 'loaded' | 'missing' | 'failed'

/**
 * Resultado de consultar el producto que se retoma:
 * - `failed`: sin respuesta o con error (red): se puede reintentar.
 * - `missing`: el backend respondió sin ese producto (eliminado o deshabilitado).
 */
export const resolveResumeOutcome = (
    response: { data?: { productFoodsOne?: Record<string, unknown> | null } | null, error?: unknown } | null | undefined,
    productId: string | null
): ResumeOutcome => {
    if (!response || response.error || !response.data) { return 'failed' }
    const product = response.data.productFoodsOne
    if (!product?.pId || String(product.pId) !== productId) { return 'missing' }
    return 'loaded'
}

/* -------------------------------------------------------------------------
 * Cambios pendientes de Detalles
 * ----------------------------------------------------------------------- */

export interface DetailsFormState {
    names?: string | null
    values?: Record<string, unknown> | null
    freeShipping?: boolean
}

/** Campos de Detalles que el backend permite cambiar al editar un producto. */
export interface DetailsSnapshot {
    pName: string
    ProPrice: number
    ProDescuento: number
    ValueDelivery: number
    freeShipping: boolean
    ProDescription: string
    carProId: string
    ProBarCode: string
    taxCode: string
    priceIncludesTax: string
    /** PREPARED | PURCHASED; '' = sin indicar. */
    supplyType: string
    /** Opcional; '' = sin indicar. */
    measureUnit: string
}

const amount = (value: unknown): number => {
    const parsed = toAmount(value)
    return parsed === null || Number.isNaN(parsed) ? 0 : parsed
}

/** Forma normalizada del formulario, comparable con lo último guardado. */
export const snapshotDetails = ({ names, values, freeShipping = false }: DetailsFormState): DetailsSnapshot => ({
    pName: normalizeName(names),
    ProPrice: amount(values?.ProPrice),
    ProDescuento: amount(values?.ProDescuento),
    ValueDelivery: freeShipping ? 0 : amount(values?.ValueDelivery),
    freeShipping: Boolean(freeShipping),
    ProDescription: `${values?.ProDescription ?? ''}`,
    carProId: `${values?.carProId ?? ''}`,
    ProBarCode: normalizeCode(values?.ProBarCode),
    taxCode: `${values?.taxCode ?? ''}`.trim(),
    priceIncludesTax: values?.priceIncludesTax === null || values?.priceIncludesTax === undefined ? '' : `${values.priceIncludesTax}`,
    supplyType: `${values?.supplyType ?? ''}`,
    measureUnit: toMeasureUnit(values?.measureUnit) ?? ''
})

/** Estado guardado de un producto tal como lo devuelve el servidor. */
export const snapshotProduct = (product: Record<string, unknown>): DetailsSnapshot => snapshotDetails({
    names: `${product.pName ?? ''}`,
    values: product,
    freeShipping: Number(product.ProDelivery ?? 0) === 1
})

/**
 * Lo guardado por un alta que ya se había hecho, para guardar como edición solo lo corregido después.
 * El domicilio que el servidor no informa se da por igual: no se pide una edición por un dato que no se conoce.
 */
export const snapshotReplay = (product: Record<string, unknown>, current: DetailsSnapshot): DetailsSnapshot => {
    const stored = snapshotProduct(product)
    return product.ValueDelivery === null || product.ValueDelivery === undefined
        ? { ...stored, ValueDelivery: current.ValueDelivery }
        : stored
}

/** Campos que cambiaron respecto a lo guardado. */
export const changedDetails = (saved: DetailsSnapshot | null, current: DetailsSnapshot): Array<keyof DetailsSnapshot> => {
    if (!saved) { return Object.keys(current) as Array<keyof DetailsSnapshot> }
    return (Object.keys(current) as Array<keyof DetailsSnapshot>).filter((key) => saved[key] !== current[key])
}

export const isDetailsDirty = (saved: DetailsSnapshot | null, current: DetailsSnapshot): boolean =>
    changedDetails(saved, current).length > 0

/**
 * Entrada de `editProductFoods` con solo lo que cambió.
 * No incluye inventario ni SKU: el backend no los modifica desde la edición.
 * @param pId - Producto existente.
 * @param saved - Último estado guardado.
 * @param current - Estado actual del formulario.
 * @param taxInput - Impuesto ya armado (`buildProductTaxInput`), solo se envía si cambió.
 * @returns Entrada de la mutación o null si no hay nada que guardar.
 */
export const buildDetailsUpdate = (
    pId: string,
    saved: DetailsSnapshot | null,
    current: DetailsSnapshot,
    taxInput: Record<string, unknown> = {}
): Record<string, unknown> | null => {
    const changed = new Set(changedDetails(saved, current))
    if (changed.size === 0) { return null }
    const input: Record<string, unknown> = { pId }
    if (changed.has('pName')) { input.pName = current.pName }
    if (changed.has('ProPrice')) { input.ProPrice = current.ProPrice }
    if (changed.has('ProDescuento')) { input.ProDescuento = current.ProDescuento }
    if (changed.has('ProDescription')) { input.ProDescription = current.ProDescription }
    if (changed.has('ValueDelivery') || changed.has('freeShipping')) {
        input.ValueDelivery = current.ValueDelivery
        input.ProDelivery = current.freeShipping ? 1 : 0
        input.ProOutstanding = current.freeShipping ? 1 : 0
    }
    // Vacío no borra la categoría ni el código de barras ya guardados.
    if (changed.has('carProId') && current.carProId !== '') { input.carProId = current.carProId }
    if (changed.has('ProBarCode') && current.ProBarCode !== '') { input.ProBarCode = current.ProBarCode }
    if (changed.has('supplyType') && current.supplyType !== '') { input.supplyType = current.supplyType }
    if (changed.has('measureUnit')) { input.measureUnit = current.measureUnit || null }
    if (changed.has('taxCode') || changed.has('priceIncludesTax')) { Object.assign(input, taxInput) }
    return Object.keys(input).length > 1 ? input : null
}

/* -------------------------------------------------------------------------
 * Concurrencia
 * ----------------------------------------------------------------------- */

/**
 * Candado síncrono contra dobles clics: `useState` no alcanza porque dos
 * clics en el mismo tick leen el mismo valor.
 */
export const createSubmitLock = () => {
    let locked = false
    return {
        isLocked: (): boolean => locked,
        /** Ejecuta `task` solo si no hay otra en curso; si la hay devuelve undefined. */
        run: async <T>(task: () => Promise<T>): Promise<T | undefined> => {
            if (locked) { return undefined }
            locked = true
            try {
                return await task()
            } finally {
                locked = false
            }
        }
    }
}

/**
 * Descarta respuestas obsoletas: solo la última petición emitida es vigente.
 */
export const createLatestRequest = () => {
    let sequence = 0
    return {
        next: (): number => { sequence += 1; return sequence },
        isLatest: (token: number): boolean => token === sequence,
        invalidate: (): void => { sequence += 1 }
    }
}
