import type {
  RefundCashOption, RefundDisposition, RefundLineInput, RefundScope
} from 'npm-pkg-hook'

/** Estado mínimo de una línea que usa el flujo (compatible con RefundLineState). */
export interface FlowLine {
  remainingQuantity: number
  blockedReason?: string | null
  /** Destinos que la línea no admite (p. ej. RESTOCK en un producto sin inventario). */
  disabledDispositions?: readonly string[] | null
}

/** Destino «sin reintegro» que el dominio ya ofrece; se asigna por defecto si RESTOCK está deshabilitado. */
export const NO_RESTOCK_DISPOSITION: RefundDisposition = 'NO_STOCK'

const allows = (line: FlowLine | undefined, disposition: string): boolean =>
  !(line?.disabledDispositions ?? []).includes(disposition)

/**
 * Destino efectivo de una línea: el elegido; si no hay, RESTOCK, salvo que la línea no lo admita.
 * @param line - Estado de la línea.
 * @param chosen - Destino elegido por el operador.
 * @returns Destino a mostrar y enviar.
 */
export function dispositionFor (line: FlowLine | undefined, chosen: RefundDisposition | undefined): RefundDisposition {
  if (chosen !== undefined) {return chosen}
  return allows(line, 'RESTOCK') ? 'RESTOCK' : NO_RESTOCK_DISPOSITION
}

/**
 * Líneas seleccionadas cuyo destino efectivo está deshabilitado: no se puede enviar la solicitud.
 * @param selection - Cantidad por shoppingCartId.
 * @param lines - Estado por línea.
 * @param dispositions - Destinos elegidos.
 * @returns shoppingCartIds inválidos.
 */
export function invalidDispositionLines (
  selection: Readonly<Record<string, number>>,
  lines: Readonly<Record<string, FlowLine>>,
  dispositions: Readonly<Record<string, RefundDisposition>>
): string[] {
  return Object.keys(selection).filter(id => !allows(lines[id], dispositionFor(lines[id], dispositions[id])))
}

/**
 * En FULL_REMAINING hay un único destino: líneas devolvibles que no lo admiten.
 * @param lines - Estado por línea.
 * @param disposition - Destino común.
 * @returns shoppingCartIds en conflicto.
 */
export function fullRemainingConflicts (lines: Readonly<Record<string, FlowLine>>, disposition: RefundDisposition): string[] {
  return Object.entries(lines).filter(([, line]) => isRefundable(line) && !allows(line, disposition)).map(([id]) => id)
}

/**
 * En FULL_REMAINING con un destino sin reintegro: líneas devolvibles que sí podrían volver al inventario
 * y no volverán (el operador debe verlo antes de confirmar).
 * @param lines - Estado por línea.
 * @param disposition - Destino común.
 * @returns shoppingCartIds que no se reintegrarán pudiendo hacerlo.
 */
export function fullRemainingSkippedRestock (lines: Readonly<Record<string, FlowLine>>, disposition: RefundDisposition): string[] {
  if (disposition === 'RESTOCK') {return []}
  return Object.entries(lines).filter(([, line]) => isRefundable(line) && allows(line, 'RESTOCK')).map(([id]) => id)
}

const maxOf = (line: FlowLine): number =>
  Number.isFinite(line.remainingQuantity) ? Math.max(0, Math.floor(line.remainingQuantity)) : 0

/** Una línea se puede devolver solo si el servidor no la bloquea y le queda cantidad. */
export const isRefundable = (line: FlowLine): boolean => (line.blockedReason === null || line.blockedReason === undefined) && maxOf(line) > 0

/**
 * Cantidades efectivas: en FULL_REMAINING es lo disponible de cada línea no bloqueada (solo lectura);
 * en SELECTED, lo elegido, acotado al máximo actual.
 * @param scope - Alcance de la devolución.
 * @param lines - Estado por shoppingCartId.
 * @param quantities - Cantidades elegidas por el operador.
 * @returns Cantidad por shoppingCartId (solo valores > 0).
 */
export function effectiveSelection (
  scope: RefundScope,
  lines: Readonly<Record<string, FlowLine>>,
  quantities: Readonly<Record<string, number>>
): Record<string, number> {
  const selection: Record<string, number> = {}
  for (const [id, line] of Object.entries(lines)) {
    if (!isRefundable(line)) {continue}
    const quantity = scope === 'FULL_REMAINING' ? maxOf(line) : Math.min(maxOf(line), Math.max(0, Math.trunc(quantities[id] ?? 0)))
    if (quantity > 0) {selection[id] = quantity}
  }
  return selection
}

/**
 * Recorta las cantidades elegidas al nuevo máximo (tras refrescar la venta); descarta las líneas
 * que ya no existen o quedaron bloqueadas. Devuelve el mismo objeto si nada cambió.
 * @param quantities - Cantidades actuales.
 * @param lines - Estado actualizado por shoppingCartId.
 * @returns Cantidades válidas.
 */
export function clampQuantities (
  quantities: Readonly<Record<string, number>>,
  lines: Readonly<Record<string, FlowLine>>
): Readonly<Record<string, number>> {
  let changed = false
  const next: Record<string, number> = {}
  for (const [id, quantity] of Object.entries(quantities)) {
    const line = lines[id]
    const bounded = line !== undefined && isRefundable(line) ? Math.min(maxOf(line), quantity) : 0
    if (bounded !== quantity) {changed = true}
    if (bounded > 0) {next[id] = bounded}
  }
  return changed ? next : quantities
}

/**
 * Líneas para el servidor (solo SELECTED).
 * @param selection - Cantidad por shoppingCartId.
 * @param lines - Estado por línea (destinos deshabilitados).
 * @param dispositions - Destino elegido por línea.
 * @returns Líneas con su destino efectivo.
 */
export const toLineInputs = (
  selection: Readonly<Record<string, number>>,
  lines: Readonly<Record<string, FlowLine>>,
  dispositions: Readonly<Record<string, RefundDisposition>>
): RefundLineInput[] => Object.entries(selection).map(([shoppingCartId, quantity]) => ({
  shoppingCartId, quantity, disposition: dispositionFor(lines[shoppingCartId], dispositions[shoppingCartId])
}))

/** Resultado de reconciliar la caja elegida con las opciones recién consultadas. */
export interface CashChoice {
  sessionId: string | null
  /** La caja elegida dejó de ser elegible. */
  lost: boolean
}

/**
 * Conserva la caja elegida solo si sigue elegible; con una sola elegible la elige sola.
 * @param current - Caja elegida.
 * @param options - Opciones del servidor.
 * @returns Caja resultante y si la elegida se perdió.
 */
export function reconcileCash (current: string | null, options: readonly RefundCashOption[]): CashChoice {
  const eligible = options.filter(option => option.eligible)
  if (current !== null && eligible.some(option => option.sessionId === current)) {return { sessionId: current, lost: false }}
  const lost = current !== null
  return { sessionId: eligible.length === 1 ? eligible[0].sessionId : null, lost }
}

/**
 * Lo que falta para poder enviar, en el orden de los pasos.
 * @param input - Estado del formulario.
 * @returns Textos de lo que falta (vacío si se puede enviar).
 */
export function missingRequirements (input: {
  hasSelection: boolean, reason: string, cash: boolean, cashSessionId: string | null, unverifiedAttempt: boolean
}): string[] {
  const missing: string[] = []
  if (!input.hasSelection) {missing.push('Selecciona al menos un producto')}
  if (input.reason.trim() === '') {missing.push('Escribe el motivo')}
  if (input.cash && input.cashSessionId === null) {missing.push('Elige una caja')}
  if (input.unverifiedAttempt) {missing.push('Verifica el estado del intento anterior')}
  return missing
}

/**
 * Qué puede hacer el operador con la devolución pendiente que bloquea la venta, según sus permisos y si
 * es quien la solicitó (regla de dos personas: quien la solicitó no puede confirmarla).
 * @param input - Permisos y autoría (`isRequester` null si no se conoce el actor).
 * @returns Acción en minúscula, para componer el aviso.
 */
export function pendingRefundAction (input: { canConfirm: boolean, canCancel: boolean, isRequester: boolean | null }): string {
  const { canConfirm, canCancel, isRequester } = input
  if (isRequester === true) {
    return canCancel ? 'otra persona con permiso debe confirmarla; tú puedes cancelarla en el historial' : 'otra persona con permiso debe confirmarla'
  }
  if (canConfirm) {
    const who = isRequester === false ? '' : ' (debe hacerlo alguien distinto de quien la solicitó)'
    return canCancel ? `confírmala${who} o cancélala en el historial` : `confírmala${who} en el historial`
  }
  return canCancel ? 'cancélala en el historial o pide a un supervisor que la confirme' : 'pide a un supervisor que la confirme o cancele'
}

export type StepStatus ='done' | 'current' | 'pending' | 'blocked'
export interface FlowStep { id: 'products' | 'reason' | 'cash' | 'review', label: string, status: StepStatus, reason?: string }

/**
 * Pasos del proceso con su estado. El primer paso sin terminar es el actual (o bloqueado, con su
 * motivo); los siguientes quedan pendientes salvo que estén bloqueados por sí mismos.
 * @param input - Estado del flujo.
 * @returns Pasos para ProcessStepper.
 */
export function buildSteps (input: {
  hasSelection: boolean
  productsBlocked: string | null
  reasonDone: boolean
  cash: boolean
  cashSessionId: string | null
  noEligibleCash: boolean
  completed: boolean
}): FlowStep[] {
  const raw: Array<Omit<FlowStep, 'status'> & { done: boolean, blockedBy: string | null }> = [
    { id: 'products', label: 'Productos', done: input.hasSelection && input.productsBlocked === null, blockedBy: input.productsBlocked },
    { id: 'reason', label: 'Motivo', done: input.reasonDone, blockedBy: null },
    input.cash
      ? { id: 'cash', label: 'Caja', done: input.cashSessionId !== null, blockedBy: input.noEligibleCash ? 'No hay cajas que puedan entregar el efectivo' : null }
      : { id: 'cash', label: 'Método', done: true, blockedBy: null },
    { id: 'review', label: 'Revisar y confirmar', done: input.completed, blockedBy: null }
  ]
  if (input.completed) {return raw.map(({ id, label }) => ({ id, label, status: 'done' }))}
  let reachedCurrent = false
  return raw.map(({ id, label, done, blockedBy }) => {
    if (blockedBy !== null) {return { id, label, status: 'blocked', reason: blockedBy }}
    if (done) {return { id, label, status: 'done' }}
    if (reachedCurrent) {return { id, label, status: 'pending' }}
    reachedCurrent = true
    return { id, label, status: 'current' }
  })
}

/**
 * Marca las líneas que el servidor rechazó por inventario: RESTOCK deshabilitado y el aviso del rechazo.
 * @param lines - Estado por línea.
 * @param failures - Mensaje por shoppingCartId rechazado.
 * @returns Las mismas líneas si no hay rechazos; si no, una copia con las marcadas.
 */
export function withStockFailures<T extends FlowLine & { dispositionHint?: string | null }> (
  lines: Readonly<Record<string, T>>,
  failures: Readonly<Record<string, string>>
): Readonly<Record<string, T>> {
  const ids = Object.keys(failures).filter(id => lines[id] !== undefined)
  if (ids.length === 0) {return lines}
  const next: Record<string, T> = { ...lines }
  for (const id of ids) {
    const line = lines[id]
    const disabled = new Set([...(line.disabledDispositions ?? []), 'RESTOCK'])
    next[id] = { ...line, disabledDispositions: [...disabled], dispositionHint: failures[id] }
  }
  return next
}
