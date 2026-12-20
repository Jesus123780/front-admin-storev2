'use client'

import {
  type ExpenseDocKind, type ExpenseLineInput, type ExpensePaymentMode, newPurchaseRequestKey, useCashSessions, useExpenseCategories, useExpenseMutations, useThirdParties
} from 'npm-pkg-hook'
import {
 AwesomeModal, Button, Text 
} from 'pkg-components'
import {
  type FormEvent, useContext, useEffect, useId, useRef, useState
} from 'react'

import { Context } from '../../../context/Context'
import styles from '../styles.module.css'

const today = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())
const DOC_KINDS: Array<[ExpenseDocKind, string]> = [
  ['ELECTRONIC_INVOICE', 'Factura electrónica'], ['SUPPORT_DOCUMENT', 'Documento soporte'], ['EQUIVALENT_DOCUMENT', 'Documento equivalente'], ['POS_TICKET', 'Tiquete POS'], ['NO_DOCUMENT', 'Sin documento']
]
const emptyLine = (categoryKey = ''): ExpenseLineInput => ({ categoryKey, description: '', amount: '', taxAmount: '', taxTreatment: 'NON_RECOVERABLE' })

/** Registro de un gasto: líneas por categoría, IVA por línea y forma de pago (efectivo de una caja, banco o crédito). */
export const ExpenseDialog = ({ show, onClose }: { show: boolean, onClose: () => void }) => {
  const formId = useId()
  const { sendNotification } = useContext(Context)
  const requestKey = useRef(newPurchaseRequestKey())
  const categories = useExpenseCategories()
  const suppliers = useThirdParties({ role: 'SUPPLIER', limit: 200, skip: !show })
  const sessions = useCashSessions(show)
  const { registerExpense, saving } = useExpenseMutations()
  const [thirdPartyId, setThirdPartyId] = useState('')
  const [docKind, setDocKind] = useState<ExpenseDocKind>('ELECTRONIC_INVOICE')
  const [docPrefix, setDocPrefix] = useState('')
  const [docNumber, setDocNumber] = useState('')
  const [issueDate, setIssueDate] = useState(today())
  const [paymentMode, setPaymentMode] = useState<ExpensePaymentMode>('BANK')
  const [sessionId, setSessionId] = useState('')
  const [reference, setReference] = useState('')
  const [lines, setLines] = useState<ExpenseLineInput[]>([emptyLine()])

  useEffect(() => {
    if (!show) {return}
    requestKey.current = newPurchaseRequestKey()
    setThirdPartyId(''); setDocKind('ELECTRONIC_INVOICE'); setDocPrefix(''); setDocNumber(''); setIssueDate(today()); setPaymentMode('BANK'); setSessionId(''); setReference(''); setLines([emptyLine()])
  }, [show])

  const open = (sessions.data?.getCashSessions ?? []).filter(session => session.status === 'OPEN')
  const supportsVat = docKind !== 'NO_DOCUMENT' && docKind !== 'POS_TICKET'
  const update = (index: number, patch: Partial<ExpenseLineInput>) => setLines(current => current.map((line, at) => (at === index ? { ...line, ...patch } : line)))
  const complete = lines.every(line => line.categoryKey && line.description.trim() && Number(line.amount) > 0)
  const ready = complete && (paymentMode !== 'CREDIT' || thirdPartyId) && (paymentMode !== 'CASH' || sessionId) && (docKind === 'NO_DOCUMENT' || docNumber.trim())

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving || !ready) {return}
    const result = await registerExpense(requestKey.current, {
      thirdPartyId: thirdPartyId || null, docKind, docPrefix: docPrefix || null, docNumber: docNumber || null, issueDate, paymentMode,
      sessionId: paymentMode === 'CASH' ? sessionId : null, reference: reference || null,
      lines: lines.map(line => ({ ...line, taxTreatment: supportsVat ? line.taxTreatment : 'NON_RECOVERABLE' }))
    })
    sendNotification({
      title: result?.success ? 'Gasto registrado' : 'No se pudo registrar',
      description: result?.success ? `Gasto #${result.expense?.number ?? ''} por ${result.expense?.total ?? ''}` : (result?.message ?? 'Error inesperado'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    if (result?.success) {onClose()}
    else if (result?.code === 'EXPENSE_IDEMPOTENCY_CONFLICT') {requestKey.current = newPurchaseRequestKey()}
  }

  return (
    <AwesomeModal
      borderRadius='12px' btnCancel btnConfirm cancel='Cancelar' confirm='Registrar gasto' customHeight='auto' header hideOnConfirm={false} padding={0}
      confirmDisabled={!ready}
      disabled={saving}
      onConfirm={() => { const form = document.getElementById(formId); if (form instanceof HTMLFormElement) {form.requestSubmit()} }}
      onHide={onClose} preventClose={saving} show={show} size={styles.dialog} title='Registrar gasto'
    >
      <form className={styles.dialogBody} id={formId} onSubmit={submit}>
        <div className={styles.grid}>
          <label className={styles.field}>
            <span>Forma de pago*</span>
            <select onChange={event => setPaymentMode(event.target.value as ExpensePaymentMode)} value={paymentMode}>
              <option value='BANK'>Banco / transferencia</option>
              <option value='CASH'>Efectivo de la caja</option>
              <option value='CREDIT'>A crédito (queda por pagar)</option>
            </select>
          </label>
          {paymentMode === 'CASH' && (
            <label className={styles.field}>
              <span>Caja abierta*</span>
              <select onChange={event => setSessionId(event.target.value)} required value={sessionId}>
                <option value=''>Selecciona…</option>
                {open.map(session => <option key={session.id} value={session.id}>{session.businessDate} · {session.id.slice(0, 8)}</option>)}
              </select>
            </label>
          )}
          <label className={styles.field}>
            <span>Proveedor{paymentMode === 'CREDIT' ? '*' : ' (opcional)'}</span>
            <select disabled={suppliers.loading} onChange={event => setThirdPartyId(event.target.value)} value={thirdPartyId}>
              <option value=''>Sin proveedor</option>
              {suppliers.items.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            <span>Documento*</span>
            <select onChange={event => setDocKind(event.target.value as ExpenseDocKind)} value={docKind}>
              {DOC_KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {docKind !== 'NO_DOCUMENT' && <>
            <label className={styles.field}><span>Prefijo</span><input maxLength={10} onChange={event => setDocPrefix(event.target.value)} value={docPrefix} /></label>
            <label className={styles.field}><span>Número*</span><input maxLength={30} onChange={event => setDocNumber(event.target.value)} required value={docNumber} /></label>
          </>}
          <label className={styles.field}><span>Fecha del documento*</span><input max={today()} onChange={event => setIssueDate(event.target.value)} required type='date' value={issueDate} /></label>
          <label className={styles.field}><span>Referencia / soporte</span><input maxLength={200} onChange={event => setReference(event.target.value)} value={reference} /></label>
        </div>

        <Text as='h4' size='md' weight='bold'>Detalle del gasto</Text>
        <div className={styles.tableScroll}><table className={styles.table}>
          <thead><tr><th>Categoría*</th><th>Descripción*</th><th>Valor*</th><th>IVA</th><th>Tratamiento del IVA</th><th /></tr></thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={index}>
                <td><select aria-label={`Categoría de la línea ${index + 1}`} onChange={event => update(index, { categoryKey: event.target.value })} value={line.categoryKey}>
                  <option value=''>Selecciona…</option>
                  {categories.items.map(category => <option key={category.key} title={category.description} value={category.key}>{category.label}</option>)}
                </select></td>
                <td><input aria-label={`Descripción de la línea ${index + 1}`} maxLength={200} onChange={event => update(index, { description: event.target.value })} value={line.description} /></td>
                <td><input aria-label={`Valor de la línea ${index + 1}`} inputMode='decimal' onChange={event => update(index, { amount: event.target.value.replace(',', '.') })} value={line.amount} /></td>
                <td><input aria-label={`IVA de la línea ${index + 1}`} inputMode='decimal' onChange={event => update(index, { taxAmount: event.target.value.replace(',', '.') })} value={line.taxAmount ?? ''} /></td>
                <td>
                  <select aria-label={`Tratamiento del IVA de la línea ${index + 1}`} disabled={!supportsVat || !Number(line.taxAmount)} onChange={event => update(index, { taxTreatment: event.target.value as 'DEDUCTIBLE' | 'NON_RECOVERABLE' })} value={supportsVat ? line.taxTreatment ?? 'NON_RECOVERABLE' : 'NON_RECOVERABLE'}>
                    <option value='NON_RECOVERABLE'>No descontable (suma al gasto)</option>
                    <option value='DEDUCTIBLE'>Descontable</option>
                  </select>
                </td>
                <td>{lines.length > 1 && <Button type='button' onClick={() => setLines(current => current.filter((_, at) => at !== index))}>Quitar</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
        <div className={styles.actionsRow}><Button type='button' onClick={() => setLines(current => [...current, emptyLine()])}>Agregar línea</Button></div>
        <Text color='gray-dark' size='sm'>
          El IVA solo es descontable con factura, documento soporte o documento equivalente; confírmalo con tu contador. En efectivo, el dinero sale de la caja seleccionada (debe ser tuya y estar abierta). Un gasto a crédito queda en cuentas por pagar.
        </Text>
      </form>
    </AwesomeModal>
  )
}
