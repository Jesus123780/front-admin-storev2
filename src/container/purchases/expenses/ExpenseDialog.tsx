'use client'

import {
  type ExpenseDocKind, type ExpenseLineInput, type ExpensePaymentMode, newPurchaseRequestKey, useCashSessions, useExpenseCategories, useExpenseMutations, useThirdParties
} from 'npm-pkg-hook'
import {
 AmountInput, AwesomeModal, Button, getCurrencySymbol, InputDate, InputHooks, NewSelect, Text 
} from 'pkg-components'
import {
  type FormEvent, useContext, useEffect, useId, useRef, useState
} from 'react'

import { Context } from '../../../context/Context'
import { decimalText } from '../payables/allocation'
import styles from '../styles.module.css'
import { amountText } from './amount-text'
import { PRIOR_REGISTERED } from './messages'

const today = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date())
const DOC_KINDS: Array<[ExpenseDocKind, string]> = [
  ['ELECTRONIC_INVOICE', 'Factura electrónica'], ['SUPPORT_DOCUMENT', 'Documento soporte'], ['EQUIVALENT_DOCUMENT', 'Documento equivalente'], ['POS_TICKET', 'Tiquete POS'], ['NO_DOCUMENT', 'Sin documento']
]
const PAYMENT_MODES: Array<{ id: ExpensePaymentMode, name: string }> = [
  { id: 'BANK', name: 'Banco / transferencia' }, { id: 'CASH', name: 'Efectivo de la caja' }, { id: 'CREDIT', name: 'A crédito (queda por pagar)' }
]
const VAT_TREATMENTS = [{ id: 'NON_RECOVERABLE', name: 'No descontable (suma al gasto)' }, { id: 'DEDUCTIBLE', name: 'Descontable' }]
const toDate = (value: string): Date => new Date(`${value}T12:00:00`)
/** `id` solo identifica la fila en pantalla: al quitar una línea, cada campo conserva su propio importe. No se envía. */
type DraftLine = ExpenseLineInput & { id: string }
let lineSequence = 0
const emptyLine = (): DraftLine => ({ id: `line-${++lineSequence}`, categoryKey: '', description: '', amount: '', taxAmount: '', taxTreatment: 'NON_RECOVERABLE' })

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
  const [lines, setLines] = useState<DraftLine[]>(() => [emptyLine()])

  useEffect(() => {
    if (!show) {return}
    requestKey.current = newPurchaseRequestKey()
    setThirdPartyId(''); setDocKind('ELECTRONIC_INVOICE'); setDocPrefix(''); setDocNumber(''); setIssueDate(today()); setPaymentMode('BANK'); setSessionId(''); setReference(''); setLines([emptyLine()])
  }, [show])

  const open = (sessions.data?.getCashSessions ?? []).filter(session => session.status === 'OPEN')
  const supportsVat = docKind !== 'NO_DOCUMENT' && docKind !== 'POS_TICKET'
  const update = (index: number, patch: Partial<ExpenseLineInput>) => setLines(current => current.map((line, at) => (at === index ? { ...line, ...patch } : line)))
  const complete = lines.every(line => line.categoryKey && line.description.trim() && Number(decimalText(line.amount)) > 0)
  const ready = complete && (paymentMode !== 'CREDIT' || thirdPartyId) && (paymentMode !== 'CASH' || sessionId) && (docKind === 'NO_DOCUMENT' || docNumber.trim())

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving || !ready) {return}
    const result = await registerExpense(requestKey.current, {
      thirdPartyId: thirdPartyId || null, docKind, docPrefix: docPrefix || null, docNumber: docNumber || null, issueDate, paymentMode,
      sessionId: paymentMode === 'CASH' ? sessionId : null, reference: reference || null,
      lines: lines.map(line => ({ categoryKey: line.categoryKey, description: line.description, amount: decimalText(line.amount), taxAmount: decimalText(line.taxAmount), taxTreatment: supportsVat ? line.taxTreatment : 'NON_RECOVERABLE' }))
    }).catch(() => null)
    sendNotification({
      title: result?.success ? 'Gasto registrado' : 'No se pudo registrar',
      description: result?.success ? `Gasto #${result.expense?.number ?? ''} por ${result.expense?.total ?? ''}` : (result?.code === 'EXPENSE_IDEMPOTENCY_CONFLICT' ? PRIOR_REGISTERED : result?.message ?? 'No se pudo confirmar. Reintenta sin cambiar los datos: si ya quedó registrado, no se duplica.'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    if (result?.success) {onClose()}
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
          <NewSelect autoSelectDefault={false} floatingList preserveMissingValue density='compact' name='expense-payment-mode' onValueChange={value => setPaymentMode(value as ExpensePaymentMode)} options={PAYMENT_MODES} required title='Forma de pago' value={paymentMode} />
          {paymentMode === 'CASH' && (
            <NewSelect
              autoSelectDefault={false}
              floatingList
              preserveMissingValue
              density='compact'
              name='expense-session'
              onValueChange={value => setSessionId(String(value ?? ''))}
              options={open.map(session => ({ id: session.id, name: `${session.businessDate} · ${session.id.slice(0, 8)}` }))}
              required
              title='Caja abierta'
              value={sessionId || null}
            />
          )}
          <NewSelect
            autoSelectDefault={false}
            floatingList
            preserveMissingValue
            clearable
            density='compact'
            disabled={suppliers.loading}
            name='expense-supplier'
            onValueChange={value => setThirdPartyId(String(value ?? ''))}
            options={suppliers.items.map(({ id, name }) => ({ id, name }))}
            required={paymentMode === 'CREDIT'}
            title={paymentMode === 'CREDIT' ? 'Proveedor' : 'Proveedor (opcional)'}
            value={thirdPartyId || null}
          />
          <NewSelect autoSelectDefault={false} floatingList preserveMissingValue density='compact' name='expense-doc-kind' onValueChange={value => setDocKind(value as ExpenseDocKind)} options={DOC_KINDS.map(([id, name]) => ({ id, name }))} required title='Documento' value={docKind} />
          {docKind !== 'NO_DOCUMENT' && <>
            <InputHooks density='compact' maxLength={10} name='expense-doc-prefix' onChange={event => setDocPrefix(event.target.value)} title='Prefijo' value={docPrefix} />
            <InputHooks density='compact' maxLength={30} name='expense-doc-number' onChange={event => setDocNumber(event.target.value)} title='Número*' value={docNumber} />
          </>}
          <div className={styles.dateField}><InputDate
            date={toDate(issueDate)}
            floating
            id={`${formId}-issue`}
            label='Fecha del documento'
            maxDate={toDate(today())}
            onChange={value => setIssueDate(value.toLocaleDateString('sv-SE'))}
            style={{ width: '100%', height: 44 }}
            value={toDate(issueDate)}
          /></div>
          <InputHooks density='compact' maxLength={200} name='expense-reference' onChange={event => setReference(event.target.value)} title='Referencia / soporte' value={reference} />
        </div>

        <Text as='h4' size='md' weight='bold'>Detalle del gasto</Text>
        <ol className={styles.expenseLines}>
          {lines.map((line, index) => (
            <li aria-label={`Línea ${index + 1}`} className={styles.expenseLine} key={line.id}>
              <NewSelect
                ariaLabel={`Categoría de la línea ${index + 1}`}
                autoSelectDefault={false}
                floatingList
                preserveMissingValue
                density='compact'
                name={`expense-line-${index}-category`}
                onValueChange={value => update(index, { categoryKey: String(value ?? '') })}
                options={categories.items.map(category => ({ id: category.key, name: category.label }))}
                required
                title='Categoría'
                value={line.categoryKey || null}
              />
              <InputHooks aria-label={`Descripción de la línea ${index + 1}`} density='compact' maxLength={200} name={`expense-line-${index}-description`} onChange={event => update(index, { description: event.target.value })} title='Descripción*' value={line.description} />
              <AmountInput
                allowDecimals
                allowNegativeValue={false}
                aria-label={`Valor de la línea ${index + 1}`}
                decimalsLimit={2}
                density='compact'
                label='Valor*'
                name={`expense-line-${index}-amount`}
                onValueChange={(value: string | number | undefined) => update(index, { amount: amountText(value) })}
                prefix={getCurrencySymbol()}
                value={line.amount}
              />
              <AmountInput
                allowDecimals
                allowNegativeValue={false}
                aria-label={`IVA de la línea ${index + 1}`}
                decimalsLimit={2}
                density='compact'
                label='IVA'
                name={`expense-line-${index}-tax`}
                onValueChange={(value: string | number | undefined) => update(index, { taxAmount: amountText(value) })}
                prefix={getCurrencySymbol()}
                value={line.taxAmount ?? ''}
              />
              <NewSelect
                ariaLabel={`Tratamiento del IVA de la línea ${index + 1}`}
                autoSelectDefault={false}
                floatingList
                preserveMissingValue
                density='compact'
                disabled={!supportsVat || !Number(line.taxAmount)}
                name={`expense-line-${index}-treatment`}
                onValueChange={value => update(index, { taxTreatment: value as 'DEDUCTIBLE' | 'NON_RECOVERABLE' })}
                options={VAT_TREATMENTS}
                title='Tratamiento del IVA'
                value={supportsVat ? line.taxTreatment ?? 'NON_RECOVERABLE' : 'NON_RECOVERABLE'}
              />
              {lines.length > 1 && <Button aria-label={`Quitar la línea ${index + 1}`} type='button' onClick={() => setLines(current => current.filter((_, at) => at !== index))}>Quitar</Button>}
            </li>
          ))}
        </ol>
        <div className={styles.actionsRow}><Button type='button' onClick={() => setLines(current => [...current, emptyLine()])}>Agregar línea</Button></div>
        <Text color='gray-dark' size='sm'>
          El IVA solo es descontable con factura, documento soporte o documento equivalente; confírmalo con tu contador. En efectivo, el dinero sale de la caja seleccionada (debe ser tuya y estar abierta). Un gasto a crédito queda en cuentas por pagar.
        </Text>
      </form>
    </AwesomeModal>
  )
}
