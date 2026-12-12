'use client'

import {
  newPurchaseRequestKey, type SupplierInvoice, useCashSessions, useSupplierPaymentMutations, useThirdParties
} from 'npm-pkg-hook'
import { useSupplierInvoices } from 'npm-pkg-hook'
import {
  AwesomeModal, Button, InputHooks, Text
} from 'pkg-components'
import {
  type FormEvent, useContext, useEffect, useId, useRef, useState
} from 'react'

import { Context } from '../../../context/Context'
import styles from '../styles.module.css'

/** Pago a proveedor por banco o desde una caja abierta; lo no aplicado queda como anticipo. */
export const PayDialog = ({ show, onClose }: { show: boolean, onClose: () => void }) => {
  const formId = useId()
  const { sendNotification } = useContext(Context)
  const requestKey = useRef(newPurchaseRequestKey())
  const suppliers = useThirdParties({ role: 'SUPPLIER', limit: 200, skip: !show })
  const sessions = useCashSessions(show)
  const { paySupplier, saving } = useSupplierPaymentMutations()
  const [thirdPartyId, setThirdPartyId] = useState('')
  const invoices = useSupplierInvoices({ thirdPartyId: thirdPartyId || null, onlyOpen: true })
  const [method, setMethod] = useState<'BANK' | 'CASH'>('BANK')
  const [sessionId, setSessionId] = useState('')
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')
  const [applied, setApplied] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!show) {return}
    requestKey.current = newPurchaseRequestKey()
    setThirdPartyId(''); setMethod('BANK'); setSessionId(''); setAmount(''); setReference(''); setApplied({})
  }, [show])

  const open = (sessions.data?.getCashSessions ?? []).filter(session => session.status === 'OPEN')
  const openInvoices: SupplierInvoice[] = thirdPartyId ? invoices.items.filter(invoice => invoice.thirdPartyId === thirdPartyId) : []

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) {return}
    const applications = Object.entries(applied).filter(([, value]) => Number(value) > 0).map(([invoiceId, value]) => ({ invoiceId, amount: value }))
    const result = await paySupplier(requestKey.current, { thirdPartyId, method, amount, sessionId: method === 'CASH' ? sessionId : null, reference: reference || null, applications })
    sendNotification({
      title: result?.success ? 'Pago registrado' : 'No se pudo pagar',
      description: result?.success ? `Aplicado ${result.payment?.applied ?? ''} · anticipo ${result.payment?.unapplied ?? ''}` : (result?.message ?? 'Error inesperado'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    if (result?.success) {onClose()}
  }

  return (
    <AwesomeModal
      borderRadius='12px' btnCancel btnConfirm cancel='Cancelar' confirm='Registrar pago' customHeight='auto' header hideOnConfirm={false} padding={0}
      disabled={saving || !thirdPartyId || !amount || (method === 'CASH' && !sessionId)}
      onConfirm={() => { const form = document.getElementById(formId); if (form instanceof HTMLFormElement) {form.requestSubmit()} }}
      onHide={onClose} preventClose={saving} show={show} size={styles.dialog} title='Pagar a proveedor'
    >
      <form className={styles.dialogBody} id={formId} onSubmit={submit}>
        <div className={styles.grid}>
          <label className={styles.field}>
            <span>Proveedor*</span>
            <select disabled={suppliers.loading} onChange={event => { setThirdPartyId(event.target.value); setApplied({}) }} required value={thirdPartyId}>
              <option value=''>Selecciona…</option>
              {suppliers.items.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            <span>Medio*</span>
            <select onChange={event => setMethod(event.target.value as 'BANK' | 'CASH')} value={method}>
              <option value='BANK'>Transferencia / banco</option>
              <option value='CASH'>Efectivo de la caja</option>
            </select>
          </label>
          {method === 'CASH' && (
            <label className={styles.field}>
              <span>Caja abierta*</span>
              <select onChange={event => setSessionId(event.target.value)} required value={sessionId}>
                <option value=''>Selecciona…</option>
                {open.map(session => <option key={session.id} value={session.id}>{session.businessDate} · {session.id.slice(0, 8)}</option>)}
              </select>
            </label>
          )}
          <label className={styles.field}><span>Valor*</span><input inputMode='decimal' onChange={event => setAmount(event.target.value.replace(',', '.'))} required value={amount} /></label>
          <label className={styles.field}><span>Referencia / soporte</span><input maxLength={200} onChange={event => setReference(event.target.value)} value={reference} /></label>
        </div>
        {suppliers.errorMessage && <div className={styles.actionsRow}>
          <Text role='alert' color='error'>{suppliers.errorMessage}</Text>
          <Button type='button' onClick={() => { void suppliers.refetch() }}>Reintentar</Button>
        </div>}
        <Text as='h4' size='md' weight='bold'>Abonar a facturas</Text>
        <div className={styles.tableScroll}><table className={styles.table}>
          <thead><tr><th>Factura</th><th>Vence</th><th>Saldo</th><th>Abono</th></tr></thead>
          <tbody>
            {openInvoices.map(invoice => (
              <tr key={invoice.id}>
                <td>#{invoice.number} · {[invoice.docPrefix, invoice.docNumber].filter(Boolean).join('-')}</td>
                <td>{invoice.dueDate}</td>
                <td>{invoice.balance}</td>
                <td><InputHooks name={`payment-${invoice.id}`} aria-label={`Abono a la factura ${invoice.number}`} onChange={event => setApplied(current => ({ ...current, [invoice.id]: event.target.value.replace(',', '.') }))} value={applied[invoice.id] ?? ''} /></td>
              </tr>
            ))}
            {thirdPartyId && openInvoices.length === 0 && <tr><td className={styles.empty} colSpan={4}>Sin facturas por pagar: el pago queda como anticipo</td></tr>}
          </tbody>
        </table></div>
        <Text color='gray-dark' size='sm'>Lo que no abones a facturas queda como anticipo del proveedor. En efectivo, el dinero sale de la caja seleccionada (debe ser tuya y estar abierta).</Text>
      </form>
    </AwesomeModal>
  )
}
