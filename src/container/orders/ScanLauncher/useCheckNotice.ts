import type { WalletActionResult, WalletCheckout } from 'npm-pkg-hook'
import { useEffect, useState } from 'react'

import { type CheckResult, checkResult } from './check-result'

interface Notice { id: string, sale: string, result: CheckResult, /** Terminó en la propia acción: que salga de la lista es lo esperado. */ final: boolean, state: string, /** Estado que mostraba la lista al actuar, hasta que se refresque. */ before: string | null }

const stateOf = ({ status, receivedMinor, attempts }: WalletCheckout): string =>
  [status, receivedMinor, ...attempts.map(attempt => `${attempt.id}:${attempt.status}:${attempt.unconfirmed}`)].join('|')

const changed = (sale: string): CheckResult => ({
  type: 'warning', title: 'El cobro cambió', message: `El cobro ${sale} cambió después de tu consulta. Revísalo en Ventas antes de entregar la compra o cobrar de nuevo.`
})

/**
 * Aviso de la última acción, atado a su cobro: deja de mostrarse cuando la lista trae otro estado.
 * @param pending cobros de la lista
 * @param listFailed la lista no se pudo leer, así que no dice nada del cobro
 * @returns aviso vigente y envoltura para las acciones
 */
export const useCheckNotice = (pending: WalletCheckout[], listFailed: boolean) => {
  const [notice, setNotice] = useState<Notice | null>(null)
  const listed = pending.find(({ id }) => id === notice?.id)
  const current = listed ? stateOf(listed) : null
  const caughtUp = notice !== null && notice.before !== null && !listFailed && current !== notice.before

  // La lista ya se refrescó: volver al estado anterior sería otro cambio, no un retraso.
  useEffect(() => { if (caughtUp) { setNotice(last => last && { ...last, before: null }) } }, [caughtUp])

  const track = async (work: Promise<WalletActionResult>): Promise<WalletActionResult> => {
    setNotice(null)
    const answer = await work
    if (answer.ok && answer.data) {
      const checkout = answer.data as WalletCheckout
      const shown = pending.find(({ id }) => id === checkout.id)
      setNotice({
        id: checkout.id, sale: checkout.saleReference, result: checkResult(checkout), final: checkout.status === 'COMPLETED' || checkout.status === 'CANCELLED',
        state: stateOf(checkout), before: shown ? stateOf(shown) : null
      })
    }
    return answer
  }

  const visible = (): CheckResult | null => {
    if (!notice || listFailed) { return notice?.result ?? null }
    if (current === null) { return notice.final ? notice.result : changed(notice.sale) }
    return current === notice.state || current === notice.before ? notice.result : null
  }

  return { result: visible(), track }
}
