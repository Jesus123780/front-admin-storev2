'use client'
import { type JournalEntry, useJournalEntry } from 'npm-pkg-hook'
import {
  AwesomeModal, Button, Section, Skeleton, StatusTag, Table, TableCell, type TableTitleColumn, Text, useDateFormatter
} from 'pkg-components'
import React from 'react'

import {
  calendarDay, entryStatus, formatMoney, sourceLabel
} from './format'
import styles from './styles.module.css'

type Line = JournalEntry['lines'][number]

const LINE_COLUMNS: TableTitleColumn[] = [
  { id: 'account', key: 'accountName', name: 'Cuenta', width: '1.6fr', minWidth: 200, maxWidth: 480, justify: 'flex-start', sortable: false, resizable: false, draggable: false },
  { id: 'debit', key: 'debit', name: 'Débito', width: '1fr', minWidth: 112, maxWidth: 180, justify: 'flex-end', sortable: false, resizable: false, draggable: false },
  { id: 'credit', key: 'credit', name: 'Crédito', width: '1fr', minWidth: 112, maxWidth: 180, justify: 'flex-end', sortable: false, resizable: false, draggable: false }
]

/**
 * Entry detail in the contextual side panel. A reversal can jump to the entry
 * it reverses inside the same panel, without stacking a second panel.
 */
export function EntryDetail ({ entry, onClose }: { entry: JournalEntry | null, onClose: () => void }) {
  const [linkedId, setLinkedId] = React.useState<string | null>(null)
  const linked = useJournalEntry(linkedId, linkedId !== null)
  const shown = linkedId ? linked.data?.journalEntry ?? null : entry
  const { formatDate } = useDateFormatter()

  React.useEffect(() => { setLinkedId(null) }, [entry?.id])

  const date = shown ? calendarDay(shown.accountingDate) : null
  const status = shown ? entryStatus(shown) : null

  return (
    <AwesomeModal
      footer={false}
      onCancel={onClose}
      onHide={onClose}
      openLateral
      show={entry !== null}
      size='medium'
      title={shown ? `Asiento N.º ${shown.number}` : 'Asiento'}
    >
      {!shown
        ? <div aria-busy='true' aria-label='Cargando asiento' className={styles.detail}><Skeleton height={44} numberObject={4} /></div>
        : (
          <div className={styles.detail}>
            {linkedId && (
              <div>
                <Button onClick={() => setLinkedId(null)} type='button'>← Volver al asiento N.º {entry?.number}</Button>
              </div>
            )}
            <header className={styles.detailHead}>
              <div>
                <Text as='p' color='gray-dark' size='sm'>{sourceLabel(shown.sourceType)}</Text>
                <Text as='h3' size='lg' weight='bold'>{shown.description}</Text>
              </div>
              {status && <StatusTag label={status.label} size='md' tone={status.tone} />}
            </header>

            <dl className={styles.facts}>
              <div><dt>Fecha contable</dt><dd>{date ? formatDate(date) : shown.accountingDate}</dd></div>
              <div><dt>Registrado por</dt><dd>{shown.createdBy}</dd></div>
              <div className={styles.factWide}><dt>Referencia del documento</dt><dd className={styles.mono}>{shown.sourceId}</dd></div>
            </dl>

            <Table
              autoDetectColumnTypes={false}
              checkbox={false}
              data={shown.lines}
              enableColumnFormatting={false}
              header
              multiColumnSort={false}
              pointer={false}
              renderBody={(rows: Line[], titles: TableTitleColumn[], first: number) => rows.map((line, index) => (
                <Section className={styles.row} columnWidth={titles} key={line.lineNo} padding='6px 0px'>
                  <TableCell col={0} row={first + index}>
                    <span className={styles.cellStack}>
                      <span className={styles.accountLine}>
                        <span className={styles.code}>{line.accountCode}</span>
                        <span className={styles.accountName}>{line.accountName}</span>
                      </span>
                      {line.memo && <span className={styles.secondaryText}>{line.memo}</span>}
                    </span>
                  </TableCell>
                  <TableCell col={1} row={first + index}>{line.debit === '0.00' ? <span className={styles.blank}>—</span> : <span className={styles.amount}>{formatMoney(line.debit)}</span>}</TableCell>
                  <TableCell col={2} row={first + index}>{line.credit === '0.00' ? <span className={styles.blank}>—</span> : <span className={styles.amount}>{formatMoney(line.credit)}</span>}</TableCell>
                </Section>
              ))}
              titles={LINE_COLUMNS}
            />
            <dl aria-label='Totales del asiento' className={styles.totals}>
              <div><dt>Total débito</dt><dd>{formatMoney(shown.totalDebit)}</dd></div>
              <div><dt>Total crédito</dt><dd>{formatMoney(shown.totalCredit)}</dd></div>
            </dl>

            {(shown.reversalOf ?? shown.reversedBy) && (
              <div className={styles.linkedNote}>
                <Text as='p' size='sm'>{shown.reversalOf ? 'Este asiento revierte otro anterior.' : 'Este asiento fue revertido.'}</Text>
                <Button onClick={() => setLinkedId(shown.reversalOf ?? shown.reversedBy)} type='button'>
                  {shown.reversalOf ? 'Ver asiento original' : 'Ver reversión'}
                </Button>
              </div>
            )}
            <Text as='p' color='gray-dark' size='sm'>
              Los asientos no se editan ni se borran. Una corrección se registra como un asiento nuevo que revierte el anterior.
            </Text>
          </div>
          )}
    </AwesomeModal>
  )
}
