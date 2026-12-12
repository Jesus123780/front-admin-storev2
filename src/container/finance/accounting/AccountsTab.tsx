'use client'
import {
 type AccountingAccount, useAccountingAccounts, useUpdateAccountingMapping 
} from 'npm-pkg-hook'
import React, { useState } from 'react'

import cash from '../cash/styles.module.css'
import { ACCOUNT_TYPE_LABEL, CONCEPT_LABEL } from './format'
import styles from './styles.module.css'

/** Chart of accounts and which business operations post to each account. */
export function AccountsTab ({ onOpenLedger }: { onOpenLedger: (accountId: string) => void }) {
  const query = useAccountingAccounts()
  const accounts = query.data?.accountingAccounts

  if (query.error) {return <p className={cash.error} role='alert'>No fue posible cargar el plan de cuentas. {query.error.message}</p>}
  if (!accounts) {return <p className={styles.muted}>Cargando plan de cuentas…</p>}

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
      <MappingsTable accounts={accounts} />
    </section>
  )
}

/** H1: conceptos que el back no deja remapear (accounting-mappings PROTECTED_CONCEPTS). */
const PROTECTED_CONCEPTS = new Set([
  'TAX_PAYABLE_VAT', 'TAX_PAYABLE_INC', 'UNCLASSIFIED_CHARGES', 'TIPS_PAYABLE', 'THIRD_PARTY_PAYABLE',
  'COLLECTION_CASH', 'COLLECTION_CARD', 'COLLECTION_BANK_TRANSFER', 'COLLECTION_DIGITAL_WALLET', 'COLLECTION_OTHER',
  'SALES_RETURNS', 'CASH_ROUNDING', 'INVENTORY', 'TAX_RECEIVABLE_VAT', 'GOODS_RECEIVED_NOT_INVOICED',
  'WITHHOLDING_INCOME_PAYABLE', 'WITHHOLDING_VAT_PAYABLE', 'WITHHOLDING_ICA_PAYABLE'
])

/**
 * R7.10: concepto → cuenta editable. El cambio aplica solo a asientos futuros (el diario conserva la
 * cuenta usada) y solo admite cuentas activas del mismo tipo. El back exige propietario o finance.update.
 */
export function MappingsTable ({ accounts }: { accounts: AccountingAccount[] }) {
  const [update, { loading }] = useUpdateAccountingMapping()
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const rows = accounts.flatMap(account => account.concepts.map(concept => ({ concept, account })))
    .sort((a, b) => a.concept.localeCompare(b.concept))
  const save = async (concept: string) => {
    setMessage('')
    try {
      await update({ variables: { input: { concept, accountId: draft[concept], reason: reason.trim() } } })
      setDraft(prev => { const next = { ...prev }; delete next[concept]; return next })
      setMessage('Mapeo actualizado. Aplica a los asientos nuevos.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible actualizar el mapeo')
    }
  }
  return (
    <>
      <h3>Mapeos de conceptos</h3>
      <p className={styles.muted}>Cambiar la cuenta de un concepto no modifica asientos ya registrados.</p>
      <label>Motivo del cambio<input value={reason} onChange={e => setReason(e.target.value)} /></label>
      {message && <p role='status'>{message}</p>}
      <div className={cash.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope='col'>Concepto</th>
              <th scope='col'>Cuenta</th>
              <th scope='col'>Acción</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ concept, account }) => {
              const selected = draft[concept] ?? account.id
              return (
                <tr key={concept}>
                  <td>{CONCEPT_LABEL[concept] ?? concept}</td>
                  <td>
                    <select aria-label={`Cuenta de ${CONCEPT_LABEL[concept] ?? concept}`} disabled={PROTECTED_CONCEPTS.has(concept)} value={selected} onChange={e => setDraft(prev => ({ ...prev, [concept]: e.target.value }))}>
                      {accounts.filter(option => option.id === account.id || (!PROTECTED_CONCEPTS.has(concept) && option.type === account.type && option.active && option.concepts.length === 0)).map(option => (
                        <option key={option.id} value={option.id}>{option.code} · {option.name}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <button type='button' disabled={loading || selected === account.id || !reason.trim()} onClick={() => { void save(concept) }}>Guardar</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
