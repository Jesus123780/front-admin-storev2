'use client'

import { useRouter } from 'next/navigation'
import {
  type GoodsReceipt,
  newPurchaseRequestKey,
  useGoodsReceiptMutations,
  useGoodsReceipts,
  useSupplierCreditMutations
} from 'npm-pkg-hook'
import {
  AwesomeModal,
  Button,
  InputHooks,
  Section,
  StatusTag,
  Table,
  TableCell,
  type TableTitleColumn,
  Text
} from 'pkg-components'
import {
  useContext,
  useMemo,
  useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import styles from '../styles.module.css'

const money = (value: string) => `$ ${Number(value).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

const receiptColumns: TableTitleColumn[] = [
  { id: 'number', key: 'number', name: '#', width: '.55fr', minWidth: 76, justify: 'flex-start', sortable: true, dataType: 'number' },
  { id: 'supplier', key: 'supplier', name: 'Proveedor', width: '1.5fr', minWidth: 150, sortable: true },
  { id: 'date', key: 'date', name: 'Fecha', width: '1fr', minWidth: 125, sortable: true, dataType: 'date' },
  { id: 'products', key: 'products', name: 'Productos', width: '.7fr', minWidth: 100, justify: 'flex-end', sortable: true, dataType: 'number' },
  { id: 'cost', key: 'cost', name: 'Costo', width: '.9fr', minWidth: 120, justify: 'flex-end', sortable: true, dataType: 'number' },
  { id: 'status', key: 'status', name: 'Estado', width: '.8fr', minWidth: 110, sortable: true }
]

/** Recepciones de mercancía: entradas de inventario valoradas (Dr Inventario / Cr Recepciones por facturar). */
export const GoodsReceiptsView = () => {
  const router = useRouter()
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const [status, setStatus] = useState<'POSTED' | 'REVERSED' | null>(null)
  const [detail, setDetail] = useState<GoodsReceipt | null>(null)
  const [reason, setReason] = useState('')
  const list = useGoodsReceipts({ status })
  const { reverseGoodsReceipt, saving } = useGoodsReceiptMutations()
  const credit = useSupplierCreditMutations()
  const [returnQty, setReturnQty] = useState<Record<string, string>>({})
  const rows = useMemo(() => list.items.map(receipt => ({
    id: receipt.id,
    number: receipt.number,
    supplier: receipt.supplierName,
    date: receipt.accountingDate,
    products: receipt.lines.length,
    cost: Number(receipt.cost),
    status: receipt.status === 'POSTED' ? 'Registrada' : 'Revertida',
    receipt
  })), [list.items])

  const returnLine = async (lineId: string) => {
    const result = await credit.returnGoodsToSupplier(newPurchaseRequestKey(), lineId, Number.parseInt(returnQty[lineId] || '0', 10), reason)
    sendNotification({
      title: result?.success ? 'Devolución registrada' : 'No se pudo devolver',
      description: result?.success ? `Salió del inventario al costo de compra (${result.cost ?? ''})` : (result?.message ?? 'Error inesperado'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    if (result?.success) { setDetail(null); setReason(''); setReturnQty({}) }
  }

  const reverse = async (receipt: GoodsReceipt) => {
    const result = await reverseGoodsReceipt(receipt.id, reason)
    sendNotification({
      title: result?.success ? 'Recepción revertida' : 'No se pudo revertir',
      description: result?.success ? 'Se retiró el inventario y se reversó el asiento' : (result?.message ?? 'Error inesperado'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    if (result?.success) { setDetail(null); setReason('') }
  }

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <Text as='h1' size='xl' weight='bold'>Recepciones de mercancía</Text>
          <Text color='gray-dark'>Revisa las entradas de mercancía y factura las unidades pendientes.</Text>
        </div>
        {canOperation('purchaseOrders', 'QUERY') && <Button onClick={() => router.push('/purchases/orders')}>Ver órdenes de compra</Button>}
      </header>

      <div aria-label='Estado' className={styles.tabs} role='tablist'>
        {([null, 'POSTED', 'REVERSED'] as const).map(value => (
          <button aria-selected={status === value} className={styles.tab} key={value ?? 'all'} onClick={() => setStatus(value)} role='tab' type='button'>
            {value === 'POSTED' ? 'Registradas' : value === 'REVERSED' ? 'Revertidas' : 'Todas'}
          </button>
        ))}
      </div>

      {list.errorMessage && <p className={styles.error} role='alert'>{list.errorMessage}</p>}

      <Table
        titles={receiptColumns}
        data={rows}
        loading={list.loading}
        enableKeyboardNav
        enableColumnResize
        enableColumnDrag
        columnStorageKey='venty.purchases.receipts.table.v1'
        renderBody={(data: typeof rows, titles: TableTitleColumn[]) => data.map((row, rowIndex) => (
          <Section key={row.id} columnWidth={titles}>
            <TableCell row={rowIndex} col={0}>
              <button aria-label={`Abrir recepción ${row.number}`} className={styles.receiptLink} onClick={() => setDetail(row.receipt)} type='button'>#{row.number}</button>
            </TableCell>
            <TableCell row={rowIndex} col={1}>{row.supplier}</TableCell>
            <TableCell row={rowIndex} col={2}>{row.date}</TableCell>
            <TableCell row={rowIndex} col={3}><span className={styles.receiptNumber}>{row.products}</span></TableCell>
            <TableCell row={rowIndex} col={4}><span className={styles.receiptNumber}>{money(row.receipt.cost)}</span></TableCell>
            <TableCell row={rowIndex} col={5}>
              <StatusTag label={row.status} size='sm' tone={row.receipt.status === 'POSTED' ? 'success' : 'failed'} />
            </TableCell>
          </Section>
        ))}
      />
      {!list.loading && !list.errorMessage && rows.length === 0 && <Text color='gray-dark'>No hay recepciones para este estado.</Text>}

      <AwesomeModal btnCancel btnConfirm={false} cancel='Cerrar' customHeight='auto' header onHide={() => setDetail(null)} padding={0} show={detail !== null} size={styles.dialog} title={detail ? `Recepción #${detail.number}` : ''}>
        {detail && (
          <div className={styles.dialogBody}>
            <Text>{detail.supplierName} · {detail.accountingDate} · {money(detail.cost)}</Text>
            <div className={styles.tableScroll}><table className={styles.table}>
              <thead><tr><th>Producto</th><th>Cantidad</th><th>Costo unitario</th><th>Costo</th><th>Facturado</th><th>Devuelto</th><th>Lote / vence</th><th>Devolver (sin facturar)</th></tr></thead>
              <tbody>
                {detail.lines.map(line => (
                  <tr key={line.id}>
                    <td>{line.unitName}</td><td>{line.qty}</td><td>{money(line.unitCost)}</td><td>{money(line.cost)}</td>
                    <td>{line.qtyInvoiced}</td><td>{line.qtyReturned}</td><td>{[line.lotCode, line.expiresAt].filter(Boolean).join(' · ') || '—'}</td>
                    <td>
                      {detail.status === 'POSTED' && line.qty > line.qtyInvoiced + line.qtyReturned && canOperation('returnGoodsToSupplier') && (
                        <span className={styles.actionsRow}>
                          <InputHooks name={`return-${line.id}`} aria-label={`Unidades a devolver de ${line.unitName ?? ''}`} range={{ min: 1, max: line.qty - line.qtyInvoiced - line.qtyReturned }} step={1} onChange={event => setReturnQty(current => ({ ...current, [line.id]: event.target.value }))} type='number' value={returnQty[line.id] ?? ''} />
                          <Button disabled={!reason.trim() || !returnQty[line.id] || credit.saving} onClick={() => { void returnLine(line.id) }}>Devolver</Button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
            {detail.status === 'POSTED' && canOperation('registerSupplierInvoice') && detail.lines.some(line => line.qty > line.qtyInvoiced + line.qtyReturned) && (
              <div className={styles.actionsRow}>
                <Button primary onClick={() => {
                  const params = new URLSearchParams({ supplier: detail.thirdPartyId, receipt: detail.id })
                  router.push(`/purchases/invoices?${params}`)
                }}>Facturar recepción</Button>
              </div>
            )}
            {detail.reverseReason && <Text color='gray-dark'>Revertida: {detail.reverseReason}</Text>}
            {detail.status === 'POSTED' && canOperation('reverseGoodsReceipt') && (
              <div className={styles.actionsRow}>
                <input aria-label='Motivo del reverso' className={styles.reason} maxLength={300} onChange={event => setReason(event.target.value)} placeholder='Motivo (reverso por error o devolución por daño)' value={reason} />
                <Button disabled={!reason.trim() || saving} onClick={() => { void reverse(detail) }}>Revertir recepción</Button>
              </div>
            )}
          </div>
        )}
      </AwesomeModal>
    </section>
  )
}
