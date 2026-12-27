'use client'

import {
  DEDUCT_REASON_LABEL, type SupplierInvoiceLine, useMobile
} from 'npm-pkg-hook'
import {
  Button, formatNumber, Icon, NumberFormat, Section, Table, TableCell, type TableTitleColumn, Text, Tooltip
} from 'pkg-components'
import { useId, useState } from 'react'

import { UnitCardsProvider, UnitIdentity } from '@/components/UnitIdentity'

import { money, toMinor } from '../invoice-format'
import styles from './invoice-detail.module.css'

const COLUMNS: TableTitleColumn[] = [
  { id: 'product', name: 'Producto', width: '1.9fr', minWidth: 210 },
  { id: 'quantity', name: 'Cantidad', width: '.7fr', minWidth: 88, justify: 'flex-end' },
  { id: 'price', name: 'Precio unitario', width: '1fr', minWidth: 124, justify: 'flex-end' },
  { id: 'tax', name: 'Impuesto', width: '.9fr', minWidth: 102, justify: 'flex-end' },
  { id: 'total', name: 'Total', width: '1fr', minWidth: 120, justify: 'flex-end' }
]
const COMPACT_COLUMNS: TableTitleColumn[] = [
  { ...COLUMNS[0], minWidth: 128, width: '1.5fr' },
  { ...COLUMNS[4], minWidth: 100 }
]
// Reserva espacio para importes con más de dos grupos de miles y centavos.
const WIDE_COLUMNS: TableTitleColumn[] = [
  { ...COLUMNS[0], minWidth: 200, width: '1.45fr' },
  { ...COLUMNS[1], minWidth: 84 },
  { ...COLUMNS[2], minWidth: 154, width: '1.3fr' },
  { ...COLUMNS[3], minWidth: 144, width: '1.25fr' },
  { ...COLUMNS[4], minWidth: 154, width: '1.3fr' }
]
const COMPACT_WIDE_COLUMNS: TableTitleColumn[] = [
  { ...COMPACT_COLUMNS[0], minWidth: 112 },
  { ...COMPACT_COLUMNS[1], minWidth: 152 }
]

const LineDetails = ({ line }: { line: SupplierInvoiceLine }) => (
  <dl className={styles.adjustments}>
    <div>
      <dt>Tratamiento del impuesto</dt>
      <dd>{DEDUCT_REASON_LABEL[line.deductReason] ?? line.deductReason}</dd>
    </div>
    <div>
      <dt>Ajuste de inventario</dt>
      <dd><NumberFormat value={line.costAdjustment} /></dd>
      <dd>Diferencia de costo de las unidades en existencia</dd>
    </div>
    <div>
      <dt>Ajuste del costo de ventas</dt>
      <dd><NumberFormat value={line.soldAdjustment} /></dd>
      <dd>Diferencia de costo de las unidades vendidas</dd>
    </div>
  </dl>
)

export const InvoiceProducts = ({ lines }: { lines: SupplierInvoiceLine[] }) => {
  const { isMobile } = useMobile()
  const id = useId()
  const units = lines.reduce((sum, line) => sum + line.qty, 0)
  const wide = lines.some(line => money(line.base).length > 14 || money(line.tax).length > 14)
  const columns = isMobile ? (wide ? COMPACT_WIDE_COLUMNS : COMPACT_COLUMNS) : (wide ? WIDE_COLUMNS : COLUMNS)
  const [expanded, setExpanded] = useState<string | null>(null)
  const rows = lines.flatMap(line => line.id === expanded
    ? [{ line, details: false }, { line, details: true }]
    : [{ line, details: false }])
  return (
    <section aria-label='Productos facturados' className={styles.products} data-wide={wide}>
      <div className={styles.productsTitle}>
        <Text as='h3' size='lg' weight='bold'>Productos facturados</Text>
        <Text color='gray-dark' size='sm'>
          {formatNumber(units)} {units === 1 ? 'unidad' : 'unidades'}
        </Text>
      </div>
      <UnitCardsProvider units={lines}>
        <Table
          className={styles.lines}
          data={rows}
          enableColumnDrag={false}
          enableColumnFormatting={false}
          enableColumnResize={false}
          renderBody={(visible: typeof rows, titles: TableTitleColumn[]) => visible.map(({ line, details }, index) => {
            const open = expanded === line.id
            const product = line.unitName || line.unitId
            const detailId = `${id}-line-${line.id}`
            if (details) {
              return (
                <Section columnWidth={titles} key={detailId}>
                  <TableCell className={styles.lineDetails} col={0} row={index}>
                    <div aria-label={`Ajustes de ${product}`} id={detailId} role='region'>
                      <LineDetails line={line} />
                    </div>
                  </TableCell>
                </Section>
              )
            }
            const base = toMinor(line.base)
            const tax = toMinor(line.tax)
            const total = base !== null && tax !== null ? base + tax : null
            return (
              <Section columnWidth={titles} key={line.id}>
                <TableCell className={styles.product} col={0} row={index}>
                  <Tooltip portal text='Tratamiento del impuesto y ajustes de costo'>
                    <Button
                      aria-controls={open ? detailId : undefined}
                      aria-expanded={open}
                      border='none'
                      className={styles.expand}
                      color='black'
                      onClick={() => setExpanded(open ? null : line.id)}
                      padding='0'
                      title={`Detalle contable de ${product}`}
                      type='button'
                    >
                      <span aria-hidden='true' className={styles.chevron}><Icon color='currentColor' icon='IconArrowBottom' size={16} /></span>
                    </Button>
                  </Tooltip>
                  {!isMobile && (
                    <UnitIdentity name={product} showSku unitId={line.unitId} unitType={line.unitType}>
                      <Text breakWord size='md' weight='bold'>{product}</Text>
                    </UnitIdentity>
                  )}
                  {/* En teléfono la columna no da para la miniatura sin partir el nombre. */}
                  {isMobile && <span className={styles.productName}>
                    <Text breakWord size='md' weight='bold'>{product}</Text>
                    {!wide && <Text color='gray-dark' size='sm'>{formatNumber(line.qty)} × <NumberFormat value={line.unitPrice} /></Text>}
                    {wide && <Text color='gray-dark' size='sm'>Cant. {formatNumber(line.qty)}</Text>}
                  </span>}
                </TableCell>
                {!isMobile && (
                  <>
                    <TableCell className={styles.numeric} col={1} row={index}>{formatNumber(line.qty)}</TableCell>
                    <TableCell className={styles.numeric} col={2} row={index}><NumberFormat value={line.unitPrice} /></TableCell>
                    <TableCell className={styles.numeric} col={3} row={index}><NumberFormat value={line.tax} /></TableCell>
                  </>
                )}
                <TableCell className={styles.numeric} col={titles.length - 1} row={index}>
                  <Text size={wide ? 'sm' : 'md'} weight='bold'><NumberFormat value={total} /></Text>
                  {isMobile && wide && <Text color='gray-dark' size='sm'>Precio unitario <NumberFormat value={line.unitPrice} /></Text>}
                  {isMobile && <Text color='gray-dark' size='sm'>Impuesto <NumberFormat value={line.tax} /></Text>}
                </TableCell>
              </Section>
            )
          })}
          reorderBodyChildren={false}
          titles={columns}
        />
      </UnitCardsProvider>
    </section>
  )
}
