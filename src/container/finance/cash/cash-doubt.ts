import type { CashRegister, CashSession } from 'npm-pkg-hook'

import { isTakenByOwner } from './cash-guide'
import type { CashOperationName } from './cash-operation-result'
import {
 type RegisterForm, registerToForm, sameRegisterForm 
} from './register-form'

/** Sobre qué se envió la operación: sin esto, el estado de otra caja u otro turno pasaría por evidencia. */
export interface OperationTarget {
  registerId?: string
  sessionId?: string
  version?: number
  closingCountId?: string | null
  /** Solo `count`: un arqueo intermedio no cambia el turno, así que su estado no prueba nada. */
  phase?: string
  /** Solo `register`: lo que se quiso guardar. */
  form?: RegisterForm
  revision?: number
}
export interface Doubt { operation: CashOperationName, target: OperationTarget }

/** Lo que el servidor muestra ahora. `shiftKnown`: el turno de `registerId` se consultó y respondió. */
export interface ServerView {
  registerId: string
  shiftKnown: boolean
  session: CashSession | null
  actorId: string | null
  registers: readonly CashRegister[]
}

/** `confirmed`: hay evidencia de que quedó hecha. Si no, solo se sabe que ya no se puede repetir igual. */
export interface DoubtOutcome { confirmed: boolean, message: string, registerId?: string }

const NEUTRAL = 'El turno cambió en el servidor. Revisa su estado actual antes de seguir.'

const registerOutcome = ({ form, registerId, revision }: OperationTarget, registers: readonly CashRegister[]): DoubtOutcome | null => {
  if (!form) {return null}
  const found = registerId ? registers.find(register => register.id === registerId) : registers.find(register => register.code === form.code.trim())
  if (!found || (registerId && found.revision <= (revision ?? 0))) {return null}
  if (sameRegisterForm(registerToForm(found), form)) {
    return { confirmed: true, registerId: found.id, message: registerId ? `Los datos de «${found.name}» sí quedaron guardados.` : `La caja «${found.name}» sí quedó creada.` }
  }
  return {
    confirmed: false,
    message: registerId ? `«${found.name}» cambió en el servidor y no coincide con lo que escribiste. Revisa sus datos actuales antes de guardar.` : `Ya hay una caja con el código ${found.code}: «${found.name}». Revisa si es la que querías crear.`
  }
}

/**
 * Decide si una operación con respuesta perdida puede dejar de bloquear. `null`: todavía no se sabe.
 * Movimientos, pagos y reversos nunca se liberan solos: una venta también cambia la versión del turno.
 */
export const resolveDoubt = ({ operation, target }: Doubt, view: ServerView): DoubtOutcome | null => {
  if (operation === 'register') {return registerOutcome(target, view.registers)}
  if (!view.shiftKnown || !target.registerId || view.registerId !== target.registerId) {return null}
  const { session } = view
  if (operation === 'open') {
    return session && session.openedBy === view.actorId ? { confirmed: true, message: 'La caja sí quedó abierta.' } : null
  }
  if (!target.sessionId || target.version === undefined || target.phase === 'INTERMEDIATE') {return null}
  if (operation === 'finalize' && (!session || session.id !== target.sessionId || session.status === 'CLOSED')) {
    return { confirmed: true, message: 'El turno sí quedó cerrado.' }
  }
  if (!session || session.id !== target.sessionId || session.version <= target.version) {return null}
  const counted = Boolean(session.closingCountId) && session.closingCountId !== target.closingCountId
  switch (operation) {
    case 'begin': return (session.openedBy === view.actorId || isTakenByOwner(session)) && session.status !== 'OPEN' ? { confirmed: true, message: 'El cierre sí quedó iniciado. Cuenta el efectivo.' } : { confirmed: false, message: NEUTRAL }
    case 'count': return counted ? { confirmed: true, message: 'El conteo de cierre ya está guardado. Revisa el resultado.' } : { confirmed: false, message: NEUTRAL }
    case 'recount': return counted ? { confirmed: true, message: 'El reconteo ya está guardado. Revisa el resultado.' } : { confirmed: false, message: NEUTRAL }
    case 'approve': return session.approvedBy ? { confirmed: true, message: 'La diferencia ya está aprobada.' } : { confirmed: false, message: NEUTRAL }
    case 'finalize': return { confirmed: false, message: NEUTRAL }
    default: return null
  }
}

const RETRY = 'Lo más seguro es enviar otra vez exactamente los mismos datos: si ya quedó, no se duplica.'
const MOVEMENTS = `${RETRY} Para empezar de nuevo, comprueba antes que no aparezca en los movimientos del turno; si el arqueo es ciego, pide a quien audita que lo revise.`
const INTERMEDIATE = 'El arqueo pudo quedar guardado. Repetirlo crea otro registro, sin mover dinero ni cerrar la caja; quien audita lo ve en los arqueos del turno.'
const CHECK: Partial<Record<CashOperationName, string>> = {
  open: `${RETRY} Para empezar de nuevo, comprueba antes que la caja no aparezca como tu turno.`,
  movement: MOVEMENTS,
  payout: MOVEMENTS,
  reverse: `${RETRY} Para empezar de nuevo, comprueba antes que no haya un contramovimiento en el turno.`,
  method: 'Comprueba el tipo que muestra ahora el medio de pago.',
  register: 'Comprueba en Configuración si la caja aparece con los datos que escribiste.'
}
/** Qué comprobar antes de liberar a mano una operación en duda. */
export const doubtHint = (operation: CashOperationName, { registerName, phase }: { registerName?: string, phase?: string } = {}): string =>
  (phase === 'INTERMEDIATE' ? INTERMEDIATE : CHECK[operation]) ?? `Elige ${registerName ? `«${registerName}»` : 'la caja de esa operación'} y comprueba el estado de su turno.`
