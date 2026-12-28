'use client'
import {
 newPurchaseRequestKey, type SupplierPayment, useSupplierInvoices, useSupplierPaymentMutations 
} from 'npm-pkg-hook'
import {
 AmountInput, AwesomeModal, Button, getCurrencySymbol, NumberFormat, Text 
} from 'pkg-components'
import {
 type FormEvent, useRef, useState 
} from 'react'

import styles from '../styles.module.css'
import { amountText } from '../expenses/amount-text'
import { advanceApplications,parseMoney } from './advance-applications'
import { decimalText } from './allocation'

const UNCERTAIN_MESSAGE = 'No se pudo confirmar la aplicación. Los valores quedan bloqueados: reintenta (se envía la misma aplicación con la misma clave y no se duplica) o cierra y verifica en el historial.'

export const ApplyAdvanceDialog = ({ payment, onClose }: { payment: SupplierPayment, onClose: () => void }) => {
  const invoices = useSupplierInvoices({ thirdPartyId: payment.thirdPartyId, onlyOpen: true, limit: 200 })
  const { applySupplierAdvance, saving } = useSupplierPaymentMutations()
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  /** Intento sin respuesta definitiva: se reenvían las mismas aplicaciones con la misma clave y se bloquea la edición. */
  const [pending, setPending] = useState<{ key: string, applications: Array<{ invoiceId: string, amount: string }> } | null>(null)
  const submitting = useRef(false)
  const applications = advanceApplications(Object.fromEntries(Object.entries(values).map(([id, value]) => [id, decimalText(value)])), invoices.items, payment.unapplied)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving || submitting.current) {return}
    const attempt = pending ?? (applications && applications.length > 0 ? { key: newPurchaseRequestKey(), applications } : null)
    if (!attempt) {return}
    submitting.current = true
    setError('')
    try {
      const result = await applySupplierAdvance(payment.id, attempt.applications, attempt.key)
      if (!result) { setPending(attempt); setError(UNCERTAIN_MESSAGE); return }
      setPending(null)
      // Reintento de un intento incierto rechazado: el primero pudo haberse registrado (carrera en el servidor).
      if (!result.success) {setError(`${result.message ?? 'No se pudo aplicar el anticipo'}${pending ? ' La aplicación anterior pudo haberse registrado: verifica en el historial antes de aplicar de nuevo.' : ''}`); return}
      onClose()
    } catch { setPending(attempt); setError(UNCERTAIN_MESSAGE) } finally { submitting.current = false }
  }
  return <AwesomeModal show header footer={false} onHide={() => { if (!saving) {onClose()} }} size={styles.dialog} customHeight='auto' padding={0} title={`Aplicar anticipo · Pago #${payment.number}`}>
    <form onSubmit={submit} className={styles.dialogBody}>
      <Text>{payment.supplierName}</Text><Text>Anticipo disponible: <NumberFormat value={payment.unapplied} /></Text>
      <Text color='gray-dark' size='sm'>Distribuye el anticipo entre las facturas del mismo proveedor. Esta operación no vuelve a retirar dinero.</Text>
      {invoices.loading && <p role='status'>Cargando facturas…</p>}
      {invoices.errorMessage && <p role='alert'>{invoices.errorMessage}</p>}
      <fieldset disabled={saving || invoices.loading || pending !== null} className={styles.history}>
        {invoices.items.map(invoice => <div className={styles.field} key={invoice.id}><span>Factura #{invoice.number} · saldo <NumberFormat value={invoice.balance} /></span><AmountInput allowDecimals allowNegativeValue={false} aria-label={`Aplicar a factura ${invoice.number}`} decimalsLimit={2} density='compact' disabled={saving || pending !== null} name={`advance-${invoice.id}`} onValueChange={(value: string | number | undefined) => setValues(current => ({ ...current, [invoice.id]: amountText(value) }))} prefix={getCurrencySymbol()} value={values[invoice.id] ?? ''} /></div>)}
      </fieldset>
      {!invoices.loading && !invoices.errorMessage && invoices.items.length === 0 && <p>No hay facturas pendientes para este proveedor.</p>}
      {applications === null && <p role='alert'>Revisa los valores: no pueden superar el saldo de la factura ni el anticipo disponible.</p>}
      {applications && <Text>Total a aplicar: <NumberFormat value={applications.reduce((sum, item) => sum + (parseMoney(item.amount) ?? BigInt(0)), BigInt(0))} /></Text>}
      {error && <p role='alert' className={styles.error}>{error}</p>}
      <div className={styles.actionsRow}><Button type='button' disabled={saving} onClick={onClose}>Cancelar</Button><Button primary type='submit' disabled={saving || (pending === null && (invoices.loading || !applications?.length))}>{pending ? 'Reintentar' : 'Aplicar anticipo'}</Button></div>
    </form>
  </AwesomeModal>
}
