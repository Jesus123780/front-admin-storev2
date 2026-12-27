import type { PurchaseOrder } from 'npm-pkg-hook'
import {
  formatNumber, Section, Table, TableCell, type TableTitleColumn, Text
} from 'pkg-components'

import { UnitCardsProvider, UnitIdentity } from '@/components/UnitIdentity'

import { money } from '../invoices/invoice-format'
import styles from '../styles.module.css'
import { awaitingGoods } from './order-list'
import ui from './orders.module.css'

type Line = PurchaseOrder['lines'][number]

// Los mínimos, con el encabezado completo, suman menos de 790 px: desde ahí deja de apilarse (orders.module.css) y no debe haber desplazamiento.
const LINE_COLUMNS: TableTitleColumn[] = [
  { id: 'unitName', key: 'unitName', name: 'Producto', width: '1.5fr', minWidth: 160, maxWidth: 500, dataType: 'text' },
  { id: 'qtyOrdered', key: 'qtyOrdered', name: 'Pedido', width: '84px', minWidth: 72, maxWidth: 180, justify: 'center', dataType: 'number' },
  { id: 'qtyReceived', key: 'qtyReceived', name: 'Recibido', width: '84px', minWidth: 72, maxWidth: 180, justify: 'center', dataType: 'number' },
  { id: 'pending', name: 'Sin recibir', width: '84px', minWidth: 72, maxWidth: 180, justify: 'center', dataType: 'number' },
  { id: 'unitPrice', key: 'unitPrice', name: 'Costo unitario', width: '124px', minWidth: 110, maxWidth: 250, justify: 'flex-end', dataType: 'number' },
  { id: 'base', key: 'base', name: 'Subtotal', width: '124px', minWidth: 110, maxWidth: 250, justify: 'flex-end', dataType: 'number' },
  { id: 'tax', key: 'tax', name: 'Impuesto', width: '110px', minWidth: 96, maxWidth: 250, justify: 'flex-end', dataType: 'number' }
]

const lineCell = (id: TableTitleColumn['id'], line: Line, awaiting: boolean) => {
  switch (id) {
    case 'unitName': {
      const name = line.unitName || line.description || 'Artículo sin nombre'
      return <UnitIdentity name={name} showSku unitId={line.unitId} unitType={line.unitType}><Text weight='bold'>{name}</Text></UnitIdentity>
    }
    case 'qtyOrdered':
    case 'qtyReceived': return <span className={styles.numericValue}>{formatNumber(line[id])}</span>
    case 'pending': {
      const pending = Math.max(0, line.qtyOrdered - line.qtyReceived)
      return <span className={styles.numericValue} data-pending={awaiting && pending > 0}>{formatNumber(pending)}</span>
    }
    case 'unitPrice':
    case 'base':
    case 'tax': return <span className={styles.numericValue}>{money(line[id])}</span>
    default: return null
  }
}

export const OrderLines = ({ order, saving }: { order: PurchaseOrder, saving: boolean }) => (
  <div className={`${styles.tableContainer} ${ui.lines}`}>
    <Text weight='bold'>Productos de la orden</Text>
    <UnitCardsProvider units={order.lines}>
      <Table
        autoDetectColumnTypes={false}
        checkbox={false}
        columnStorageKey='purchase.order.lines.columns.v3'
        data={order.lines}
        enableColumnDrag={!saving}
        enableColumnFormatting={false}
        enableColumnResize={!saving}
        enableKeyboardNav
        header
        maxColumnWidth={600}
        minColumnWidth={72}
        multiColumnSort={false}
        pointer={false}
        renderBody={(rows: Line[], titles: TableTitleColumn[], first: number) => rows.map((line, index) => (
          <Section className={ui.lineRow} columnWidth={titles} key={line.id} odd>
            {titles.map((column, col) => (
              <TableCell
                className={`${styles.purchaseCell} ${ui.lineCell} ${column.id === 'unitName' ? ui.lineProduct : ''}`}
                col={col}
                key={column.id}
                row={first + index}
                style={{ justifyContent: column.justify ?? 'flex-start' }}
              >
                <span className={ui.lineLabel}>{column.name}</span>
                {lineCell(column.id, line, awaitingGoods(order.status))}
              </TableCell>
            ))}
          </Section>
        ))}
        reorderBodyChildren={false}
        titles={LINE_COLUMNS}
      />
    </UnitCardsProvider>
  </div>
)
