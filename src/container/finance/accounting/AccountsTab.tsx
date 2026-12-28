'use client'
import {
  type AccountingAccount, useAccountingAccounts, useUpdateAccountingMapping
} from 'npm-pkg-hook'
import {
  AlertInfo, Button, InputHooks, Section, Skeleton, StatusTag, Table, TableCell, type TableTitleColumn, Text
} from 'pkg-components'
import React, { useState } from 'react'

import { ACCOUNT_TYPE_LABEL, CONCEPT_LABEL } from './format'
import styles from './styles.module.css'

const ACCOUNT_COLUMNS: TableTitleColumn[] = [
  { id: 'code', key: 'code', name: 'Código', width: '104px', minWidth: 96, maxWidth: 140, justify: 'flex-start', sortable: false },
  { id: 'name', key: 'name', name: 'Cuenta', width: '1.4fr', minWidth: 220, maxWidth: 460, justify: 'flex-start', sortable: false },
  { id: 'type', key: 'type', name: 'Tipo', width: '120px', minWidth: 104, maxWidth: 160, justify: 'flex-start', sortable: false },
  { id: 'side', key: 'normalSide', name: 'Naturaleza', width: '120px', minWidth: 104, maxWidth: 160, justify: 'flex-start', sortable: false },
  { id: 'concepts', key: 'concepts', name: 'Registra', width: '1.6fr', minWidth: 220, maxWidth: 560, justify: 'flex-start', sortable: false }
]

/** Chart of accounts and which business operations post to each account. */
export function AccountsTab ({ onOpenLedger }: { onOpenLedger: (accountId: string) => void }) {
  const query = useAccountingAccounts()
  const accounts = query.data?.accountingAccounts

  if (query.error) {return <AlertInfo message={`No fue posible cargar el plan de cuentas. ${query.error.message}`} role='alert' type='error' />}
  if (!accounts) {return <div aria-busy='true' aria-label='Cargando plan de cuentas' className={styles.panel}><Skeleton height={44} numberObject={5} /></div>}

  return (
    <section aria-labelledby='accounts-title' className={styles.panel}>
      <header className={styles.panelHead}>
        <div>
          <Text as='h2' id='accounts-title' size='lg' weight='bold'>Plan de cuentas</Text>
          <Text as='p' color='gray-dark' size='sm'>
            Cada operación se registra en la cuenta asignada a su concepto. Las cuentas sin conceptos quedan disponibles para registros futuros.
          </Text>
        </div>
        <Text as='span' color='gray-dark' size='sm'>{accounts.length} {accounts.length === 1 ? 'cuenta' : 'cuentas'}</Text>
      </header>
      <Table
        autoDetectColumnTypes={false}
        checkbox={false}
        columnStorageKey='accounting.accounts.columns.v1'
        data={accounts}
        enableColumnFormatting={false}
        enableColumnResize
        header
        multiColumnSort={false}
        pointer={false}
        renderBody={(rows: AccountingAccount[], titles: TableTitleColumn[], first: number) => rows.map((account, index) => (
          <Section className={styles.row} columnWidth={titles} key={account.id} padding='6px 0px'>
            <TableCell col={0} row={first + index}><span className={styles.code}>{account.code}</span></TableCell>
            <TableCell col={1} row={first + index}>
              <span className={styles.accountLine}>
                <button className={styles.accountLink} onClick={() => onOpenLedger(account.id)} title={`Ver libro mayor de ${account.name}`} type='button'>
                  <span className={styles.accountName}>{account.name}</span>
                </button>
                {!account.active && <StatusTag label='Inactiva' size='sm' tone='expired' />}
              </span>
            </TableCell>
            <TableCell col={2} row={first + index}><span className={styles.secondaryText}>{ACCOUNT_TYPE_LABEL[account.type] ?? account.type}</span></TableCell>
            <TableCell col={3} row={first + index}><span className={styles.secondaryText}>{account.normalSide === 'DEBIT' ? 'Débito' : 'Crédito'}</span></TableCell>
            <TableCell col={4} row={first + index}>
              {account.concepts.length === 0
                ? <span className={styles.blank}>Sin conceptos</span>
                : <span className={styles.chips}>{account.concepts.map(concept => <span className={styles.chip} key={concept}>{CONCEPT_LABEL[concept] ?? concept}</span>)}</span>}
            </TableCell>
          </Section>
        ))}
        titles={ACCOUNT_COLUMNS}
      />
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
  const save = async (concept: string, expectedAccountId: string) => {
    setMessage('')
    try {
      const result = await update({ variables: { input: { concept, accountId: draft[concept], reason: reason.trim(), expectedAccountId } } })
      // El cliente usa `errorPolicy: 'all'`: un rechazo llega resuelto, con `errors` y sin datos.
      if (result.errors?.length || !result.data) {throw new Error(result.errors?.[0]?.message || 'El servidor no confirmó el cambio. Revisa el mapeo antes de repetir.')}
      setDraft(prev => { const next = { ...prev }; delete next[concept]; return next })
      setMessage('Mapeo actualizado. Aplica a los asientos nuevos.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No fue posible actualizar el mapeo')
    }
  }
  return (
    <div className={styles.mappings}>
      <header className={styles.panelHead}>
        <div>
          <Text as='h3' size='md' weight='bold'>Mapeos de conceptos</Text>
          <Text as='p' color='gray-dark' size='sm'>Cambiar la cuenta de un concepto no modifica asientos ya registrados. Los conceptos conciliados no se pueden cambiar.</Text>
        </div>
      </header>
      <div className={styles.reason}>
        <InputHooks marginBottom='0' name='mapping-reason' onChange={event => setReason(event.target.value)} title='Motivo del cambio' value={reason} />
      </div>
      {message && <p className={styles.statusMessage} role='status'>{message}</p>}
      <div className={styles.tableScroll}>
        <table className={styles.mappingTable}>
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
                    <select aria-label={`Cuenta de ${CONCEPT_LABEL[concept] ?? concept}`} className={styles.nativeSelect} disabled={PROTECTED_CONCEPTS.has(concept)} value={selected} onChange={e => setDraft(prev => ({ ...prev, [concept]: e.target.value }))}>
                      {accounts.filter(option => option.id === account.id || (!PROTECTED_CONCEPTS.has(concept) && option.type === account.type && option.active && option.concepts.length === 0)).map(option => (
                        <option key={option.id} value={option.id}>{option.code} · {option.name}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {PROTECTED_CONCEPTS.has(concept)
                      ? <StatusTag label='Conciliado' size='sm' tone='expired' />
                      : <Button disabled={loading || selected === account.id || !reason.trim()} onClick={() => { void save(concept, account.id) }} type='button'>Guardar</Button>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
