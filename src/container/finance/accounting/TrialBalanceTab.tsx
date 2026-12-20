'use client'
import { useTrialBalance } from 'npm-pkg-hook'
import {
  AlertInfo, CounterAnimation, EmptyData, Section, Skeleton, StatusTag, Table, TableCell, type TableTitleColumn, Text
} from 'pkg-components'
import React from 'react'

import {
  ACCOUNT_TYPE_LABEL, formatMoney, isZero, moneyCounter,
subtractExact
} from './format'
import { MoneyAlertsNotice } from './MoneyAlertsNotice'
import styles from './styles.module.css'

type TrialRow = NonNullable<ReturnType<typeof useTrialBalance>['data']>['trialBalance']['rows'][number]

const COLUMNS: TableTitleColumn[] = [
  { id: 'account', key: 'name', name: 'Cuenta', width: '1.8fr', minWidth: 240, maxWidth: 520, justify: 'flex-start', sortable: false },
  { id: 'type', key: 'type', name: 'Tipo', width: '120px', minWidth: 104, maxWidth: 160, justify: 'flex-start', sortable: false },
  { id: 'debit', key: 'debit', name: 'Débitos', width: '1fr', minWidth: 128, maxWidth: 220, justify: 'flex-end', sortable: false },
  { id: 'credit', key: 'credit', name: 'Créditos', width: '1fr', minWidth: 128, maxWidth: 220, justify: 'flex-end', sortable: false },
  { id: 'debitBalance', key: 'debitBalance', name: 'Saldo deudor', width: '1fr', minWidth: 136, maxWidth: 220, justify: 'flex-end', sortable: false },
  { id: 'creditBalance', key: 'creditBalance', name: 'Saldo acreedor', width: '1fr', minWidth: 136, maxWidth: 220, justify: 'flex-end', sortable: false }
]

const Blank = () => <span aria-label='Sin saldo' className={styles.blank}>—</span>

/** Trial balance: debits and credits per account, and whether the books balance. */
export function TrialBalanceTab ({ range, onOpenLedger }: { range: { from: string, to: string }, onOpenLedger: (accountId: string) => void }) {
  const query = useTrialBalance(range)
  const balance = query.data?.trialBalance

  if (query.error) {return <AlertInfo message={`No fue posible cargar el balance. ${query.error.message}`} role='alert' type='error' />}
  if (!balance) {return <div aria-busy='true' aria-label='Cargando balance' className={styles.panel}><Skeleton height={56} numberObject={4} /></div>}

  // La diferencia se calcula sobre el texto exacto: nunca se muestra un cero inventado si no lo es.
  const difference = subtractExact(balance.totalDebit, balance.totalCredit)

  return (
    <section aria-labelledby='trial-title' className={styles.panel}>
      <header className={styles.panelHead}>
        <div>
          <Text as='h2' id='trial-title' size='lg' weight='bold'>Balance de comprobación</Text>
          <Text as='p' color='gray-dark' size='sm'>Selecciona una cuenta para ver su libro mayor.</Text>
        </div>
        <StatusTag label={balance.balanced ? 'Cuadrado' : 'Descuadrado'} size='md' tone={balance.balanced ? 'success' : 'failed'} />
      </header>

      {!balance.balanced && (
        <AlertInfo
          message='Los débitos y los créditos del periodo no son iguales. No registres operaciones para compensarlo: revisa con soporte.'
          role='alert'
          title='Los libros están descuadrados'
          type='error'
        />
      )}

      <MoneyAlertsNotice refreshKey={`${balance.totalDebit}|${balance.totalCredit}`} to={range.to} />

      <div className={styles.metrics}>
        <div className={styles.tile}>
          <Text as='p' color='gray-dark' size='sm'>Total débitos</Text>
          <CounterAnimation {...moneyCounter(balance.totalDebit)} />
        </div>
        <div className={styles.tile}>
          <Text as='p' color='gray-dark' size='sm'>Total créditos</Text>
          <CounterAnimation {...moneyCounter(balance.totalCredit)} />
        </div>
        <div className={styles.tile}>
          <Text as='p' color='gray-dark' size='sm'>Diferencia</Text>
          <CounterAnimation {...moneyCounter(difference)} />
          <Text as='p' color='gray-dark' size='xs'>{balance.balanced ? 'Débitos y créditos coinciden' : 'Debe ser cero'}</Text>
        </div>
      </div>

      {balance.rows.length === 0
        ? (
          <div className={styles.emptyBox} role='status'>
            <EmptyData compact description='Cambia el periodo para consultar otros meses.' title='No hay movimientos contables en este periodo' variant='empty' />
          </div>
          )
        : (
          <>
            <Table
              autoDetectColumnTypes={false}
              checkbox={false}
              columnStorageKey='accounting.trial.columns.v1'
              data={balance.rows}
              enableColumnFormatting={false}
              enableColumnResize
              header
              multiColumnSort={false}
              pointer={false}
              renderBody={(rows: TrialRow[], titles: TableTitleColumn[], first: number) => rows.map((row, index) => (
                <Section className={styles.row} columnWidth={titles} key={row.accountId} padding='6px 0px'>
                  <TableCell col={0} row={first + index}>
                    <button className={styles.accountLink} onClick={() => onOpenLedger(row.accountId)} title={`Ver libro mayor de ${row.name}`} type='button'>
                      <span className={styles.code}>{row.code}</span>
                      <span className={styles.accountName}>{row.name}</span>
                    </button>
                  </TableCell>
                  <TableCell col={1} row={first + index}>
                    <span className={styles.secondaryText}>{ACCOUNT_TYPE_LABEL[row.type] ?? row.type}</span>
                  </TableCell>
                  <TableCell col={2} row={first + index}><span className={styles.amount}>{formatMoney(row.debit)}</span></TableCell>
                  <TableCell col={3} row={first + index}><span className={styles.amount}>{formatMoney(row.credit)}</span></TableCell>
                  <TableCell col={4} row={first + index}>
                    {isZero(row.debitBalance) ? <Blank /> : <span className={styles.amountStrong}>{formatMoney(row.debitBalance)}</span>}
                  </TableCell>
                  <TableCell col={5} row={first + index}>
                    {isZero(row.creditBalance) ? <Blank /> : <span className={styles.amountStrong}>{formatMoney(row.creditBalance)}</span>}
                  </TableCell>
                </Section>
              ))}
              titles={COLUMNS}
            />
            <dl aria-label='Totales del periodo' className={styles.totals}>
              <div><dt>Total débitos</dt><dd>{formatMoney(balance.totalDebit)}</dd></div>
              <div><dt>Total créditos</dt><dd>{formatMoney(balance.totalCredit)}</dd></div>
            </dl>
          </>
          )}
    </section>
  )
}
