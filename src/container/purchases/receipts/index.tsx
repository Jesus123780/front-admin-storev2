'use client'

import {
 type GoodsReceipt, newPurchaseRequestKey, useGoodsReceiptMutations, useGoodsReceipts, useSupplierCreditMutations
} from 'npm-pkg-hook'
import {
  AwesomeModal, Button, StatusTag, Text
} from 'pkg-components'
import { useContext, useState } from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import styles from '../styles.module.css'

const money = (value: string) => `$ ${Number(value).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

/** Recepciones de mercancía: entradas de inventario valoradas (Dr Inventario / Cr Recepciones por facturar). */
export const GoodsReceiptsView = () => {
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const [status, setStatus] = useState<'POSTED' | 'REVERSED' | null>(null)
  const [detail, setDetail] = useState<GoodsReceipt | null>(null)
  const [reason, setReason] = useState('')
  const list = useGoodsReceipts({ status })
  const { reverseGoodsReceipt, saving } = useGoodsReceiptMutations()
  const credit = useSupplierCreditMutations()
  const [returnQty, setReturnQty] = useState<Record<string, string>>({})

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
          <Text color='gray-dark'>Cada recepción sube el inventario y su costo. Se recibe desde una orden aprobada.</Text>
        </div>
      </header>

      <div aria-label='Estado' className={styles.tabs} role='tablist'>
        {([null, 'POSTED', 'REVERSED'] as const).map(value => (
          <button aria-selected={status === value} className={styles.tab} key={value ?? 'all'} onClick={() => setStatus(value)} role='tab' type='button'>
            {value === 'POSTED' ? 'Registradas' : value === 'REVERSED' ? 'Revertidas' : 'Todas'}
          </button>
        ))}
      </div>

      {list.errorMessage && <p className={styles.error} role='alert'>{list.errorMessage}</p>}

      <table className={styles.table}>
        <thead><tr><th>#</th><th>Proveedor</th><th>Fecha</th><th>Productos</th><th>Costo</th><th>Estado</th></tr></thead>
        <tbody>
          {list.items.map(receipt => (
            <tr className={styles.clickable} key={receipt.id} onClick={() => setDetail(receipt)}>
              <td>{receipt.number}</td>
              <td>{receipt.supplierName}</td>
              <td>{receipt.accountingDate}</td>
              <td>{receipt.lines.length}</td>
              <td>{money(receipt.cost)}</td>
              <td><StatusTag label={receipt.status === 'POSTED' ? 'Registrada' : 'Revertida'} size='sm' tone={receipt.status === 'POSTED' ? 'success' : 'failed'} /></td>
            </tr>
          ))}
          {!list.loading && list.items.length === 0 && <tr><td className={styles.empty} colSpan={6}>No hay recepciones</td></tr>}
        </tbody>
      </table>

      <AwesomeModal btnCancel btnConfirm={false} cancel='Cerrar' customHeight='auto' header onHide={() => setDetail(null)} padding={0} show={detail !== null} size={styles.dialog} title={detail ? `Recepción #${detail.number}` : ''}>
        {detail && (
          <div className={styles.dialogBody}>
            <Text>{detail.supplierName} · {detail.accountingDate} · {money(detail.cost)}</Text>
            <table className={styles.table}>
              <thead><tr><th>Producto</th><th>Cantidad</th><th>Costo unitario</th><th>Costo</th><th>Facturado</th><th>Devuelto</th><th>Lote / vence</th><th>Devolver (sin facturar)</th></tr></thead>
              <tbody>
                {detail.lines.map(line => (
                  <tr key={line.id}>
                    <td>{line.unitName}</td><td>{line.qty}</td><td>{money(line.unitCost)}</td><td>{money(line.cost)}</td>
                    <td>{line.qtyInvoiced}</td><td>{line.qtyReturned}</td><td>{[line.lotCode, line.expiresAt].filter(Boolean).join(' · ') || '—'}</td>
                    <td>
                      {detail.status === 'POSTED' && line.qty > line.qtyInvoiced + line.qtyReturned && canOperation('returnGoodsToSupplier') && (
                        <span className={styles.actionsRow}>
                          <input aria-label={`Unidades a devolver de ${line.unitName ?? ''}`} max={line.qty - line.qtyInvoiced - line.qtyReturned} min={1} onChange={event => setReturnQty(current => ({ ...current, [line.id]: event.target.value }))} type='number' value={returnQty[line.id] ?? ''} />
                          <Button disabled={!reason.trim() || !returnQty[line.id] || credit.saving} onClick={() => { void returnLine(line.id) }}>Devolver</Button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
