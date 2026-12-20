'use client'
import { type JournalEntry, useJournalEntries } from 'npm-pkg-hook'
import {
  AlertInfo, Button, EmptyData, Icon, Section, StatusTag, Table, TableCell, type TableTitleColumn, Text, Tooltip,
  useDateFormatter
} from 'pkg-components'
import React, { useState } from 'react'

import { EntryDetail } from './EntryDetail'
import {
  calendarDay, entryStatus, formatMoney, sourceLabel
} from './format'
import styles from './styles.module.css'

const COLUMNS: TableTitleColumn[] = [
  { id: 'number', key: 'number', name: 'N.º', width: '76px', minWidth: 72, maxWidth: 110, justify: 'flex-start', sortable: false },
  { id: 'date', key: 'accountingDate', name: 'Fecha', width: '116px', minWidth: 108, maxWidth: 160, justify: 'flex-start', sortable: false },
  { id: 'concept', key: 'description', name: 'Concepto', width: '1.6fr', minWidth: 200, maxWidth: 560, justify: 'flex-start', sortable: false },
  { id: 'source', key: 'sourceType', name: 'Origen', width: '1fr', minWidth: 150, maxWidth: 240, justify: 'flex-start', sortable: false },
  { id: 'debit', key: 'totalDebit', name: 'Débitos', width: '120px', minWidth: 112, maxWidth: 200, justify: 'flex-end', sortable: false },
  { id: 'credit', key: 'totalCredit', name: 'Créditos', width: '120px', minWidth: 112, maxWidth: 200, justify: 'flex-end', sortable: false },
  { id: 'status', key: 'status', name: 'Estado', width: '136px', minWidth: 128, maxWidth: 180, justify: 'flex-start', sortable: false },
  { id: 'actions', key: '', name: 'Ver', width: '64px', minWidth: 60, maxWidth: 96, justify: 'center', sortable: false, resizable: false, draggable: false }
]

/** Journal (libro diario): newest entries first, paginated by the backend. */
export function JournalTab ({ range }: { range: { from: string, to: string } }) {
  const journal = useJournalEntries(range)
  const { formatDate } = useDateFormatter()
  const [selected, setSelected] = useState<JournalEntry | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  if (journal.error) {
    return <AlertInfo message={`No fue posible cargar el libro diario. ${journal.error.message}`} role='alert' type='error' />
  }

  const loadMore = async () => {
    setLoadingMore(true)
    try { await journal.loadMore() } finally { setLoadingMore(false) }
  }
  const empty = !journal.loading && journal.entries.length === 0

  return (
    <section aria-labelledby='journal-title' className={styles.panel}>
      <header className={styles.panelHead}>
        <div>
          <Text as='h2' id='journal-title' size='lg' weight='bold'>Libro diario</Text>
          <Text as='p' color='gray-dark' size='sm'>Cada asiento cuadra por sí mismo: sus débitos y créditos son iguales.</Text>
        </div>
        {journal.entries.length > 0 && (
          <Text as='span' color='gray-dark' size='sm'>
            {journal.entries.length} {journal.entries.length === 1 ? 'asiento' : 'asientos'}{journal.hasMore ? ' cargados' : ''}
          </Text>
        )}
      </header>

      {empty
        ? (
          <div className={styles.emptyBox} role='status'>
            <EmptyData
              compact
              description='Aparecerán aquí cuando se registren ventas, compras, pagos o movimientos de caja.'
              title='No hay asientos en este periodo'
              variant='empty'
            />
          </div>
          )
        : (
          <Table
            autoDetectColumnTypes={false}
            checkbox={false}
            columnStorageKey='accounting.journal.columns.v2'
            data={journal.entries}
            enableColumnFormatting={false}
            enableColumnResize
            header
            loading={journal.loading && journal.entries.length === 0}
            multiColumnSort={false}
            pointer={false}
            renderBody={(rows: JournalEntry[], titles: TableTitleColumn[], first: number) => rows.map((entry, index) => {
              const row = first + index
              const status = entryStatus(entry)
              const date = calendarDay(entry.accountingDate)
              return (
                <Section className={styles.row} columnWidth={titles} key={entry.id} padding='6px 0px'>
                  <TableCell col={0} row={row}>
                    <button className={styles.entryNumber} onClick={() => setSelected(entry)} type='button'>
                      #{entry.number}
                    </button>
                  </TableCell>
                  <TableCell col={1} row={row}>
                    <span className={styles.dateText}>{date ? formatDate(date) : entry.accountingDate}</span>
                  </TableCell>
                  <TableCell col={2} row={row}>
                    <span className={styles.primaryText} title={entry.description}>{entry.description}</span>
                  </TableCell>
                  <TableCell col={3} row={row}>
                    <span className={styles.secondaryText}>{sourceLabel(entry.sourceType)}</span>
                  </TableCell>
                  <TableCell col={4} row={row}>
                    <span className={styles.amount}>{formatMoney(entry.totalDebit)}</span>
                  </TableCell>
                  <TableCell col={5} row={row}>
                    <span className={styles.amount}>{formatMoney(entry.totalCredit)}</span>
                  </TableCell>
                  <TableCell col={6} row={row}>
                    <StatusTag label={status.label} size='sm' tone={status.tone} />
                  </TableCell>
                  <TableCell col={7} row={row}>
                    <Tooltip portal position='top' text='Ver asiento'>
                      <span className={styles.actionSlot}>
                        <button aria-label={`Ver asiento ${entry.number}`} className={styles.actionButton} onClick={() => setSelected(entry)} type='button'>
                          <Icon color='currentColor' icon='IconShowEye' size={18} />
                        </button>
                      </span>
                    </Tooltip>
                  </TableCell>
                </Section>
              )
            })}
            titles={COLUMNS}
          />
          )}

      {journal.hasMore && journal.entries.length > 0 && (
        <div className={styles.more}>
          <Button disabled={loadingMore} loading={loadingMore} onClick={() => { void loadMore() }} type='button'>
            Cargar asientos anteriores
          </Button>
        </div>
      )}
      <EntryDetail entry={selected} onClose={() => setSelected(null)} />
    </section>
  )
}
