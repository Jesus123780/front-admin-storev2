'use client'
import { useTrialBalance } from 'npm-pkg-hook'
import React from 'react'

import cash from '../cash/styles.module.css'
import {
 ACCOUNT_TYPE_LABEL, formatMoney, isZero 
} from './format'
import styles from './styles.module.css'

/** Trial balance: debits and credits per account, and whether the books balance. */
export function TrialBalanceTab ({ range, onOpenLedger }: { range: { from: string, to: string }, onOpenLedger: (accountId: string) => void }) {
  const query = useTrialBalance(range)
  const balance = query.data?.trialBalance

  if (query.error) {return <p className={cash.error} role='alert'>No fue posible cargar el balance. {query.error.message}</p>}
  if (!balance) {return <p className={styles.muted}>Cargando balance…</p>}

  return (
    <section className={cash.card} aria-labelledby='trial-title'>
      <div className={styles.cardHead}>
        <h2 id='trial-title'>Balance de comprobación</h2>
        {balance.balanced
          ? <span className={styles.badgeOk}>Cuadrado</span>
          : <span className={styles.badgeError} role='alert'>Descuadrado: revisa con soporte</span>}
      </div>
      {balance.rows.length === 0
        ? <p className={styles.empty}>No hay movimientos contables en este periodo.</p>
        : (
          <div className={cash.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope='col'>Cuenta</th>
                  <th scope='col'>Tipo</th>
                  <th scope='col' className={styles.num}>Débitos</th>
                  <th scope='col' className={styles.num}>Créditos</th>
                  <th scope='col' className={styles.num}>Saldo deudor</th>
                  <th scope='col' className={styles.num}>Saldo acreedor</th>
                </tr>
              </thead>
              <tbody>
                {balance.rows.map(row => (
                  <tr key={row.accountId}>
                    <td>
                      <button type='button' className={styles.link} onClick={() => onOpenLedger(row.accountId)}>
                        <span className={styles.mono}>{row.code}</span> {row.name}
                      </button>
                    </td>
                    <td>{ACCOUNT_TYPE_LABEL[row.type] ?? row.type}</td>
                    <td className={styles.num}>{formatMoney(row.debit)}</td>
                    <td className={styles.num}>{formatMoney(row.credit)}</td>
                    <td className={styles.num}>{isZero(row.debitBalance) ? '' : formatMoney(row.debitBalance)}</td>
                    <td className={styles.num}>{isZero(row.creditBalance) ? '' : formatMoney(row.creditBalance)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope='row' colSpan={2}>Totales</th>
                  <td className={styles.num}>{formatMoney(balance.totalDebit)}</td>
                  <td className={styles.num}>{formatMoney(balance.totalCredit)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>
          )}
    </section>
  )
}
