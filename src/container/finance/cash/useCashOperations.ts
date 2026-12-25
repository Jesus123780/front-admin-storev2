import {
 useCallback, useContext, useRef, useState 
} from 'react'

import { newIdempotencyKey } from '@/utils/session/idempotencyKey'

import { Context } from '../../../context/Context'
import {
 type Doubt, doubtHint, type OperationTarget 
} from './cash-doubt'
import {
 assertCashMutationResult, type CashOperationName, describeCashError 
} from './cash-operation-result'

const ACCESS_CODES = ['UNAUTHENTICATED', 'FORBIDDEN', 'INVALID_TENANT']

export interface CashRunOptions {
  /** Texto del aviso de éxito. Se muestra en la página: una notificación flotante taparía las acciones en teléfonos. */
  success?: string
  /** Caja, turno y versión sobre los que se envía: permite reconocer después si quedó hecha. */
  target?: OperationTarget
}
export type CashRun = (
  operation: CashOperationName,
  variables: Record<string, unknown>,
  request: (requestKey: string) => Promise<unknown>,
  options?: CashRunOptions
) => Promise<boolean>

interface CashOperationsOptions {
  /** Vuelve a consultar lo que cambió. Un fallo aquí no convierte en fallo la operación ya confirmada. */
  refresh: () => Promise<PromiseSettledResult<unknown>[]>
}

/**
 * Ejecuta las operaciones de caja de una en una. Si la respuesta se pierde, conserva la clave idempotente:
 * solo permite reintentar exactamente los mismos datos, para no duplicar aperturas ni movimientos.
 */
export const useCashOperations = ({ refresh }: CashOperationsOptions) => {
  const { sendNotification } = useContext(Context)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  /** Aviso sin afirmar éxito: el servidor cambió, pero no prueba qué ocurrió con la operación. */
  const [advice, setAdvice] = useState('')
  const [doubt, setDoubt] = useState<Doubt | null>(null)
  const running = useRef(false)
  const attempt = useRef<{ operation: CashOperationName, signature: string, id: string, target: OperationTarget, unanswered?: boolean } | null>(null)
  const latest = useRef(refresh)
  latest.current = refresh

  const clear = useCallback(() => { setError(''); setNotice(''); setAdvice('') }, [])

  /** Deja de bloquear las operaciones siguientes. `confirmed`: el servidor muestra que sí quedó hecha. */
  const settle = useCallback((message: string, confirmed = true) => {
    attempt.current = null
    setDoubt(null)
    setError('')
    setNotice(confirmed ? message : '')
    setAdvice(confirmed ? '' : message)
  }, [])

  const run: CashRun = async (operation, variables, request, options = {}) => {
    if (running.current) {return false}
    const signature = JSON.stringify(variables)
    if (attempt.current && (attempt.current.operation !== operation || attempt.current.signature !== signature)) {
      const message = `Hay una operación con resultado incierto. ${doubtHint(attempt.current.operation, { phase: attempt.current.target.phase })} Después pulsa «Ya lo comprobé».`
      setError(message)
      sendNotification({ title: 'Verifica la operación', description: message, backgroundColor: 'warning' })
      return false
    }
    const current = attempt.current ?? { operation, signature, id: newIdempotencyKey(), target: options.target ?? {} }
    attempt.current = current
    running.current = true
    setBusy(true)
    clear()
    try {
      // Apollo puede resolver con data:null y errors: una promesa resuelta no garantiza confirmación.
      assertCashMutationResult(operation, await request(current.id))
      attempt.current = null
      setDoubt(null)
      const description = options.success ?? 'La operación se registró correctamente.'
      setNotice(description)
      const settled = await latest.current()
      if (settled.some(item => item.status === 'rejected')) {
        sendNotification({
          title: 'Actualización pendiente',
          description: 'Se guardó la operación, pero no se pudo actualizar toda la información. Usa Actualizar para sincronizar la pantalla.',
          backgroundColor: 'warning'
        })
      }
      return true
    } catch (cause) {
      const described = describeCashError(cause)
      // Sin acceso, el servidor responde antes de buscar la clave: ese rechazo no dice nada del envío que quedó sin respuesta.
      const failure = current.unanswered && ACCESS_CODES.includes(described.code ?? '') ? { ...described, knownRejection: false } : described
      setError(failure.message)
      // La duda ya queda en un aviso fijo con su salida: una notificación repetiría el texto y taparía acciones.
      if (failure.knownRejection) {sendNotification({ title: 'No se pudo completar', description: failure.message, backgroundColor: 'error' })}
      attempt.current = failure.knownRejection ? null : { ...current, unanswered: true }
      setDoubt(failure.knownRejection ? null : { operation, target: current.target })
      // El rechazo o la duda suelen venir de un estado que ya cambió: se muestra el actual.
      void latest.current()
      return false
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return { run, busy, error, notice, advice, doubt, uncertain: doubt?.operation ?? null, setError, setNotice, clear, settle, isRunning: () => running.current }
}
