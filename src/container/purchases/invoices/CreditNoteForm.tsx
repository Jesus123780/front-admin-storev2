'use client'

import {
 newPurchaseRequestKey, type SupplierInvoice, useSupplierCreditMutations 
} from 'npm-pkg-hook'
import { Button, Text } from 'pkg-components'
import {
 useContext, useRef, useState 
} from 'react'

import { Context } from '../../../context/Context'
import styles from '../styles.module.css'

/** Nota crédito del proveedor sobre la factura: devolver unidades o registrar una rebaja de precio. */
export const CreditNoteForm = ({ invoice, onDone }: { invoice: SupplierInvoice, onDone: () => void }) => {
  const { sendNotification } = useContext(Context)
  const { registerSupplierCreditNote, saving } = useSupplierCreditMutations()
  const requestKey = useRef(newPurchaseRequestKey())
  const [docNumber, setDocNumber] = useState('')
  const [issueDate, setIssueDate] = useState('')
  const [reason, setReason] = useState('')
  const [values, setValues] = useState<Record<string, { qty: string, base: string }>>({})

  const lines = invoice.lines
    .map(line => ({ invoiceLineId: line.id, qty: Number.parseInt(values[line.id]?.qty || '0', 10), base: (values[line.id]?.base ?? '').trim() || null }))
    .filter(line => line.qty > 0 || line.base)

  const submit = async () => {
    const result = await registerSupplierCreditNote(requestKey.current, { invoiceId: invoice.id, docNumber: docNumber.trim(), issueDate, reason: reason.trim(), lines })
    sendNotification({
      title: result?.success ? 'Nota crédito registrada' : 'No se pudo registrar',
      description: result?.success ? `Total acreditado ${result.creditNote?.total ?? ''}` : (result?.message ?? 'Error inesperado'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    if (result?.success) { requestKey.current = newPurchaseRequestKey(); onDone() }
  }

  return (
    <div className={styles.dialogBody}>
      <Text as='h4' size='md' weight='bold'>Nota crédito del proveedor</Text>
      <div className={styles.grid}>
        <label className={styles.field}><span>Número de la nota*</span><input maxLength={30} onChange={event => setDocNumber(event.target.value)} value={docNumber} /></label>
        <label className={styles.field}><span>Fecha*</span><input onChange={event => setIssueDate(event.target.value)} type='date' value={issueDate} /></label>
        <label className={styles.field}><span>Motivo*</span><input maxLength={300} onChange={event => setReason(event.target.value)} value={reason} /></label>
      </div>
      <table className={styles.table}>
        <thead><tr><th>Producto</th><th>Facturado</th><th>Unidades a devolver</th><th>Valor sin impuesto (vacío = precio × unidades)</th></tr></thead>
        <tbody>
          {invoice.lines.map(line => (
            <tr key={line.id}>
              <td>{line.unitName}</td>
              <td>{line.qty}</td>
              <td><input aria-label={`Unidades a devolver de ${line.unitName ?? ''}`} min={0} onChange={event => setValues(current => ({ ...current, [line.id]: { qty: event.target.value, base: current[line.id]?.base ?? '' } }))} type='number' value={values[line.id]?.qty ?? ''} /></td>
              <td><input aria-label={`Valor acreditado de ${line.unitName ?? ''}`} inputMode='decimal' onChange={event => setValues(current => ({ ...current, [line.id]: { qty: current[line.id]?.qty ?? '', base: event.target.value.replace(',', '.') } }))} value={values[line.id]?.base ?? ''} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <Text color='gray-dark' size='sm'>Con unidades: salen del inventario al costo facturado. Solo valor (0 unidades): rebaja de precio; el menor costo se reparte entre lo que queda y lo ya vendido.</Text>
      <Button disabled={saving || !docNumber.trim() || !issueDate || !reason.trim() || lines.length === 0} onClick={() => { void submit() }}>Registrar nota crédito</Button>
    </div>
  )
}
