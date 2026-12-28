'use client'

import {
  newPurchaseRequestKey, type SupplierInvoice, useSupplierCreditMutations
} from 'npm-pkg-hook'
import {
  Button, InputDate, InputHooks, NumberFormat, Text
} from 'pkg-components'
import {
  useContext, useEffect, useId, useRef, useState
} from 'react'

import { Context } from '../../../context/Context'
import { noticeLink } from '../../../utils/routes/noticeLinks'
import styles from './components/credit-note.module.css'
import { CreditProduct } from './components/CreditProduct'
import layout from './components/invoice-detail.module.css'
import {
  creditHeaderErrors, initialRows, previewCredit
} from './credit-note'
import { money, toMinor } from './invoice-format'

interface CreditNoteFormProps {
  invoice: SupplierInvoice
  today: string
  onCancel: () => void
  onDone: () => void
  onSaving: (busy: boolean) => void
}

export const CreditNoteForm = ({ invoice, today, onCancel, onDone, onSaving }: CreditNoteFormProps) => {
  const { sendNotification } = useContext(Context)
  const { registerSupplierCreditNote, saving } = useSupplierCreditMutations()
  const id = useId()
  const heading = useRef<HTMLElement>(null)
  const submitting = useRef(false)
  const [requestKey] = useState(() => newPurchaseRequestKey())
  const [docNumber, setDocNumber] = useState('')
  const [issueDate, setIssueDate] = useState('')
  const [reason, setReason] = useState('')
  const [rows, setRows] = useState(() => initialRows(invoice.lines))
  const [serverError, setServerError] = useState('')
  const errors = creditHeaderErrors({ docNumber, issueDate, reason }, today)
  const { lines, valid, summary, exceeds, errors: lineErrors } = previewCredit(invoice, rows)
  const ready = valid && !Object.values(errors).some(Boolean) && !saving
  const date = issueDate ? new Date(`${issueDate}T12:00:00`) : null
  const settled = toMinor(invoice.balance) === BigInt(0)

  useEffect(() => { heading.current?.focus() }, [])
  useEffect(() => { setServerError('') }, [docNumber, issueDate, reason, rows])

  const submit = async () => {
    if (!ready || submitting.current) {return}
    submitting.current = true
    onSaving(true)
    setServerError('')
    try {
      const result = await registerSupplierCreditNote(requestKey, {
        invoiceId: invoice.id, docNumber: docNumber.trim(), issueDate, reason: reason.trim(), lines
      })
      if (result?.success) {
        sendNotification({
          title: 'Nota crédito registrada',
          description: `Total acreditado ${money(result.creditNote?.total)}`,
          link: noticeLink.payables(invoice.thirdPartyId),
          backgroundColor: 'success'
        })
        onDone()
      } else {
        const message = result?.message ?? 'Error inesperado'
        // El rechazo se muestra junto a las acciones del formulario: un aviso global taparía el pie del modal en móvil.
        setServerError(message)
      }
    } catch {
      setServerError('No se pudo confirmar el registro. Revisa la conexión y vuelve a intentarlo.')
    } finally {
      submitting.current = false
      onSaving(false)
    }
  }

  return (
    <div className={layout.panel}>
      <div className={layout.scroll}>
        <div className={styles.heading}>
          <Text as='h3' ref={heading} size='xl' tabIndex={-1} weight='bold'>Nota crédito del proveedor</Text>
          <Text breakWord color='gray-dark' size='md'>
            {invoice.supplierName || 'Proveedor'} · Saldo pendiente <span className={styles.amount}><NumberFormat value={invoice.balance} /></span>
          </Text>
        </div>
        {settled ? (
          <Text as='p' size='md'>Esta factura ya está saldada. Solo se pueden aplicar notas crédito hasta el saldo pendiente.</Text>
        ) : (
          <>
            <div className={styles.document}>
              <InputHooks
                aria-required
                disabled={saving}
                errorMessage={docNumber ? errors.docNumber : ''}
                id={`${id}-number`}
                maxLength={30}
                name='credit-number'
                onChange={event => setDocNumber(event.target.value)}
                required
                title='Número de la nota'
                value={docNumber}
              />
              <div className={styles.date}>
                <InputDate
                  date={date}
                  disabled={saving}
                  floating
                  id={`${id}-issue`}
                  label='Fecha de la nota'
                  maxDate={new Date(`${today}T23:59:59`)}
                  onChange={value => setIssueDate(value.toLocaleDateString('sv-SE'))}
                  onCleanValue={() => setIssueDate('')}
                  placeholder='Selecciona la fecha'
                  showClearButton={Boolean(date)}
                  style={{ width: '100%', height: 56 }}
                  value={date}
                />
                {issueDate && errors.issueDate && <span className={layout.error} role='alert'>{errors.issueDate}</span>}
              </div>
              <InputHooks
                aria-required
                disabled={saving}
                errorMessage={reason ? errors.reason : ''}
                id={`${id}-reason`}
                maxLength={300}
                name='credit-reason'
                onChange={event => setReason(event.target.value)}
                required
                title='Motivo'
                value={reason}
              />
            </div>
            <section aria-label='Productos afectados'>
              <Text as='h4' size='lg' weight='bold'>Productos afectados</Text>
              {invoice.lines.length > 1 && <Text color='gray-dark' size='md'>Selecciona los productos y elige el ajuste para cada uno.</Text>}
              {invoice.lines.map(line => (
                <CreditProduct
                  disabled={saving}
                  error={lineErrors[line.id]}
                  key={line.id}
                  line={line}
                  onChange={patch => setRows(current => ({ ...current, [line.id]: { ...current[line.id], ...patch } }))}
                  row={rows[line.id]}
                />
              ))}
            </section>
            <div aria-live='polite' className={styles.summary}>
              {summary ? (
                <dl>
                  <div><dt>Valor sin impuesto</dt><dd><NumberFormat value={summary.subtotal} /></dd></div>
                  <div><dt>Impuesto proporcional</dt><dd><NumberFormat value={summary.tax} /></dd></div>
                  <div><dt>Total a acreditar</dt><dd><NumberFormat value={summary.total} /></dd></div>
                  {!exceeds && <div><dt>Nuevo saldo</dt><dd><NumberFormat value={summary.remaining} /></dd></div>}
                </dl>
              ) : (
                <Text color='gray-dark' size='md'>La nota reduce el saldo de la factura. Completa los ajustes para ver el total con impuestos.</Text>
              )}
            </div>
          </>
        )}
      </div>
      <footer className={`${layout.footer} ${styles.actions}`}>
        {!settled && <p role='note'>Una nota crédito no se puede editar ni anular después de registrarla, y la factura tampoco se podrá anular. Revisa el número, los productos y el total.</p>}
        {exceeds ? (
          <p className={layout.error} role='alert'>
            La nota supera el saldo de <NumberFormat value={invoice.balance} />. Revisa las cantidades y los valores.
          </p>
        ) : serverError && <p className={layout.error} role='alert'>{serverError}</p>}
        <Button border='gray' color='black' disabled={saving} onClick={onCancel} type='button'>{settled ? 'Volver a la factura' : 'Cancelar'}</Button>
        {!settled && (
          <Button className={styles.submit} disabled={!ready} loading={saving} onClick={() => { void submit() }} primary type='button'>
            Registrar nota crédito
          </Button>
        )}
      </footer>
    </div>
  )
}
