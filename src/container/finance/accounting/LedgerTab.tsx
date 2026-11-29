'use client'
import { useAccountingAccounts, useGeneralLedger } from 'npm-pkg-hook'
import React from 'react'

import cash from '../cash/styles.module.css'
import { formatMoney } from './format'
import styles from './styles.module.css'

/** General ledger (libro mayor) of one account, with opening and running balance. */
export function LedgerTab ({ range, accountId, onAccountChange }: {
  range: { from: string, to: string }
  accountId: string | null
  onAccountChange: (accountId: string | null) => void
}) {
  const accounts = useAccountingAccounts()
  const ledger = useGeneralLedger(accountId, range)
  const list = accounts.data?.accountingAccounts ?? []
  const data = ledger.data?.generalLedger

  return (
    <section className={cash.card} aria-labelledby='ledger-title'>
      <h2 id='ledger-title'>Libro mayor</h2>
      <label className={styles.select}>
        Cuenta
        <select
          id='ledger-account'
          value={accountId ?? ''}
          onChange={event => onAccountChange(event.target.value || null)}
          disabled={accounts.loading && list.length === 0}
        >
          <option value=''>Selecciona una cuenta…</option>
          {list.map(account => (
            <option key={account.id} value={account.id}>{account.code} · {account.name}</option>
          ))}
        </select>
      </label>

      {!accountId
        ? <p className={styles.empty}>Elige una cuenta para ver sus movimientos y su saldo.</p>
        : ledger.error
          ? <p className={cash.error} role='alert'>No fue posible cargar el libro mayor. {ledger.error.message}</p>
          : !data
              ? <p className={styles.muted}>Cargando movimientos…</p>
              : (
                <>
                  <div className={cash.metrics}>
                    <div><small>Saldo inicial</small><strong>{formatMoney(data.openingBalance)}</strong></div>
                    <div><small>Saldo final</small><strong>{formatMoney(data.closingBalance)}</strong></div>
                    <div><small>Naturaleza</small><strong>{data.normalSide === 'DEBIT' ? 'Débito' : 'Crédito'}</strong></div>
                  </div>
                  {data.movements.length === 0
                    ? <p className={styles.empty}>Esta cuenta no tiene movimientos en el periodo.</p>
                    : (
                      <div className={cash.tableWrap}>
                        <table className={styles.table}>
                          <thead>
                            <tr>
                              <th scope='col'>Fecha</th>
                              <th scope='col'>N.º</th>
                              <th scope='col'>Concepto</th>
                              <th scope='col' className={styles.num}>Débito</th>
                              <th scope='col' className={styles.num}>Crédito</th>
                              <th scope='col' className={styles.num}>Saldo</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.movements.map(movement => (
                              <tr key={movement.entryId}>
                                <td>{movement.accountingDate}</td>
                                <td className={styles.num}>{movement.number}</td>
                                <td>{movement.description}</td>
                                <td className={styles.num}>{movement.debit === '0.00' ? '' : formatMoney(movement.debit)}</td>
                                <td className={styles.num}>{movement.credit === '0.00' ? '' : formatMoney(movement.credit)}</td>
                                <td className={styles.num}>{formatMoney(movement.balance)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      )}
                </>
                )}
    </section>
  )
}
