'use client'

import Link from 'next/link'
import {
  type GoodsReceiptInput, newPurchaseRequestKey, type PurchaseOrder, useGoodsReceiptMutations, useInventoryValuations
} from 'npm-pkg-hook'
import {
  AmountInput, AwesomeModal, getCurrencySymbol, InputDate, InputHooks, Section, Table, TableCell, type TableTitleColumn, Text
} from 'pkg-components'
import {
  type FormEvent, useContext, useEffect, useId, useMemo, useRef, useState
} from 'react'

import { UnitCardsProvider, UnitIdentity } from '@/components/UnitIdentity'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { noticeLink } from '../../../utils/routes/noticeLinks'
import { money } from '../invoices/invoice-format'
import { type UnvaluedProduct, ValuationRequiredNotice } from '../invoices/register/ValuationRequiredNotice'
import { fromMinor } from '../payables/allocation'
import { isServerAnswer } from '../server-answer'
import styles from './receive.module.css'
import {
  type ReceiveRow, rowsFromOrder, summarize, toReceiptLines
} from './receive-draft'

const BASE_COLUMNS: TableTitleColumn[] = [
  { id: 'product', key: 'name', name: 'Producto', width: '1.8fr', minWidth: 210, sortable: false, draggable: false },
  { id: 'pending', key: 'pending', name: 'Falta por recibir', width: '.8fr', minWidth: 104, justify: 'center', sortable: false, draggable: false },
  { id: 'qty', key: 'qty', name: 'Llega hoy *', width: '.8fr', minWidth: 104, sortable: false, draggable: false },
  { id: 'cost', key: 'unitCost', name: 'Costo por unidad *', width: '1fr', minWidth: 140, sortable: false, draggable: false },
  { id: 'stock', key: 'stock', name: 'Tus existencias', width: '.9fr', minWidth: 120, justify: 'flex-end', sortable: false, draggable: false }
]
const UNCERTAIN_MESSAGE = 'No sabemos si la recepción quedó registrada. Los datos quedan bloqueados: reintenta (se envía la misma recepción y no se duplicará) o cierra y revisa Recepciones antes de registrar otra.'
const PRIOR_UNCERTAIN_MESSAGE = 'El intento anterior pudo haberse registrado. Cierra y revisa Recepciones antes de volver a recibir esta orden.'
const CONFLICT_MESSAGE = 'Esta recepción pudo quedar registrada con los datos anteriores. Cierra y revisa Recepciones antes de volver a recibir esta orden.'

const LOT_COLUMNS: TableTitleColumn[] = [
  { id: 'lot', key: 'lotCode', name: 'Lote', width: '.9fr', minWidth: 110, sortable: false, draggable: false },
  { id: 'expires', key: 'expiresAt', name: 'Vence', width: '1fr', minWidth: 140, sortable: false, draggable: false }
]

/**
 * Recibir mercancía contra una orden aprobada. Suma existencias al costo indicado, que queda provisional
 * hasta registrar la factura. El servidor vuelve a validar pendientes, costo conocido y concurrencia;
 * la clave de idempotencia evita recepciones duplicadas por doble clic o reintento: es estable mientras el diálogo
 * está abierto y, si un intento queda sin respuesta definitiva, la recepción se congela (misma clave y mismos datos)
 * hasta reintentar o cerrar.
 * @param props
 * @param props.order Orden por recibir; null cierra el diálogo.
 * @param props.onClose
 * @param props.onUncertainOutcome Se llama al cerrar si una recepción pudo registrarse sin confirmación: el padre refresca la orden.
 * @returns Diálogo de recepción.
 */
export const ReceiveDialog = ({ order, onClose, onUncertainOutcome }: { order: PurchaseOrder | null, onClose: () => void, onUncertainOutcome?: () => void }) => {
  const formId = useId()
  const { sendNotification } = useContext(Context)
  const { canOperation } = useAccess()
  const { receiveGoods, saving } = useGoodsReceiptMutations()
  /** Se genera al abrir el diálogo y tras una recepción registrada. */
  const requestKey = useRef('')
  const [rows, setRows] = useState<ReceiveRow[]>([])
  const [notes, setNotes] = useState('')
  const [showLots, setShowLots] = useState(false)
  const [touched, setTouched] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  /** Intento sin respuesta definitiva: se reenvía exactamente este input con la misma clave. */
  const [pending, setPending] = useState<GoodsReceiptInput | null>(null)
  const submitting = useRef(false)
  const uncertain = pending !== null
  /** Un intento incierto terminó en rechazo o conflicto: el primero pudo registrarse y la orden mostrada puede estar desactualizada. */
  const [priorUncertain, setPriorUncertain] = useState(false)
  const locked = saving || uncertain || priorUncertain

  useEffect(() => {
    if (!order) {return}
    requestKey.current = newPurchaseRequestKey()
    setPending(null); setPriorUncertain(false)
    setNotes(''); setShowLots(false); setTouched(false); setFormError(null)
    setRows(rowsFromOrder(order))
  }, [order])

  const summary = summarize(rows)
  const valuationUnits = useMemo(() => rows.map(row => ({ unitType: row.unitType, unitId: row.unitId })), [rows.map(row => row.unitId).join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  const valuations = useInventoryValuations(valuationUnits, order === null || !canOperation('inventoryValuations', 'QUERY'))
  const valuationOf = useMemo(() => new Map(valuations.items.map(item => [`${item.unitType}:${item.unitId}`, item])), [valuations.items])
  // El servidor rechaza sumar a existencias sin costo (VALUATION_OPENING_REQUIRED): se avisa antes de enviar.
  // Una vez por unidad: el mismo producto puede ir en varias líneas de la orden.
  const unvalued: UnvaluedProduct[] = [...new Map(rows.flatMap((row, index) => {
    const key = `${row.unitType}:${row.unitId}`
    const valuation = valuationOf.get(key)
    return summary.checks[index].qty > 0 && valuation && !valuation.opened && valuation.qtyOnHand > 0
      ? [[key, { unitType: row.unitType, unitId: row.unitId, label: row.name, units: valuation.qtyOnHand }] as const]
      : []
  })).values()]
  const ready = !saving && !priorUncertain && (uncertain || (summary.valid && unvalued.length === 0))

  // La clave no cambia al editar: el servidor solo la guarda si la recepción se registró, así que un error definitivo
  // permite corregir y reenviar; ante un resultado incierto la edición queda bloqueada (locked).
  const setRow = (index: number, patch: Partial<ReceiveRow>) => {
    setFormError(null)
    setRows(current => current.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }
  const setAll = (mode: 'pending' | 'zero') => {
    setRows(current => current.map(row => ({ ...row, qty: mode === 'pending' ? String(row.pending) : '0' })))
  }
  const close = () => {
    if (saving) {return}
    if (uncertain || priorUncertain) {onUncertainOutcome?.()}
    onClose()
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setTouched(true)
    if (!order || !ready || submitting.current) {return}
    const input: GoodsReceiptInput = pending ?? {
      thirdPartyId: order.thirdPartyId, purchaseOrderId: order.id, notes: notes.trim() || null,
      lines: toReceiptLines(rows, summary.checks)
    }
    submitting.current = true
    setFormError(null)
    let result: Awaited<ReturnType<typeof receiveGoods>> | undefined
    try {
      result = await receiveGoods(requestKey.current, input)
    } catch (error) {
      if (isServerAnswer(error)) {
        // El servidor respondió con error (permiso, validación): es definitivo, no incierto.
        setPending(null)
        if (pending) { setPriorUncertain(true); setFormError(PRIOR_UNCERTAIN_MESSAGE); return }
        setFormError(error.message || 'No se pudo registrar la recepción.')
        return
      }
      // Sin respuesta: la recepción pudo o no registrarse. Se conserva la clave y se bloquea la edición.
      setPending(input)
      setFormError(`${error instanceof Error && /fetch/i.test(error.message) ? 'Se perdió la conexión con el servidor.' : 'No se pudo confirmar la recepción.'} ${UNCERTAIN_MESSAGE}`)
      return
    } finally {
      submitting.current = false
    }
    if (!result) { setPending(input); setFormError(UNCERTAIN_MESSAGE); return }
    // Respuesta definitiva del servidor: se desbloquea la edición.
    setPending(null)
    if (result.success) {
      requestKey.current = newPurchaseRequestKey()
      sendNotification({
        title: `Recepción #${result.receipt?.number ?? ''} registrada`,
        description: summary.pendingAfter > 0
          ? `Tus existencias ya suben. La orden queda esperando ${summary.pendingAfter} ${summary.pendingAfter === 1 ? 'unidad' : 'unidades'}.`
          : 'Tus existencias ya suben. Llegó todo lo pedido: registra la factura cuando la tengas.',
        link: result.receipt?.id && canOperation('registerSupplierInvoice') ? noticeLink.registerInvoice(order.thirdPartyId, result.receipt.id) : null,
        backgroundColor: 'success'
      })
      onClose()
      return
    }
    if (result.code === 'PURCHASE_IDEMPOTENCY_CONFLICT') {
      // La clave ya se usó con otros datos: esa recepción quedó registrada. Clave nueva y bloqueo hasta refrescar la orden.
      requestKey.current = newPurchaseRequestKey()
      setPriorUncertain(true); setFormError(CONFLICT_MESSAGE)
      return
    }
    if (pending) { setPriorUncertain(true); setFormError(PRIOR_UNCERTAIN_MESSAGE); return }
    const message = result?.code === 'VALUATION_OPENING_REQUIRED'
      ? 'Algún producto ya tenía unidades sin costo registrado. Registra ese costo en Valoración del inventario y vuelve a intentarlo.'
      : result?.message ?? 'No se pudo registrar la recepción. Revisa tu conexión e inténtalo de nuevo.'
    if (result?.code === 'VALUATION_OPENING_REQUIRED') {void valuations.refetch().catch(() => undefined)}
    setFormError(message)
  }

  const columns = showLots ? [...BASE_COLUMNS.slice(0, 4), ...LOT_COLUMNS, BASE_COLUMNS[4]] : BASE_COLUMNS

  const renderCell = (column: TableTitleColumn, row: ReceiveRow, index: number) => {
    const check = summary.checks[index]
    const showErrors = touched || row.qty !== String(row.pending)
    switch (column.id) {
      case 'product':
        return (
          <UnitIdentity coverOnly name={row.name} unitId={row.unitId} unitType={row.unitType}>
            <span className={styles.product}>
              <strong>{row.name}</strong>
              <small>Pedido {row.ordered}{row.receivedBefore > 0 ? ` · ya recibiste ${row.receivedBefore}` : ''}</small>
            </span>
          </UnitIdentity>
        )
      case 'pending':
        return <span className={styles.number}>{row.pending}</span>
      case 'qty':
        return (
          <InputHooks
            aria-label={`Unidades de ${row.name} que llegan hoy`}
            disabled={locked}
            error={showErrors && Boolean(check.qtyError)}
            errorMessage={showErrors ? check.qtyError ?? undefined : undefined}
            id={`receive-qty-${row.lineId}`}
            inputMode='numeric'
            name={`receive-qty-${row.lineId}`}
            onChange={event => setRow(index, { qty: event.target.value.replace(/[^\d]/g, '') })}
            value={row.qty}
          />
        )
      case 'cost':
        return (
          <span className={styles.costField}>
            <AmountInput
              allowDecimals
              allowNegativeValue={false}
              aria-describedby={check.costError ? `receive-cost-${row.lineId}-error` : undefined}
              aria-invalid={Boolean(check.costError)}
              aria-label={`Costo por unidad de ${row.name}, sin impuestos`}
              decimalsLimit={2}
              density='compact'
              disabled={locked || check.qty === 0}
              id={`receive-cost-${row.lineId}`}
              name={`receive-cost-${row.lineId}`}
              onValueChange={value => setRow(index, { unitCost: value === undefined || value === null ? '' : String(value) })}
              prefix={getCurrencySymbol()}
              value={row.unitCost}
            />
            {check.costError && <span aria-live='polite' className={styles.fieldError} id={`receive-cost-${row.lineId}-error`}>{check.costError}</span>}
            {check.lineMinor !== null && <small>{check.qty} {check.qty === 1 ? 'unidad' : 'unidades'} = {money(fromMinor(check.lineMinor))}</small>}
          </span>
        )
      case 'lot':
        return (
          <InputHooks
            aria-label={`Lote de ${row.name}`}
            disabled={locked}
            id={`receive-lot-${row.lineId}`}
            maxLength={60}
            name={`receive-lot-${row.lineId}`}
            onChange={event => setRow(index, { lotCode: event.target.value })}
            placeholder='Opcional'
            value={row.lotCode}
          />
        )
      case 'expires':
        return (
          <InputDate
            ariaLabel={`Fecha de vencimiento de ${row.name}`}
            date={row.expiresAt ? new Date(`${row.expiresAt}T12:00:00`) : null}
            disabled={locked}
            floating
            id={`receive-expires-${row.lineId}`}
            onChange={value => setRow(index, { expiresAt: value.toLocaleDateString('sv-SE') })}
            onCleanValue={() => setRow(index, { expiresAt: '' })}
            placeholder='Sin fecha'
            showClearButton={Boolean(row.expiresAt)}
            style={{ width: '100%' }}
          />
        )
      case 'stock': {
        const valuation = valuationOf.get(`${row.unitType}:${row.unitId}`)
        if (!valuation) {return <span className={styles.muted}>—</span>}
        const after = valuation.qtyOnHand + (check.qtyError ? 0 : check.qty)
        return (
          <span aria-label={`Tienes ${valuation.qtyOnHand}; pasarás a tener ${after}`} className={styles.stock} role='img' title='Existencias actuales → después de recibir'>
            <span aria-hidden='true'>{valuation.qtyOnHand} → <strong>{after}</strong></span>
          </span>
        )
      }
      default:
        return null
    }
  }

  return (
    <AwesomeModal
      borderRadius='12px'
      btnCancel
      btnConfirm
      cancel={uncertain || priorUncertain ? 'Cerrar y revisar' : 'Cancelar'}
      confirm={saving ? 'Registrando…' : uncertain ? 'Reintentar recepción' : summary.units > 0 ? `Recibir ${summary.units} ${summary.units === 1 ? 'unidad' : 'unidades'}` : 'Registrar recepción'}
      customHeight='auto'
      confirmDisabled={!ready}
      disabled={saving}
      header
      hideOnConfirm={false}
      onConfirm={() => { const form = document.getElementById(formId); if (form instanceof HTMLFormElement) {form.requestSubmit()} }}
      onHide={close}
      padding={0}
      preventClose={saving}
      show={order !== null}
      size={styles.dialog}
      title={order ? `Recibir mercancía · Orden #${order.number}` : ''}
    >
      <form className={styles.body} id={formId} noValidate onSubmit={submit}>
        <div className={styles.intro}>
          <Text size='sm'>
            Escribe cuántas unidades llegaron hoy de cada producto; lo que no llegue queda pendiente en la orden. El costo por unidad va sin impuestos, como en la orden.
          </Text>
          <div className={styles.quick} role='group' aria-label='Cantidades rápidas'>
            <button disabled={locked} onClick={() => setAll('pending')} type='button'>Llegó todo lo pendiente</button>
            <button disabled={locked} onClick={() => setAll('zero')} type='button'>Poner todo en 0</button>
          </div>
        </div>

        <UnitCardsProvider units={rows}>
          <Table
            className={showLots ? `${styles.table} ${styles.tableWide}` : styles.table}
            data={rows}
            enableColumnFormatting={false}
            renderBody={(data: ReceiveRow[], titles: TableTitleColumn[]) => data.map((row, index) => (
              <Section className={styles.row} columnWidth={titles} key={row.lineId}>
                {titles.map((column, col) => (
                  <TableCell className={styles.cell} col={col} key={column.id} row={index} style={{ justifyContent: column.justify ?? 'flex-start' }}>
                    {renderCell(column, row, index)}
                  </TableCell>
                ))}
              </Section>
            ))}
            titles={columns}
          />
        </UnitCardsProvider>

        <button aria-expanded={showLots} className={styles.linkButton} disabled={locked} onClick={() => setShowLots(value => !value)} type='button'>
          {showLots ? 'Ocultar lote y vencimiento' : '+ Agregar lote y vencimiento (opcional)'}
        </button>

        <ValuationRequiredNotice checking={valuations.loading} onRecheck={() => { void valuations.refetch().catch(() => undefined) }} products={unvalued} />

        <InputHooks
          disabled={locked}
          maxLength={500}
          name='receive-notes'
          onChange={event => setNotes(event.target.value)}
          title='Notas (opcional)'
          value={notes}
        />

        <section aria-live='polite' className={styles.summary}>
          <dl>
            <div><dt>Llega hoy</dt><dd>{summary.units} {summary.units === 1 ? 'unidad' : 'unidades'}{summary.products > 1 ? ` de ${summary.products} productos` : ''}</dd></div>
            <div><dt>Valor al costo de la orden</dt><dd>{money(fromMinor(summary.valueMinor))}</dd></div>
            <div><dt>Quedará pendiente</dt><dd>{summary.pendingAfter} {summary.pendingAfter === 1 ? 'unidad' : 'unidades'}</dd></div>
          </dl>
          <p>
            <strong>Qué pasa al confirmar:</strong> tus existencias suben de inmediato. El costo queda provisional y aún no hay cuenta por pagar: queda un saldo provisional con el proveedor (mercancía recibida sin factura) hasta que registres su factura.
          </p>
        </section>

        {(formError ?? (touched ? summary.blocker : null)) && <p className={styles.error} role='alert'>{formError ?? summary.blocker}</p>}
        {(uncertain || priorUncertain) && <Link className={styles.linkButton} href='/purchases/receipts'>Revisar Recepciones</Link>}
      </form>
    </AwesomeModal>
  )
}

