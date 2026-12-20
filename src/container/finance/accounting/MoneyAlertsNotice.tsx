import { gql, useQuery } from '@apollo/client'
import { AlertInfo } from 'pkg-components'
import React, { useEffect, useRef } from 'react'

import { formatMoney } from './format'

/** B-01: avisos de las cuentas de dinero. Consulta propia para no mezclar su caché con el libro mayor ni el balance. */
export const GET_MONEY_ALERTS = gql`
  query MoneyAlerts($to: String, $accountId: ID) {
    moneyAlerts(to: $to, accountId: $accountId) { code accountId accountCode balance }
  }
`

export interface MoneyAlert { code: 'BANK_OVERDRAWN' | 'PENDING_SETTLEMENT', accountId: string, accountCode: string, balance: string }

/** Texto de cada aviso: el banco negativo nunca se compensa con los fondos pendientes, ni estos se llaman saldo bancario. */
export function moneyAlertText (alert: MoneyAlert): { title: string, message: string } {
  if (alert.code === 'BANK_OVERDRAWN') {
    return {
      title: `Banco en negativo (${alert.accountCode})`,
      message: `La cuenta ${alert.accountCode} muestra ${formatMoney(alert.balance)}: hay pagos por banco registrados sin saldo inicial ni ingresos a esa cuenta. No es dinero disponible. La apertura bancaria está pendiente de decisión contable.`
    }
  }
  return {
    title: `Fondos pendientes de liquidación (${alert.accountCode})`,
    message: `${formatMoney(alert.balance)} en cobros con tarjeta, transferencia u otros medios aún no liquidados. No es saldo disponible en bancos.`
  }
}

/**
 * Muestra los avisos al corte `to`. `refreshKey` cambia cuando la vista que lo contiene recibe datos nuevos
 * (otra pestaña, otra sesión): entonces se vuelve a consultar.
 */
export function MoneyAlertsNotice ({ to, accountId, refreshKey }: { to: string, accountId?: string, refreshKey: string }) {
  const { data, refetch } = useQuery<{ moneyAlerts: MoneyAlert[] }>(GET_MONEY_ALERTS, {
    variables: { to, accountId: accountId ?? null },
    fetchPolicy: 'cache-and-network'
  })
  const seen = useRef(refreshKey)
  useEffect(() => {
    if (seen.current === refreshKey) {return}
    seen.current = refreshKey
    void refetch()
  }, [refreshKey, refetch])

  const alerts = data?.moneyAlerts ?? []
  if (alerts.length === 0) {return null}
  return (
    <div aria-label='Avisos de cuentas de dinero' role='group'>
      {alerts.map(alert => {
        const text = moneyAlertText(alert)
        return (
          <AlertInfo
            key={`${alert.code}-${alert.accountId}`}
            message={text.message}
            role='status'
            title={text.title}
            type={alert.code === 'BANK_OVERDRAWN' ? 'warning' : 'info'}
          />
        )
      })}
    </div>
  )
}
