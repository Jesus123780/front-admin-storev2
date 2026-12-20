'use client'

import { useSupplierInvoices } from 'npm-pkg-hook'
import { Skeleton } from 'pkg-components'

import { dueLabel, money } from '../format'
import styles from '../payables.module.css'
import { ErrorState } from './SectionState'

const PREVIEW_LIMIT = 8

/** Facturas abiertas que componen el saldo de un proveedor; solo consulta cuando la fila está expandida. */
export const SupplierInvoicesPreview = ({ id, thirdPartyId, expenseCount }: { id: string, thirdPartyId: string, expenseCount: number }) => {
  const invoices = useSupplierInvoices({ thirdPartyId, onlyOpen: true, sortBy: 'dueDate', sortDir: 'ASC', limit: PREVIEW_LIMIT })
  const items = invoices.items.filter(invoice => invoice.thirdPartyId === thirdPartyId)
  return (
    <div className={styles.expansion} id={id}>
      {invoices.errorMessage && <ErrorState message={invoices.errorMessage} onRetry={() => { void invoices.refetch() }} retrying={invoices.loading} />}
      {!invoices.errorMessage && invoices.loading && items.length === 0 && (
        <div aria-busy='true' aria-label='Cargando facturas del proveedor' role='status'>
          <Skeleton height={12} numberObject={3} margin='8px 0' width='100%' />
        </div>
      )}
      {!invoices.errorMessage && items.length > 0 && (
        <table className={styles.miniTable}>
          <caption className={styles.srOnly}>Facturas con saldo del proveedor</caption>
          <thead>
            <tr><th scope='col'>Factura</th><th scope='col'>Documento</th><th scope='col'>Vencimiento</th><th className={styles.num} scope='col'>Total</th><th className={styles.num} scope='col'>Saldo</th></tr>
          </thead>
          <tbody>
            {items.map(invoice => {
              const due = dueLabel(invoice.dueDate)
              return (
                <tr key={invoice.id}>
                  <td>#{invoice.number}</td>
                  <td>{[invoice.docPrefix, invoice.docNumber].filter(Boolean).join('-') || '—'}</td>
                  <td><span className={styles.tabular}>{invoice.dueDate}</span> <span className={due.late ? styles.amountLate : styles.meta}>· {due.text}</span></td>
                  <td className={styles.num}>{money(invoice.total)}</td>
                  <td className={`${styles.num} ${styles.amountStrong}`}>{money(invoice.balance)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {!invoices.errorMessage && !invoices.loading && items.length === 0 && <p className={styles.notice}>No hay facturas de proveedor con saldo.</p>}
      <div className={styles.expansionFoot}>
        <span>{invoices.total > items.length ? `Mostrando las ${items.length} más próximas a vencer de ${invoices.total}.` : ''}</span>
        {expenseCount > 0 && <span>Incluye {expenseCount} gasto(s) a crédito: se pagan desde Compras › Gastos.</span>}
      </div>
    </div>
  )
}
