'use client'

import {
  DEDUCT_REASON_LABEL, SUPPLIER_DOC_KIND_LABEL, type SupplierInvoice, useSupplierInvoiceMutations, useSupplierInvoices
} from 'npm-pkg-hook'
import {
  AwesomeModal, Button, StatusTag, Text
} from 'pkg-components'
import { useContext, useState } from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { PurchaseTrend } from '../PurchaseTrend'
import styles from '../styles.module.css'
import { CreditNoteForm } from './CreditNoteForm'
import { InvoiceForm } from './InvoiceForm'

const money = (value: string) => `$ ${Number(value).toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

/** Facturas de proveedor: cuentas por pagar (2205) e IVA descontable. */
export const SupplierInvoicesView = () => {
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const [onlyOpen, setOnlyOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [detail, setDetail] = useState<SupplierInvoice | null>(null)
  const [reason, setReason] = useState('')
  const list = useSupplierInvoices({ onlyOpen })
  const { voidSupplierInvoice, saving } = useSupplierInvoiceMutations()

  const voidIt = async (invoice: SupplierInvoice) => {
    const result = await voidSupplierInvoice(invoice.id, reason)
    sendNotification({
      title: result?.success ? 'Factura anulada' : 'No se pudo anular',
      description: result?.success ? 'Se reversó el asiento y el ajuste de costo' : (result?.message ?? 'Error inesperado'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    if (result?.success) { setDetail(null); setReason('') }
  }

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <div>
          <Text as='h1' size='xl' weight='bold'>Facturas de proveedor</Text>
          <Text color='gray-dark'>Lo que debes a tus proveedores por la mercancía recibida.</Text>
        </div>
        {canOperation('registerSupplierInvoice') && <Button onClick={() => setCreating(true)} primary>Registrar factura</Button>}
      </header>

      {canOperation('purchaseTrend', 'QUERY') && <PurchaseTrend />}
      <div aria-label='Filtro' className={styles.tabs} role='tablist'>
        <button aria-selected={!onlyOpen} className={styles.tab} onClick={() => setOnlyOpen(false)} role='tab' type='button'>Todas</button>
        <button aria-selected={onlyOpen} className={styles.tab} onClick={() => setOnlyOpen(true)} role='tab' type='button'>Por pagar</button>
      </div>

      {list.errorMessage && <p className={styles.error} role='alert'>{list.errorMessage}</p>}

      <table className={styles.table}>
        <thead><tr><th>#</th><th>Proveedor</th><th>Documento</th><th>Emisión</th><th>Vence</th><th>Total</th><th>Saldo</th><th>Estado</th></tr></thead>
        <tbody>
          {list.items.map(invoice => (
            <tr className={styles.clickable} key={invoice.id} onClick={() => setDetail(invoice)}>
              <td>{invoice.number}</td>
              <td>{invoice.supplierName}</td>
              <td>{[invoice.docPrefix, invoice.docNumber].filter(Boolean).join('-')}</td>
              <td>{invoice.issueDate}</td>
              <td>{invoice.dueDate}</td>
              <td>{money(invoice.total)}</td>
              <td>{money(invoice.balance)}</td>
              <td><StatusTag label={invoice.status === 'POSTED' ? 'Registrada' : 'Anulada'} size='sm' tone={invoice.status === 'POSTED' ? 'progress' : 'failed'} /></td>
            </tr>
          ))}
          {!list.loading && list.items.length === 0 && <tr><td className={styles.empty} colSpan={8}>No hay facturas</td></tr>}
        </tbody>
      </table>

      <InvoiceForm onClose={() => setCreating(false)} show={creating} />

      <AwesomeModal btnCancel btnConfirm={false} cancel='Cerrar' customHeight='auto' header onHide={() => setDetail(null)} padding={0} show={detail !== null} size={styles.dialog} title={detail ? `Factura #${detail.number}` : ''}>
        {detail && (
          <div className={styles.dialogBody}>
            <Text>{detail.supplierName} · {SUPPLIER_DOC_KIND_LABEL[detail.docKind]} {[detail.docPrefix, detail.docNumber].filter(Boolean).join('-')} · vence {detail.dueDate}</Text>
            <Text color='gray-dark' size='sm'>Base {money(detail.subtotal)} · impuesto {money(detail.tax)} (descontable {money(detail.deductible)}, al costo {money(detail.nonRecoverable)}) · total {money(detail.total)} · saldo {money(detail.balance)}</Text>
            <table className={styles.table}>
              <thead><tr><th>Producto</th><th>Cant.</th><th>Precio</th><th>Impuesto</th><th>Tratamiento</th><th>Ajuste inventario</th><th>Ajuste costo de ventas</th></tr></thead>
              <tbody>
                {detail.lines.map(line => (
                  <tr key={line.id}>
                    <td>{line.unitName}</td><td>{line.qty}</td><td>{money(line.unitPrice)}</td><td>{money(line.tax)}</td>
                    <td>{DEDUCT_REASON_LABEL[line.deductReason] ?? line.deductReason}</td><td>{money(line.costAdjustment)}</td><td>{money(line.soldAdjustment)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {detail.voidReason && <Text color='gray-dark'>Anulada: {detail.voidReason}</Text>}
            {detail.credited !== '0.00' && <Text color='gray-dark'>Acreditado por notas crédito: {money(detail.credited)}</Text>}
            {detail.status === 'POSTED' && canOperation('registerSupplierCreditNote') && <CreditNoteForm invoice={detail} onDone={() => setDetail(null)} />}
            {detail.status === 'POSTED' && canOperation('voidSupplierInvoice') && (
              <div className={styles.actionsRow}>
                <input aria-label='Motivo de la anulación' className={styles.reason} maxLength={300} onChange={event => setReason(event.target.value)} placeholder='Motivo (solo si se registró por error)' value={reason} />
                <Button disabled={!reason.trim() || saving} onClick={() => { void voidIt(detail) }}>Anular factura</Button>
              </div>
            )}
          </div>
        )}
      </AwesomeModal>
    </section>
  )
}
