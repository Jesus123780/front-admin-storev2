import { useCashContext, useCashRegisters, useCashSessions } from 'npm-pkg-hook'
import { useState } from 'react'

export type CashReturnState = 'SAME' | 'OTHER_OPERATOR' | 'CHOOSE' | 'NO_OPEN_BOX' | 'LOADING' | 'UNKNOWN'

/**
 * A qué caja vuelve el efectivo de un documento que se anula. Si la caja de donde salió no se ha cerrado, vuelve a
 * ella; si ya se cerró, entra en una caja abierta de quien anula, que debe elegirla. El servidor lo valida de nuevo.
 * @param originalSessionId caja de donde salió el efectivo; null no consulta.
 * @returns estado, cajas abiertas propias, la elegida y su cambio.
 */
export const useCashReturn = (originalSessionId: string | null) => {
  const enabled = originalSessionId !== null
  const sessions = useCashSessions(enabled)
  const context = useCashContext(enabled)
  const registers = useCashRegisters(enabled)
  const [picked, setPicked] = useState('')
  const actorId = context.data?.cashManagementContext?.actorId ?? null
  const all = sessions.data?.getCashSessions ?? []
  const names = new Map((registers.data?.getCashRegisters ?? []).map(register => [register.id, register.name]))
  const mine = all.filter(session => session.status === 'OPEN' && session.openedBy === actorId)
  const options = mine.map(session => ({ value: session.id, label: `${names.get(session.registerId) ?? 'Caja'} · ${session.businessDate}` }))
  const original = all.find(session => session.id === originalSessionId)
  const stillOpen = original !== undefined && original.status !== 'CLOSED'
  const state: CashReturnState = sessions.loading && !sessions.data
    ? 'LOADING'
    // Sin permiso para ver las cajas o sin conexión: no se afirma nada; el servidor decide y explica.
    : sessions.error ? 'UNKNOWN' : stillOpen
      ? original.openedBy === actorId ? 'SAME' : 'OTHER_OPERATOR'
      : options.length > 0 ? 'CHOOSE' : 'NO_OPEN_BOX'
  const sessionId = options.some(option => option.value === picked) ? picked : options.length === 1 ? options[0].value : ''
  return {
    state, options, sessionId, setSessionId: setPicked,
    /** Lo que recibe el servidor: solo cuando la caja original ya se cerró. */
    returnSessionId: state === 'CHOOSE' ? sessionId || null : null,
    ready: state === 'SAME' || state === 'UNKNOWN' || (state === 'CHOOSE' && sessionId !== '')
  }
}
