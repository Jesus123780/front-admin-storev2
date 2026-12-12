'use client'

import {
  type SupplierPayment, useSupplierPayables, useSupplierPaymentMutations, useSupplierPayments
} from 'npm-pkg-hook'
import {
  AwesomeModal, Button, StatusTag, Text
} from 'pkg-components'
import { useContext, useState } from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import styles from '../styles.module.css'
import { parseMoney } from './advance-applications'
import { ApplyAdvanceDialog } from './ApplyAdvanceDialog'
import { PayDialog } from './PayDialog'

const money = (value: string) => `$ ${Number(value).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

/** Cuentas por pagar: antigüedad por proveedor, conciliación con el diario y pagos. */
export const PayablesView = () => {
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const payables = useSupplierPayables()
  const payments = useSupplierPayments()
  const { voidSupplierPayment, saving } = useSupplierPaymentMutations()
  const [paying, setPaying] = useState(false)
  const [detail, setDetail] = useState<SupplierPayment | null>(null)
  const [applying, setApplying] = useState<SupplierPayment | null>(null)
  const [reason, setReason] = useState('')

  const voidIt = async (payment: SupplierPayment) => {
    const result = await voidSupplierPayment(payment.id, reason)
    sendNotification({ title: result?.success ? 'Pago anulado' : 'No se pudo anular', description: result?.success ? 'Se devolvió el saldo a las facturas' : (result?.message ?? 'Error inesperado'), backgroundColor: result?.success ? 'success' : 'error' })
    if (result?.success) { setDetail(null); setReason('') }
  }

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <Text as='h1' size='xl' weight='bold'>Cuentas por pagar</Text>
          <Text color='gray-dark'>Saldos por proveedor según vencimiento, conciliados con la contabilidad.</Text>
        </div>
        {canOperation('paySupplier') && <Button onClick={() => setPaying(true)} primary>Pagar a proveedor</Button>}
      </header>

      {payables.errorMessage && <p className={styles.error} role='alert'>{payables.errorMessage}</p>}
      <div className={styles.tableScroll}><table className={styles.table}>
        <thead><tr><th>Proveedor</th><th>Al día</th><th>1–30</th><th>31–60</th><th>61–90</th><th>+90</th><th>Total</th><th>Anticipos</th><th>Contabilidad</th></tr></thead>
        <tbody>
          {payables.items.map(row => (
            <tr key={row.thirdPartyId}>
              <td>{row.supplierName}</td><td>{money(row.current)}</td><td>{money(row.days1to30)}</td><td>{money(row.days31to60)}</td><td>{money(row.days61to90)}</td><td>{money(row.over90)}</td>
              <td>{money(row.openInvoices)}</td><td>{money(row.advances)}</td>
              <td><StatusTag label={row.reconciled ? 'Cuadra' : `Diferencia: 2205 ${money(row.ledgerPayable)} · 1330 ${money(row.ledgerAdvances)}`} size='sm' tone={row.reconciled ? 'success' : 'failed'} /></td>
            </tr>
          ))}
          {!payables.loading && payables.items.length === 0 && <tr><td className={styles.empty} colSpan={9}>No hay saldos con proveedores</td></tr>}
        </tbody>
      </table></div>

      <Text as='h2' size='lg' weight='bold'>Pagos</Text>
      <div className={styles.tableScroll}><table className={styles.table}>
        <thead><tr><th>#</th><th>Proveedor</th><th>Fecha</th><th>Medio</th><th>Valor</th><th>Anticipo</th><th>Estado</th></tr></thead>
        <tbody>
          {payments.items.map(payment => (
            <tr className={styles.clickable} key={payment.id} onClick={() => setDetail(payment)}>
              <td><button type='button' className={styles.link} onClick={event => { event.stopPropagation(); setDetail(payment) }}>#{payment.number}</button></td><td>{payment.supplierName}</td><td>{payment.accountingDate}</td><td>{payment.method === 'CASH' ? 'Efectivo' : 'Banco'}</td>
              <td>{money(payment.amount)}</td><td>{money(payment.unapplied)}</td>
              <td><StatusTag label={payment.status === 'POSTED' ? 'Registrado' : 'Anulado'} size='sm' tone={payment.status === 'POSTED' ? 'success' : 'failed'} /></td>
            </tr>
          ))}
          {!payments.loading && payments.items.length === 0 && <tr><td className={styles.empty} colSpan={7}>No hay pagos</td></tr>}
        </tbody>
      </table></div>

      {applying && <ApplyAdvanceDialog payment={applying} onClose={() => { setApplying(null); void payments.refetch(); void payables.refetch() }} />}
      <PayDialog onClose={() => setPaying(false)} show={paying} />

      <AwesomeModal btnCancel btnConfirm={false} cancel='Cerrar' customHeight='auto' header onHide={() => setDetail(null)} padding={0} show={detail !== null} size={styles.dialog} title={detail ? `Pago #${detail.number}` : ''}>
        {detail && (
          <div className={styles.dialogBody}>
            <Text>{detail.supplierName} · {money(detail.amount)} · {detail.reference ?? 'sin referencia'}</Text>
            <ul>{detail.applications.map(item => <li key={item.id}>Factura #{item.invoiceNumber}: {money(item.amount)} ({item.status === 'ACTIVE' ? 'vigente' : 'revertido'})</li>)}</ul>
            {detail.status === 'POSTED' && (parseMoney(detail.unapplied) ?? BigInt(0)) > BigInt(0) && canOperation('applySupplierAdvance') && <Button onClick={() => { setApplying(detail); setDetail(null) }}>Aplicar anticipo</Button>}
            {detail.voidReason && <Text color='gray-dark'>Anulado: {detail.voidReason}</Text>}
            {detail.status === 'POSTED' && canOperation('voidSupplierPayment') && (
              <div className={styles.actionsRow}>
                <input aria-label='Motivo de la anulación' className={styles.reason} maxLength={300} onChange={event => setReason(event.target.value)} placeholder='Motivo (en efectivo, el dinero vuelve a la caja)' value={reason} />
                <Button disabled={!reason.trim() || saving} onClick={() => { void voidIt(detail) }}>Anular pago</Button>
              </div>
            )}
          </div>
        )}
      </AwesomeModal>
    </section>
  )
}
