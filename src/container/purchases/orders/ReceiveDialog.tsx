'use client'

import {
 newPurchaseRequestKey, type PurchaseOrder, useGoodsReceiptMutations 
} from 'npm-pkg-hook'
import { AwesomeModal, Text } from 'pkg-components'
import {
  type FormEvent, useContext, useEffect, useId, useRef, useState
} from 'react'

import { Context } from '../../../context/Context'
import styles from '../styles.module.css'

interface ReceiveRow { lineId: string, unitId: string, unitType: 'PRODUCT' | 'EXTRA', name: string, pending: number, qty: number, unitCost: string, lotCode: string, expiresAt: string }

/** Recibir mercancía contra una orden aprobada: mueve inventario al costo indicado (provisional hasta la factura). */
export const ReceiveDialog = ({ order, onClose }: { order: PurchaseOrder | null, onClose: () => void }) => {
  const formId = useId()
  const { sendNotification } = useContext(Context)
  const { receiveGoods, saving } = useGoodsReceiptMutations()
  const requestKey = useRef(newPurchaseRequestKey())
  const [rows, setRows] = useState<ReceiveRow[]>([])
  const [notes, setNotes] = useState('')

  useEffect(() => {
    if (!order) {return}
    requestKey.current = newPurchaseRequestKey()
    setNotes('')
    setRows(order.lines.filter(line => line.qtyOrdered > line.qtyReceived).map(line => ({
      lineId: line.id, unitId: line.unitId, unitType: line.unitType, name: line.unitName ?? line.unitId,
      pending: line.qtyOrdered - line.qtyReceived, qty: line.qtyOrdered - line.qtyReceived, unitCost: line.unitPrice, lotCode: '', expiresAt: ''
    })))
  }, [order])

  const setRow = (index: number, patch: Partial<ReceiveRow>) => setRows(current => current.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  const selected = rows.filter(row => row.qty > 0)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!order || selected.length === 0) {return}
    const result = await receiveGoods(requestKey.current, {
      thirdPartyId: order.thirdPartyId, purchaseOrderId: order.id, notes: notes.trim() || null,
      lines: selected.map(row => ({ purchaseOrderLineId: row.lineId, unitType: row.unitType, unitId: row.unitId, qty: row.qty, unitCost: row.unitCost, lotCode: row.lotCode || null, expiresAt: row.expiresAt || null }))
    })
    sendNotification({
      title: result?.success ? 'Mercancía recibida' : 'No se pudo recibir',
      description: result?.success ? `Recepción #${result.receipt?.number ?? ''} registrada: el inventario ya está disponible` : (result?.message ?? 'Error inesperado'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    if (result?.success) {onClose()}
  }

  return (
    <AwesomeModal
      borderRadius='12px'
      btnCancel
      btnConfirm
      cancel='Cancelar'
      confirm='Registrar recepción'
      customHeight='auto'
      disabled={saving || selected.length === 0}
      header
      hideOnConfirm={false}
      onConfirm={() => { const form = document.getElementById(formId); if (form instanceof HTMLFormElement) {form.requestSubmit()} }}
      onHide={onClose}
      padding={0}
      show={order !== null}
      size={styles.dialog}
      title={order ? `Recibir orden #${order.number}` : ''}
    >
      <form className={styles.dialogBody} id={formId} onSubmit={submit}>
        <Text color='gray-dark' size='sm'>Indica lo que llegó. No se puede recibir más de lo pendiente. El costo queda provisional hasta registrar la factura del proveedor.</Text>
        <table className={styles.table}>
          <thead><tr><th>Producto</th><th>Pendiente</th><th>Recibido</th><th>Costo unitario</th><th>Lote</th><th>Vence</th></tr></thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.lineId}>
                <td>{row.name}</td>
                <td>{row.pending}</td>
                <td><input aria-label={`Recibido de ${row.name}`} max={row.pending} min={0} onChange={event => setRow(index, { qty: Math.min(row.pending, Math.max(0, Number.parseInt(event.target.value || '0', 10))) })} step={1} type='number' value={row.qty} /></td>
                <td><input aria-label={`Costo de ${row.name}`} inputMode='decimal' onChange={event => setRow(index, { unitCost: event.target.value.replace(',', '.') })} value={row.unitCost} /></td>
                <td><input aria-label={`Lote de ${row.name}`} maxLength={60} onChange={event => setRow(index, { lotCode: event.target.value })} value={row.lotCode} /></td>
                <td><input aria-label={`Vencimiento de ${row.name}`} onChange={event => setRow(index, { expiresAt: event.target.value })} type='date' value={row.expiresAt} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <label className={styles.field}>
          <span>Notas</span>
          <input maxLength={500} onChange={event => setNotes(event.target.value)} value={notes} />
        </label>
      </form>
    </AwesomeModal>
  )
}
