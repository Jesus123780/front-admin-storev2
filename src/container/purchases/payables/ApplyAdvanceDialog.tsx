'use client'
import {
 newPurchaseRequestKey, type SupplierPayment, useSupplierInvoices, useSupplierPaymentMutations 
} from 'npm-pkg-hook'
import {
 AwesomeModal, Button, NumberFormat, Text 
} from 'pkg-components'
import {
 type FormEvent, useRef, useState 
} from 'react'

import styles from '../styles.module.css'
import { advanceApplications,parseMoney } from './advance-applications'

export const ApplyAdvanceDialog = ({ payment, onClose }: { payment: SupplierPayment, onClose: () => void }) => {
  const invoices = useSupplierInvoices({ thirdPartyId: payment.thirdPartyId, onlyOpen: true, limit: 200 })
  const { applySupplierAdvance, saving } = useSupplierPaymentMutations()
  const [values, setValues] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const attempt = useRef({ payload: '', key: newPurchaseRequestKey() })
  const applications = advanceApplications(values, invoices.items, payment.unapplied)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving || !applications || applications.length === 0) {return}
    const payload = JSON.stringify(applications)
    if (attempt.current.payload !== payload) {attempt.current = { payload, key: newPurchaseRequestKey() }}
    setError('')
    try {
      const result = await applySupplierAdvance(payment.id, applications, attempt.current.key)
      if (!result?.success) {setError(result?.message ?? 'No se pudo aplicar el anticipo'); return}
      onClose()
    } catch {setError('No se pudo confirmar. Puedes reintentar: la misma aplicación no se duplicará.')}
  }
  return <AwesomeModal show header footer={false} onHide={() => { if (!saving) {onClose()} }} size={styles.dialog} customHeight='auto' padding={0} title={`Aplicar anticipo · Pago #${payment.number}`}>
    <form onSubmit={submit} className={styles.dialogBody}>
      <Text>{payment.supplierName}</Text><Text>Anticipo disponible: <NumberFormat value={payment.unapplied} /></Text>
      <Text color='gray-dark' size='sm'>Distribuye el anticipo entre las facturas del mismo proveedor. Esta operación no vuelve a retirar dinero.</Text>
      {invoices.loading && <p role='status'>Cargando facturas…</p>}
      {invoices.errorMessage && <p role='alert'>{invoices.errorMessage}</p>}
      <fieldset disabled={saving || invoices.loading} className={styles.history}>
        {invoices.items.map(invoice => <label className={styles.field} key={invoice.id}><span>Factura #{invoice.number} · saldo <NumberFormat value={invoice.balance} /></span><input aria-label={`Aplicar a factura ${invoice.number}`} inputMode='decimal' value={values[invoice.id] ?? ''} onChange={event => setValues(current => ({ ...current, [invoice.id]: event.target.value.replace(',', '.') }))} /></label>)}
      </fieldset>
      {!invoices.loading && !invoices.errorMessage && invoices.items.length === 0 && <p>No hay facturas pendientes para este proveedor.</p>}
      {applications === null && <p role='alert'>Revisa los valores: no pueden superar el saldo de la factura ni el anticipo disponible.</p>}
      {applications && <Text>Total a aplicar: <NumberFormat value={applications.reduce((sum, item) => sum + (parseMoney(item.amount) ?? BigInt(0)), BigInt(0))} /></Text>}
      {error && <p role='alert' className={styles.error}>{error}</p>}
      <div className={styles.actionsRow}><Button type='button' disabled={saving} onClick={onClose}>Cancelar</Button><Button primary type='submit' disabled={saving || invoices.loading || !applications?.length}>Aplicar anticipo</Button></div>
    </form>
  </AwesomeModal>
}
