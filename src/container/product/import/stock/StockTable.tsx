'use client'

import type { ProductImportDocument, ProductImportRow } from 'npm-pkg-hook'
import {
  CheckboxCube, formatNumber, Section, StatusTag, Table, TableCell, type TableTitleColumn, Text
} from 'pkg-components'
import { useMemo } from 'react'

import { DESTINATION_OPTIONS } from '../../../purchases/invoices/register/invoice-draft'
import {
  AdjustReasonField, CompactSelect, isExistingRow, Money, type Option, percentText, type SaveRow
} from '../shared'
import {
  ENTRY_OPTIONS, INVOICE_ISSUES, isEntryMode, needsInvoice, QUANTITY_OPTIONS, rowStatus, uniqueIssues
} from './model'
import stock from './stock.module.css'

const TAX_FIELD = 'taxCode'
const COST_BASIS_OPTIONS: Option[] = [{ value: 'NO', label: 'Costo antes de IVA' }, { value: 'SI', label: 'Costo con IVA incluido' }]
const PURCHASE_DESTINATION_OPTIONS: Option[] = DESTINATION_OPTIONS.map(option => ({ value: option.value, label: `${option.label} · ${option.hint}` }))

/**
 * D-01: impuesto de la línea de COMPRA (lo que factura el proveedor), base del costo y destinación. Mismos códigos y
 * destinaciones que la factura manual; no se derivan del impuesto de venta. Vacío = no declarado: la compra espera.
 */
const PurchaseTaxFields = ({ row, disabled, taxOptions, onSave }: { row: ProductImportRow, disabled: boolean, taxOptions: Option[], onSave: SaveRow }) => (
  <>
    <span className={stock.cellControl}>
      <CompactSelect floatingList
        disabled={disabled}
        label={`IVA de compra, fila ${row.rowNumber}`}
        options={taxOptions}
        placeholder='IVA de compra'
        value={row.purchaseTaxCode ?? ''}
        onChange={value => { void onSave({ id: row.id, purchaseTaxCode: value }) }}
      />
    </span>
    <span className={stock.cellControl}>
      <CompactSelect floatingList
        disabled={disabled}
        label={`Base del costo, fila ${row.rowNumber}`}
        options={COST_BASIS_OPTIONS}
        value={row.costIncludesTax ? 'SI' : 'NO'}
        onChange={value => { void onSave({ id: row.id, costIncludesTax: value === 'SI' ? 'Sí' : 'No' }) }}
      />
    </span>
    <span className={stock.cellControl}>
      <CompactSelect floatingList
        disabled={disabled}
        label={`¿Este producto lo vendes con IVA?, fila ${row.rowNumber}`}
        options={PURCHASE_DESTINATION_OPTIONS}
        placeholder='¿Lo vendes con IVA?'
        value={row.purchaseDestination ?? ''}
        onChange={value => { if (value === 'TAXED' || value === 'EXEMPT' || value === 'EXCLUDED') {void onSave({ id: row.id, purchaseDestination: value })} }}
      />
    </span>
  </>
)

interface StockTableProps {
  rows: readonly ProductImportRow[]
  documents: readonly ProductImportDocument[]
  loading: boolean
  disabled: boolean
  canTax: boolean
  taxOptions: Option[]
  selected: ReadonlySet<string>
  selectionFull: boolean
  onToggle: (row: ProductImportRow, checked: boolean) => void
  onTogglePage: (checked: boolean) => void
  onSave: SaveRow
  onInvoice: (row: ProductImportRow) => void
}

const TaxCell = ({ row, canTax, disabled, taxOptions, onSave }: { row: ProductImportRow, canTax: boolean, disabled: boolean, taxOptions: Option[], onSave: SaveRow }) => {
  const profit = row.profit
  const issue = row.issues.find(item => item.field === TAX_FIELD)
  const applied = profit?.taxLabel ? `${profit.taxLabel}${profit.taxRate ? ` ${percentText(profit.taxRate)}` : ''}` : null
  const included = profit?.priceIncludesTax === null || profit?.priceIncludesTax === undefined ? null : profit.priceIncludesTax
  return (
    <span className={stock.cellStack}>
      <span className={applied ? stock.cellStrong : stock.cellMuted}>{applied ?? (issue ? 'Sin definir' : '—')}</span>
      {included !== null && <span className={stock.cellMeta}>{included ? 'Precio con impuesto incluido' : 'Precio sin impuesto'}</span>}
      {row.taxCode && <span className={stock.cellMeta}>Archivo: {row.taxCode}</span>}
      {issue && canTax && (
        <span className={stock.cellControl}>
          <CompactSelect floatingList disabled={disabled} label={`Impuesto, fila ${row.rowNumber}`} options={taxOptions} placeholder='Elegir impuesto' value='' onChange={value => { void onSave({ id: row.id, taxCode: value }) }} />
        </span>
      )}
      {issue && !canTax && <span className={stock.cellMeta}>Se usará el impuesto de la categoría o del comercio.</span>}
    </span>
  )
}

const EntryCell = ({ row, documents, disabled, taxOptions, onSave, onInvoice }: {
  row: ProductImportRow, documents: readonly ProductImportDocument[], disabled: boolean, taxOptions: Option[], onSave: SaveRow, onInvoice: (row: ProductImportRow) => void
}) => {
  const existing = isExistingRow(row)
  const document = documents.find(item => item.key === row.documentKey)
  return (
    <span className={stock.cellStack}>
      <span className={stock.cellControl}>
        <CompactSelect floatingList
          disabled={disabled}
          label={`Forma de entrada, fila ${row.rowNumber}`}
          options={ENTRY_OPTIONS}
          placeholder={row.stockMode === 'ADJUST' ? 'Baja de existencias' : 'Forma de entrada'}
          value={row.stockMode === 'ADJUST' ? '' : row.stockMode}
          onChange={value => { if (isEntryMode(value)) {void onSave({ id: row.id, stockMode: value })} }}
        />
      </span>
      {existing && row.stockMode !== 'NONE' && row.stockMode !== 'PURCHASE' && (
        <span className={stock.cellControl}>
          <CompactSelect floatingList
            disabled={disabled}
            label={`Cómo contar la cantidad, fila ${row.rowNumber}`}
            options={QUANTITY_OPTIONS}
            value={row.quantityMode}
            onChange={value => { void onSave({ id: row.id, quantityMode: value === 'SET' ? 'SET' : 'ADD' }) }}
          />
        </span>
      )}
      {row.stockMode === 'ADJUST' && <span className={stock.cellMeta}>Quedarán menos unidades de las que hay: es una baja.</span>}
      {(row.stockMode === 'ADJUST' || Boolean(row.adjustReason)) && <AdjustReasonField disabled={disabled} row={row} onSave={onSave} />}
      {row.stockMode === 'PURCHASE' && document && <span className={stock.cellMeta}>Factura {document.docPrefix ?? ''}{document.docNumber}</span>}
      {row.stockMode === 'PURCHASE' && <PurchaseTaxFields disabled={disabled} row={row} taxOptions={taxOptions} onSave={onSave} />}
      {row.stockMode === 'PURCHASE' && !document && needsInvoice(row) && (
        <button className={stock.linkButton} disabled={disabled} type='button' onClick={() => onInvoice(row)}>Completar factura</button>
      )}
    </span>
  )
}

/** Entrada de mercancía e impuestos de la página actual. Paginada en el servidor. */
export const StockTable = ({
  rows, documents, loading, disabled, canTax, taxOptions, selected, selectionFull, onToggle, onTogglePage, onSave, onInvoice
}: StockTableProps) => {
  const selectable = rows.filter(row => row.action !== 'SKIP')
  const pageChecked = selectable.length > 0 && selectable.every(row => selected.has(row.id))
  const titles = useMemo<TableTitleColumn[]>(() => [
    {
      id: 'select', key: 'select', name: '', width: '44px', minWidth: 44, maxWidth: 44, resizable: false, draggable: false,
      render: () => (
        <CheckboxCube
          checked={pageChecked}
          disabled={disabled || selectable.length === 0}
          id='stock-select-page'
          label={<span className={stock.srOnly}>Seleccionar los productos de esta página</span>}
          size='sm'
          onChange={event => onTogglePage(event.target.checked)}
        />
      )
    },
    { id: 'product', key: 'product', name: 'Producto', width: '1.8fr', minWidth: 190 },
    { id: 'quantity', key: 'quantity', name: 'Cantidad', width: '.6fr', minWidth: 76, justify: 'flex-end' },
    { id: 'cost', key: 'cost', name: 'Costo unitario', width: '.8fr', minWidth: 100, justify: 'flex-end' },
    { id: 'supplier', key: 'supplier', name: 'Proveedor', width: '1fr', minWidth: 116 },
    { id: 'entry', key: 'entry', name: 'Forma de entrada', width: '1.7fr', minWidth: 252 },
    { id: 'tax', key: 'tax', name: 'Impuesto', width: '1.2fr', minWidth: 180 },
    { id: 'status', key: 'status', name: 'Estado', width: '.9fr', minWidth: 132 }
  ], [disabled, onTogglePage, pageChecked, selectable.length])

  return (
    <div aria-busy={loading} className={stock.tableWrap}>
      <Table
        className={stock.table}
        data={[...rows]}
        enableColumnFormatting={false}
        loading={loading && rows.length === 0}
        renderBody={(data: ProductImportRow[], columns: TableTitleColumn[]) => data.map((row, index) => {
          const status = rowStatus(row)
          const skipped = status.key === 'skipped'
          const issues = uniqueIssues(row.issues, issue => issue.field === TAX_FIELD || INVOICE_ISSUES.has(issue.code))
          const existing = isExistingRow(row)
          return (
            <Section className={`${stock.row} ${skipped ? stock.rowSkipped : ''} ${selected.has(row.id) ? stock.rowSelected : ''}`} columnWidth={columns} key={row.id}>
              <TableCell className={stock.cell} col={0} row={index}>
                {!skipped && (
                  <CheckboxCube
                    checked={selected.has(row.id)}
                    disabled={disabled || (selectionFull && !selected.has(row.id))}
                    id={`stock-select-${row.id}`}
                    label={<span className={stock.srOnly}>Seleccionar {row.name ?? `fila ${row.rowNumber}`}</span>}
                    size='sm'
                    onChange={event => onToggle(row, event.target.checked)}
                  />
                )}
              </TableCell>
              <TableCell className={stock.cell} col={1} row={index}>
                <span className={stock.cellStack}>
                  <span className={stock.productName} title={row.name ?? undefined}>{row.name ?? 'Sin nombre'}</span>
                  <span className={stock.cellMeta}>Fila {row.rowNumber}{row.category ? ` · ${row.category}` : ''}{existing ? ' · Ya existe' : ''}</span>
                  {issues.length > 0 && (
                    <ul className={stock.issues}>
                      {issues.map(issue => <li data-level={issue.level} key={`${issue.code}-${issue.field ?? ''}`}>{issue.message}</li>)}
                    </ul>
                  )}
                </span>
              </TableCell>
              <TableCell className={stock.cell} col={2} row={index}>
                <span className={`${stock.cellStack} ${stock.numeric}`}>
                  <span className={stock.cellStrong}>{row.quantity === null ? '—' : formatNumber(row.quantity)}</span>
                  {existing && row.currentStock !== null && (
                    <span className={stock.cellMeta}>Hay {formatNumber(row.currentStock)}{row.resultingStock !== null ? ` → ${formatNumber(row.resultingStock)}` : ''}</span>
                  )}
                </span>
              </TableCell>
              <TableCell className={stock.cell} col={3} row={index}>
                <span className={`${stock.cellStack} ${stock.numeric}`}><Money value={row.unitCost} /></span>
              </TableCell>
              <TableCell className={stock.cell} col={4} row={index}>
                <span className={row.supplier ? stock.ellipsis : stock.cellMuted} title={row.supplier ?? undefined}>{row.supplier ?? 'Sin proveedor'}</span>
              </TableCell>
              <TableCell className={stock.cell} col={5} row={index}>
                {skipped ? <Text color='gray-dark' size='sm'>No se importará.</Text> : <EntryCell disabled={disabled} documents={documents} row={row} taxOptions={taxOptions} onInvoice={onInvoice} onSave={onSave} />}
              </TableCell>
              <TableCell className={stock.cell} col={6} row={index}>
                {skipped ? <span className={stock.cellMuted}>—</span> : <TaxCell canTax={canTax} disabled={disabled} row={row} taxOptions={taxOptions} onSave={onSave} />}
              </TableCell>
              <TableCell className={stock.cell} col={7} row={index}>
                <StatusTag label={status.label} size='sm' tone={status.tone} />
              </TableCell>
            </Section>
          )
        })}
        titles={titles}
      />
    </div>
  )
}
