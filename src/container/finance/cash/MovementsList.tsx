import {
 type CashMovement, getDateFormatter, useMobile 
} from 'npm-pkg-hook'
import {
 ActivityTimeline, Button, formatCashMinor, Section, Table, TableCell, type TableTitleColumn 
} from 'pkg-components'

import { MOVEMENT_NAME, SUPPLIER_PAYMENT_CLASS } from './cash-format'
import styles from './cash-management.layout.module.css'
import { canReverseMovement, documentPlaceOf } from './movement-document'

// La secuencia de caja se conserva: no se ordena ni pagina localmente.
const COLUMNS: TableTitleColumn[] = [
  { id: 'sequence', name: 'N.º', key: 'sequence', width: '64px', sortable: false, arrow: false },
  { id: 'movement', name: 'Movimiento', key: 'type', width: '2fr', minWidth: 190, sortable: false, arrow: false },
  { id: 'reference', name: 'Soporte', key: 'reference', width: '1fr', minWidth: 130, sortable: false, arrow: false },
  { id: 'amount', name: 'Importe', key: 'amountMinor', width: '150px', justify: 'flex-end', sortable: false, arrow: false },
  { id: 'correction', name: 'Corrección', width: '130px', sortable: false, arrow: false }
]

interface MovementsListProps {
  rows: CashMovement[]
  loading: boolean
  busy: boolean
  canReverse: boolean
  onReverse: (id: string) => void
}

const signed = (row: CashMovement) => `${row.direction === 'OUT' ? '− ' : '+ '}${formatCashMinor(row.amountMinor)}`

/** Movimientos del turno: tabla en pantallas amplias y línea de tiempo en teléfonos y tabletas. */
export const MovementsList = ({ rows, loading, busy, canReverse, onReverse }: MovementsListProps) => {
  const { isTablet } = useMobile()
  const correction = (row: CashMovement) => {
    if (canReverse && canReverseMovement(row)) {
      return <Button type='button' title={`Revertir el movimiento ${row.sequence}`} className={styles.linkButton} disabled={busy} aria-label={`Revertir el movimiento ${row.sequence}`} onClick={() => onReverse(row.id)}>Revertir</Button>
    }
    const place = documentPlaceOf(row)
    return place ? <small className={styles.mutedText}>{place}</small> : null
  }
  if (isTablet) {
    return (
      <ActivityTimeline
        label='Movimientos de caja' density='compact'
        items={rows.map(row => ({
          id: row.id,
          icon: row.direction === 'IN' ? 'IconArrowBottom' : 'IconArrowTop',
          tone: row.direction === 'IN' ? 'success' : 'expired',
          title: MOVEMENT_NAME[row.type] ?? row.type,
          meta: `N.º ${row.sequence} · ${getDateFormatter().formatDateTime(row.createdAt)} · ${row.reason}${row.reference ? ` · ${row.reference}` : ''}${row.accountingConcept ? ` · ${SUPPLIER_PAYMENT_CLASS[row.accountingConcept] ?? row.accountingConcept}` : ''}`,
          aside: signed(row),
          action: correction(row)
        }))}
      />
    )
  }
  return (
    <div aria-label='Movimientos de caja' className={styles.tableWrap} role='group'>
      <Table
        titles={COLUMNS} data={rows} loading={loading} autoDetectColumnTypes={false}
        enableColumnDrag={false} enableColumnFormatting={false} enableColumnResize={false}
        renderBody={(items: CashMovement[], titles) => items.map((row, index) => (
          <Section key={row.id} columnWidth={titles} className={styles.tableRow} padding='10px 8px'>
            <TableCell row={index} col={0}>{row.sequence}</TableCell>
            <TableCell row={index} col={1}>
              {MOVEMENT_NAME[row.type] ?? row.type}
              {row.accountingConcept && <small>{SUPPLIER_PAYMENT_CLASS[row.accountingConcept] ?? row.accountingConcept}</small>}
              <small>{getDateFormatter().formatDateTime(row.createdAt)} · {row.reason}</small>
            </TableCell>
            <TableCell row={index} col={2}>{row.reference ?? '—'}</TableCell>
            <TableCell row={index} col={3} className={styles.amountCell}>{signed(row)}</TableCell>
            <TableCell row={index} col={4}>{correction(row)}</TableCell>
          </Section>
        ))}
      />
    </div>
  )
}
