'use client'

import type { RefundCashOption, RefundCashOptionsInput } from 'npm-pkg-hook'
import {
  useCallback, useEffect, useRef, useState
} from 'react'

const DEBOUNCE_MS = 350

export interface CashOptionsState {
  /** null mientras no hay consulta válida. */
  options: RefundCashOption[] | null
  loading: boolean
  error: string | null
}

/**
 * Cajas que pueden entregar el efectivo de la selección actual, siempre consultadas al servidor:
 * al montar, cuando cambia la selección (con espera corta) y cuando se pide `reload`.
 * Una respuesta vieja nunca pisa a una más nueva.
 * @param cashOptions - Consulta de npm-pkg-hook.
 * @param input - Selección actual; null si no hay nada que consultar.
 * @returns Estado y `reload`, que resuelve con las opciones frescas (null si falló o quedó obsoleta).
 */
export function useRefundCashOptions (
  cashOptions: (input: RefundCashOptionsInput) => Promise<RefundCashOption[]>,
  input: RefundCashOptionsInput | null
) {
  const [state, setState] = useState<CashOptionsState>({ options: null, loading: false, error: null })
  const sequence = useRef(0)
  const query = useRef(cashOptions)
  query.current = cashOptions
  const key = input === null ? '' : JSON.stringify(input)
  const latest = useRef(input)
  latest.current = input

  const reload = useCallback(async (): Promise<RefundCashOption[] | null> => {
    const current = latest.current
    const id = ++sequence.current
    if (current === null) {
      setState({ options: null, loading: false, error: null })
      return null
    }
    setState(previous => ({ ...previous, loading: true, error: null }))
    try {
      const options = await query.current(current)
      if (id !== sequence.current) {return null}
      setState({ options, loading: false, error: null })
      return options
    } catch (cause) {
      if (id !== sequence.current) {return null}
      setState({ options: null, loading: false, error: cause instanceof Error && cause.message ? cause.message : 'No se pudieron consultar las cajas disponibles' })
      return null
    }
  }, [])

  useEffect(() => {
    if (key === '') {
      sequence.current += 1
      setState({ options: null, loading: false, error: null })
      return undefined
    }
    setState(previous => ({ ...previous, loading: true }))
    const timer = setTimeout(() => { void reload() }, DEBOUNCE_MS)
    return () => { clearTimeout(timer) }
  }, [key, reload])

  return { ...state, reload }
}
