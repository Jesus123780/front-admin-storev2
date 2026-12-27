'use client'

import { useApolloClient } from '@apollo/client'
import { refreshFinancialViews, useDateFormat } from 'npm-pkg-hook'
import { useEffect } from 'react'

const DAY_MS = 86_400_000
/** Margen para que el servidor ya esté en el día nuevo. */
const MARGIN_MS = 2_000

/** Milisegundos que faltan para la medianoche del comercio. */
export const msToMidnight = (now: Date, timeZone?: string): number => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timeZone || 'America/Bogota', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(now)
  const part = (type: string) => Number(parts.find(item => item.type === type)?.value ?? 0)
  return DAY_MS - ((part('hour') * 60 + part('minute')) * 60 + part('second')) * 1000 - now.getMilliseconds()
}

const dayOf = (now: Date, timeZone?: string): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: timeZone || 'America/Bogota', dateStyle: 'short' }).format(now)

/**
 * Ventas y ganancia «de hoy» en una app que queda abierta de un día para otro: al cambiar el día del comercio se releen
 * las cifras financieras visibles. Sin esto seguirían mostrando las de ayer hasta la primera venta. Al volver a la app también se
 * revisa la fecha: con el equipo suspendido el temporizador se atrasa.
 */
export const FinancialDayRollover = () => {
  const client = useApolloClient()
  const { settings } = useDateFormat()
  const timeZone = settings?.timezone

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    let day = dayOf(new Date(), timeZone)
    const check = () => {
      clearTimeout(timer)
      const today = dayOf(new Date(), timeZone)
      if (today !== day) { day = today; void refreshFinancialViews(client as unknown as Parameters<typeof refreshFinancialViews>[0]) }
      timer = setTimeout(check, msToMidnight(new Date(), timeZone) + MARGIN_MS)
    }
    const onVisible = () => { if (document.visibilityState === 'visible') { check() } }
    check()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [client, timeZone])

  return null
}
