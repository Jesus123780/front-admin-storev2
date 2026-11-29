'use client'
import { useAccountingAccounts } from 'npm-pkg-hook'
import React from 'react'

import cash from '../cash/styles.module.css'
import { ACCOUNT_TYPE_LABEL, CONCEPT_LABEL } from './format'
import styles from './styles.module.css'

/** Chart of accounts and which business operations post to each account. */
export function AccountsTab ({ onOpenLedger }: { onOpenLedger: (accountId: string) => void }) {
  const query = useAccountingAccounts()
  const accounts = query.data?.accountingAccounts

  if (query.error) return <p className={cash.error} role='alert'>No fue posible cargar el plan de cuentas. {query.error.message}</p>
  if (!accounts) return <p className={styles.muted}>Cargando plan de cuentas…</p>

  return (
    <section className={cash.card} aria-labelledby='accounts-title'>
      <h2 id='accounts-title'>Plan de cuentas</h2>
      <p>
        Cada operación del comercio se registra en la cuenta asignada a su concepto. Las cuentas sin conceptos
        quedan disponibles para registros futuros.
      </p>
      <div className={cash.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope='col'>Código</th>
              <th scope='col'>Cuenta</th>
              <th scope='col'>Tipo</th>
              <th scope='col'>Naturaleza</th>
              <th scope='col'>Registra</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map(account => (
              <tr key={account.id}>
                <td className={styles.mono}>{account.code}</td>
                <td>
                  <button type='button' className={styles.link} onClick={() => onOpenLedger(account.id)}>{account.name}</button>
                  {!account.active && <span className={styles.badgeMuted}>Inactiva</span>}
                </td>
                <td>{ACCOUNT_TYPE_LABEL[account.type] ?? account.type}</td>
                <td>{account.normalSide === 'DEBIT' ? 'Débito' : 'Crédito'}</td>
                <td>{account.concepts.map(concept => CONCEPT_LABEL[concept] ?? concept).join(', ') || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
