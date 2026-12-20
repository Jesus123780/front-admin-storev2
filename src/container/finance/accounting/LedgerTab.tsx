'use client'
import { useAccountingAccounts, useGeneralLedger } from 'npm-pkg-hook'
import {
  AlertInfo, CounterAnimation, EmptyData, NewSelect, Section, Skeleton, StatusTag, Table, TableCell, type TableTitleColumn, Text,
  useDateFormatter
} from 'pkg-components'
import React from 'react'

import {
 ACCOUNT_TYPE_LABEL, calendarDay, formatMoney, moneyCounter 
} from './format'
import { MoneyAlertsNotice } from './MoneyAlertsNotice'
import styles from './styles.module.css'

type Movement = NonNullable<ReturnType<typeof useGeneralLedger>['data']>['generalLedger']['movements'][number]

const COLUMNS: TableTitleColumn[] = [
  { id: 'date', key: 'accountingDate', name: 'Fecha', width: '132px', minWidth: 120, maxWidth: 170, justify: 'flex-start', sortable: false },
  { id: 'number', key: 'number', name: 'Asiento', width: '96px', minWidth: 88, maxWidth: 120, justify: 'flex-start', sortable: false },
  { id: 'concept', key: 'description', name: 'Concepto', width: '1.6fr', minWidth: 220, maxWidth: 560, justify: 'flex-start', sortable: false },
  { id: 'debit', key: 'debit', name: 'Débito', width: '1fr', minWidth: 124, maxWidth: 200, justify: 'flex-end', sortable: false },
  { id: 'credit', key: 'credit', name: 'Crédito', width: '1fr', minWidth: 124, maxWidth: 200, justify: 'flex-end', sortable: false },
  { id: 'balance', key: 'balance', name: 'Saldo', width: '1fr', minWidth: 136, maxWidth: 220, justify: 'flex-end', sortable: false }
]

type AccountOption = { id: string, label: string }

/** General ledger (libro mayor) of one account, with opening and running balance. */
export function LedgerTab ({ range, accountId, onAccountChange }: {
  range: { from: string, to: string }
  accountId: string | null
  onAccountChange: (accountId: string | null) => void
}) {
  const accounts = useAccountingAccounts()
  const ledger = useGeneralLedger(accountId, range)
  const { formatDate } = useDateFormatter()
  const list = accounts.data?.accountingAccounts ?? []
  const options: AccountOption[] = list.map(item => ({ id: item.id, label: `${item.code} · ${item.name}` }))
  const account = list.find(item => item.id === accountId) ?? null
  const data = ledger.data?.generalLedger

  return (
    <section aria-labelledby='ledger-title' className={styles.panel}>
      <header className={styles.panelHead}>
        <div>
          <Text as='h2' id='ledger-title' size='lg' weight='bold'>Libro mayor</Text>
          <Text as='p' color='gray-dark' size='sm'>Movimientos de una cuenta con su saldo acumulado.</Text>
        </div>
        {account && (
          <span className={styles.headTags}>
            <StatusTag label={ACCOUNT_TYPE_LABEL[account.type] ?? account.type} size='sm' tone='submitted' />
            <StatusTag label={account.normalSide === 'DEBIT' ? 'Naturaleza débito' : 'Naturaleza crédito'} size='sm' tone='progress' />
          </span>
        )}
      </header>

      <div className={styles.accountPicker}>
        <NewSelect<AccountOption>
          autoSelectDefault={false}
          clearable
          disabled={accounts.loading && list.length === 0}
          emptyMessage='No hay cuentas con ese código o nombre.'
          getOptionLabel={option => option.label}
          getOptionValue={option => option.id}
          name='ledger-account'
          onValueChange={value => onAccountChange(value ? String(value) : null)}
          options={options}
          placeholder='Busca por código o nombre de la cuenta'
          title='Cuenta'
          value={accountId ?? ''}
        />
      </div>

      {!accountId
        ? (
          <div className={styles.emptyBox} role='status'>
            <EmptyData compact description='Elige una cuenta para ver sus movimientos y su saldo.' title='Selecciona una cuenta' variant='surprised' />
          </div>
          )
        : ledger.error
          ? <AlertInfo message={`No fue posible cargar el libro mayor. ${ledger.error.message}`} role='alert' type='error' />
          : !data
              ? <div aria-busy='true' aria-label='Cargando movimientos'><Skeleton height={56} numberObject={3} /></div>
              : (
                <>
                  <div className={styles.metrics}>
                    <div className={styles.tile}>
                      <Text as='p' color='gray-dark' size='sm'>Saldo inicial</Text>
                      <CounterAnimation {...moneyCounter(data.openingBalance)} />
                      <Text as='p' color='gray-dark' size='xs'>Antes del periodo</Text>
                    </div>
                    <div className={styles.tile}>
                      <Text as='p' color='gray-dark' size='sm'>Saldo final</Text>
                      <CounterAnimation {...moneyCounter(data.closingBalance)} />
                      <Text as='p' color='gray-dark' size='xs'>{`Al cierre del periodo · ${data.totalMovements} ${data.totalMovements === 1 ? 'movimiento' : 'movimientos'}`}</Text>
                    </div>
                  </div>
                  <MoneyAlertsNotice accountId={data.accountId} refreshKey={`${data.closingBalance}|${data.totalMovements}`} to={range.to} />
                  {data.totalMovements > data.movements.length && (
                    <AlertInfo
                      message={`Se muestran los primeros ${data.movements.length} de ${data.totalMovements} movimientos. El saldo final incluye todos; acorta el periodo para ver el resto.`}
                      role='status'
                      type='info'
                    />
                  )}
                  {data.movements.length === 0
                    ? (
                      <div className={styles.emptyBox} role='status'>
                        <EmptyData compact description='Cambia el periodo para consultar otros meses.' title='Esta cuenta no tiene movimientos en el periodo' variant='empty' />
                      </div>
                      )
                    : (
                      <Table
                        autoDetectColumnTypes={false}
                        checkbox={false}
                        columnStorageKey='accounting.ledger.columns.v1'
                        data={data.movements}
                        enableColumnFormatting={false}
                        enableColumnResize
                        header
                        multiColumnSort={false}
                        pointer={false}
                        renderBody={(rows: Movement[], titles: TableTitleColumn[], first: number) => rows.map((movement, index) => {
                          const date = calendarDay(movement.accountingDate)
                          const row = first + index
                          return (
                            <Section className={styles.row} columnWidth={titles} key={`${movement.entryId}-${index}`} padding='6px 0px'>
                              <TableCell col={0} row={row}><span className={styles.dateText}>{date ? formatDate(date) : movement.accountingDate}</span></TableCell>
                              <TableCell col={1} row={row}><span className={styles.code}>#{movement.number}</span></TableCell>
                              <TableCell col={2} row={row}><span className={styles.primaryText} title={movement.description}>{movement.description}</span></TableCell>
                              <TableCell col={3} row={row}>{movement.debit === '0.00' ? <span className={styles.blank}>—</span> : <span className={styles.amount}>{formatMoney(movement.debit)}</span>}</TableCell>
                              <TableCell col={4} row={row}>{movement.credit === '0.00' ? <span className={styles.blank}>—</span> : <span className={styles.amount}>{formatMoney(movement.credit)}</span>}</TableCell>
                              <TableCell col={5} row={row}><span className={styles.amountStrong}>{formatMoney(movement.balance)}</span></TableCell>
                            </Section>
                          )
                        })}
                        titles={COLUMNS}
                      />
                      )}
                </>
                )}
    </section>
  )
}
