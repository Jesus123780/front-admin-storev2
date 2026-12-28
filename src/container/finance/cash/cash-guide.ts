import type {
 CashContext, CashRegister, CashSession 
} from 'npm-pkg-hook'
import type { ProcessStepStatus } from 'pkg-components'

export type GuideAction = 'CREATE' | 'OPEN' | 'MANAGE' | 'RETRY' | 'TAKE_OVER'
export type CashStage =
  | 'NO_REGISTERS' | 'ALL_INACTIVE' | 'CHOOSE' | 'READY_TO_OPEN' | 'OCCUPIED' | 'SHIFT_UNKNOWN' | 'SHIFT_SYNC'
  | 'OPEN' | 'COUNT' | 'APPROVAL' | 'FINISH' | 'OTHER_OPEN' | 'OTHER_CLOSING' | 'OTHER_APPROVAL'

export interface GuideInput {
  access: Pick<CashContext, 'canManage' | 'canOpen' | 'canClose' | 'canApprove' | 'actorId' | 'allowSelfApproval' | 'isSuperAdmin'>
  registers: readonly CashRegister[]
  selected?: CashRegister
  session: CashSession | null
  /** La consulta del turno falló: sin respuesta no se afirma quién lo tiene. */
  shiftFailed?: boolean
}

export interface CashGuideState {
  stage: CashStage
  icon: string
  tone: 'neutral' | 'info' | 'warning'
  title: string
  description: string
  action?: GuideAction
}

/** Marca que deja el servidor cuando el propietario toma el cierre del turno de otra persona. */
export const isTakenByOwner = (session: Pick<CashSession, 'status' | 'reason'>): boolean =>
  session.status !== 'OPEN' && (session.reason ?? '').startsWith('[CIERRE POR EL PROPIETARIO] ')

/** Quién cuenta y cierra: quien abrió el turno o el propietario que ya lo tomó con un motivo. */
export const closesSession = ({ access, session }: Pick<GuideInput, 'access' | 'session'>): boolean =>
  Boolean(session) && (session?.openedBy === access.actorId || (access.isSuperAdmin === true && session !== null && isTakenByOwner(session)))

/** El cajero no volvió: el propietario puede cerrar su turno. */
export const canTakeOver = ({ access, session }: Pick<GuideInput, 'access' | 'session'>): boolean =>
  access.isSuperAdmin === true && session !== null && session.status !== 'CLOSED' && !closesSession({ access, session })

export const canApproveSession = ({ access, session }: Pick<GuideInput, 'access' | 'session'>): boolean =>
  session?.status === 'PENDING_APPROVAL' && access.canApprove &&
  (session.openedBy !== access.actorId || access.allowSelfApproval || access.isSuperAdmin === true)

/** Etapa real de la caja elegida, según lo que respondió el servidor. */
export const cashStage = ({ access, registers, selected, session, shiftFailed }: GuideInput): CashStage => {
  if (registers.length === 0) {return 'NO_REGISTERS'}
  if (!registers.some(register => register.active)) {return 'ALL_INACTIVE'}
  if (!selected) {return 'CHOOSE'}
  if (!session || session.status === 'CLOSED') {
    if (selected.availability === 'OCCUPIED') {return 'OCCUPIED'}
    if (shiftFailed) {return 'SHIFT_UNKNOWN'}
    // «Tu turno» sin turno, o sin dato: el listado y el turno se consultan por separado y aún no coinciden.
    return selected.availability === 'AVAILABLE' ? 'READY_TO_OPEN' : 'SHIFT_SYNC'
  }
  const own = closesSession({ access, session })
  if (session.status === 'PENDING_APPROVAL') {return own ? 'APPROVAL' : 'OTHER_APPROVAL'}
  if (!own) {return session.status === 'OPEN' ? 'OTHER_OPEN' : 'OTHER_CLOSING'}
  if (session.status === 'OPEN') {return 'OPEN'}
  return session.closingCountId ? 'FINISH' : 'COUNT'
}

const NO_CLOSE = 'Tu rol no puede contar ni cerrar turnos. Pide que te habiliten el cierre: solo quien abrió el turno o el propietario puede terminarlo.'

/** Orientación para la etapa actual: qué ocurre y cuál es la siguiente acción que el usuario sí puede hacer. */
export const cashGuide = (input: GuideInput): CashGuideState => {
  const { access, selected, session } = input
  const stage = cashStage(input)
  const name = selected?.name ?? 'Esta caja'
  const takeOver = canTakeOver(input) ? { action: 'TAKE_OVER' as const } : {}
  const manage = access.canManage ? { action: 'MANAGE' as const } : {}
  switch (stage) {
    case 'NO_REGISTERS':
      return {
        stage, icon: 'IconCashRegister', tone: 'neutral', title: 'Crea tu primera caja',
        description: access.canManage
          ? 'Una caja física es el cajón donde guardas el efectivo de un punto de cobro. Al crearla podrás abrir turnos, contar el dinero y saber quién respondió por él.'
          : 'El comercio todavía no tiene cajas. Pide a una persona con permiso de configuración que cree la primera.',
        ...(access.canManage ? { action: 'CREATE' as const } : {})
      }
    case 'ALL_INACTIVE':
      return {
        stage, icon: 'IconCashRegister', tone: 'warning', title: 'Todas las cajas están inactivas',
        description: access.canManage ? 'Activa una caja en Configuración para poder abrir turnos.' : 'Pide a una persona con permiso de configuración que active una caja.',
        ...manage
      }
    case 'CHOOSE':
      return { stage, icon: 'IconCashRegister', tone: 'neutral', title: 'Elige la caja en la que vas a trabajar', description: 'Verás su turno y lo que puedes hacer en ella. Elegirla no abre ningún turno.' }
    case 'READY_TO_OPEN':
      return access.canOpen
        ? { stage, icon: 'IconCashRegister', tone: 'info', title: `${name} está libre`, description: 'Abre un turno para empezar a cobrar: cuentas la base, eliges los medios de pago e indicas de dónde sale el dinero.', action: 'OPEN' }
        : { stage, icon: 'IconLock', tone: 'neutral', title: `${name} está libre`, description: 'Tu rol no puede abrir turnos. Pide a una persona autorizada que lo haga.' }
    case 'SHIFT_UNKNOWN':
      return { stage, icon: 'IconWarning', tone: 'warning', title: 'No se pudo consultar el turno', description: `No sabemos si ${name} está libre. Vuelve a intentarlo antes de abrir o cobrar.`, action: 'RETRY' }
    case 'SHIFT_SYNC':
      return { stage, icon: 'IconReload', tone: 'neutral', title: 'Actualizando el turno', description: `El estado de ${name} está cambiando. Si no se actualiza solo, vuelve a consultarlo.`, action: 'RETRY' }
    case 'OCCUPIED':
    case 'OTHER_OPEN': {
      const free = input.registers.some(register => register.active && register.id !== selected?.id && (register.availability === 'AVAILABLE' || register.availability === 'OWN_SHIFT'))
      return {
        stage, icon: 'IconUser', tone: 'info', title: 'Otra persona tiene el turno de esta caja',
        description: canTakeOver(input) ? 'Lo cierra quien lo abrió. Si no va a volver, puedes cerrarlo tú: quedará escrito quién lo cerró y por qué.'
          : free ? 'Lo cierra quien lo abrió. Elige una caja libre o tu propio turno.' : 'Lo cierra quien lo abrió o el propietario. No hay otra caja libre.',
        ...(free ? {} : manage), ...takeOver
      }
    }
    case 'OPEN':
      return { stage, icon: 'IconCashRegister', tone: 'neutral', title: 'Turno abierto', description: 'Ya puedes cobrar en esta caja.' }
    case 'COUNT':
      if (!access.canClose) {return { stage, icon: 'IconLock', tone: 'warning', title: 'Falta contar el efectivo', description: NO_CLOSE }}
      return {
        stage, icon: 'IconBanknote', tone: 'info', title: 'Cuenta el efectivo del cajón',
        // Quien toma el turno de otra persona ya puede ver su saldo: para él no es un arqueo ciego.
        description: session?.blindCountRequired && session.openedBy === access.actorId
          ? 'Es un arqueo ciego: anota lo que hay sin conocer el saldo esperado. Al confirmar verás si hay diferencia.'
          : 'Anota cuántos billetes y monedas hay. Al confirmar verás si hay diferencia con lo esperado.'
      }
    case 'APPROVAL':
    case 'OTHER_APPROVAL':
      return canApproveSession(input)
        ? { stage, icon: 'IconWarning', tone: 'warning', title: 'Revisa la diferencia', description: 'Supera la tolerancia de la caja. Justifícala y apruébala para poder cerrar.', ...takeOver }
        : { stage, icon: 'IconWarning', tone: 'warning', title: 'La diferencia necesita aprobación', description: stage === 'APPROVAL' ? `Supera la tolerancia de la caja. Una persona distinta, con permiso para aprobar, debe revisarla.${access.canClose ? ' También puedes volver a contar.' : ''}` : 'Supera la tolerancia de la caja. Debe aprobarla una persona con ese permiso.' }
    case 'FINISH':
      if (!access.canClose) {return { stage, icon: 'IconLock', tone: 'warning', title: 'Falta cerrar el turno', description: NO_CLOSE }}
      return {
        stage, icon: 'IconLock', tone: 'info', title: 'Decide cuánto dinero se queda en la caja',
        description: session?.varianceMinor !== '0' ? 'Hay una diferencia: déjala justificada, indica la base que se queda y cierra el turno.' : 'El conteo cuadra. Indica la base que se queda y cierra el turno.'
      }
    case 'OTHER_CLOSING':
      return { stage, icon: 'IconUser', tone: 'info', title: 'Otra persona está cerrando esta caja', description: canTakeOver(input) ? 'Si no va a terminar, puedes cerrar el turno tú: quedará escrito quién lo cerró y por qué.' : 'Podrás abrir un turno cuando termine el cierre.', ...takeOver }
  }
}

export interface CloseStep { id: string, label: string, status: ProcessStepStatus }

/** Pasos del cierre: es una secuencia real del servidor. La aprobación solo aparece si la diferencia la exigió. */
export const closeSteps = (session: Pick<CashSession, 'status' | 'closingCountId' | 'approvedBy'>): CloseStep[] => {
  const counted = Boolean(session.closingCountId)
  const waiting = session.status === 'PENDING_APPROVAL'
  return [
    { id: 'count', label: 'Contar efectivo', status: counted ? 'done' : 'current' },
    ...(waiting || session.approvedBy ? [{ id: 'approve', label: 'Aprobar diferencia', status: waiting ? 'current' as const : 'done' as const }] : []),
    { id: 'close', label: 'Cerrar turno', status: counted && !waiting ? 'current' : 'pending' }
  ]
}
