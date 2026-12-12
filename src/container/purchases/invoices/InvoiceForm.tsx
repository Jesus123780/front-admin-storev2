'use client'

import {
  newPurchaseRequestKey, type PurchaseDestination, SUPPLIER_DOC_KIND_LABEL, type SupplierDocKind, usePendingReceiptLines, useProductsFood, useSupplierInvoiceMutations, useSupplierProducts,
useThirdParties, useThirdParty
} from 'npm-pkg-hook'
import {
  AwesomeModal, Button, Text
} from 'pkg-components'
import {
  type FormEvent, useContext, useEffect, useId, useRef, useState
} from 'react'

import { Context } from '../../../context/Context'
import { TAX_OPTIONS } from '../orders/PurchaseOrderForm'
import styles from '../styles.module.css'

interface Row { unitType?: 'PRODUCT' | 'EXTRA', unitId?: string, receiptLineId: string, label: string, pending: number, include: boolean, qty: number, unitPrice: string, taxCode: string, taxAmount: string, destination: PurchaseDestination | null }

const MAX_PREFILL = 500
const DESTINATION_OPTIONS: Array<{ value: PurchaseDestination, label: string }> = [
  { value: 'TAXED', label: 'Ventas gravadas' },
  { value: 'EXEMPT', label: 'Ventas exentas' },
  { value: 'EXCLUDED', label: 'Ventas excluidas' }
]

/** Registrar la factura del proveedor sobre lo recibido. El backend resuelve el IVA descontable y ajusta el costo. */
export type InvoicePrefill = { thirdPartyId: string, unitIds: string[] } | { thirdPartyId: string, receiptId: string }

export const InvoiceForm = ({ show, onClose, prefill }: { show: boolean, onClose: () => void, prefill?: InvoicePrefill | null }) => {
  const formId = useId()
  const { sendNotification } = useContext(Context)
  const requestKey = useRef(newPurchaseRequestKey())
  const suppliers = useThirdParties({ role: 'SUPPLIER', limit: 200, skip: !show })
  const [thirdPartyId, setThirdPartyId] = useState(prefill?.thirdPartyId ?? '')
  const [mode, setMode] = useState<'RECEIVED' | 'DIRECT'>(prefill && 'unitIds' in prefill ? 'DIRECT' : 'RECEIVED')
  const [search, setSearch] = useState('')
  const [products] = useProductsFood({ search: search || null, max: 20, callback: () => undefined })
  const catalog = useSupplierProducts({ thirdPartyId: thirdPartyId || null }, !thirdPartyId)
  const pending = usePendingReceiptLines(thirdPartyId || null)
  const { registerSupplierInvoice, registerDirectPurchase, saving } = useSupplierInvoiceMutations()
  const [docKind, setDocKind] = useState<SupplierDocKind>('ELECTRONIC_INVOICE')
  const [docPrefix, setDocPrefix] = useState('')
  const [docNumber, setDocNumber] = useState('')
  const [cufe, setCufe] = useState('')
  const [issueDate, setIssueDate] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [formError, setFormError] = useState('')
  const directPrefill = prefill && 'unitIds' in prefill ? prefill : null
  // El prefill se identifica por contenido: otro objeto con los mismos datos no reinicia lo escrito ni la clave de idempotencia.
  const prefillKey = !prefill ? '' : 'unitIds' in prefill ? `DIRECT:${prefill.thirdPartyId}:${prefill.unitIds.join(',')}` : `RECEIPT:${prefill.thirdPartyId}:${prefill.receiptId}`
  const prefillRef = useRef(prefill)
  prefillRef.current = prefill
  const prefillIds = [...new Set(directPrefill?.unitIds ?? [])].slice(0, MAX_PREFILL)
  // Consulta específica: el catálogo general del proveedor solo trae las primeras 500 filas.
  const prefillCatalog = useSupplierProducts({ thirdPartyId: directPrefill?.thirdPartyId ?? null, unitType: 'PRODUCT', unitIds: prefillIds }, !show || prefillIds.length === 0)
  const [prefillPending, setPrefillPending] = useState(Boolean(directPrefill))
  const [prefillRemoved, setPrefillRemoved] = useState(0)
  const receiptId = prefill && 'receiptId' in prefill && thirdPartyId === prefill.thirdPartyId ? prefill.receiptId : null

  useEffect(() => {
    if (!show) {return}
    requestKey.current = newPurchaseRequestKey()
    const source = prefillRef.current
    const direct = Boolean(source && 'unitIds' in source)
    setPrefillPending(direct); setPrefillRemoved(0); setFormError('')
    setMode(direct ? 'DIRECT' : 'RECEIVED'); setSearch(''); setThirdPartyId(source?.thirdPartyId ?? ''); setDocKind('ELECTRONIC_INVOICE'); setDocPrefix(''); setDocNumber(''); setCufe(''); setIssueDate(''); setDueDate('')
    // Las líneas precargadas se agregan solo cuando el catálogo del proveedor las confirma.
    setRows([])
  }, [prefillKey, show])

  useEffect(() => {
    const source = prefillRef.current
    if (!show || !prefillPending || !source || !('unitIds' in source)) {return}
    // Cambiar de flujo o de proveedor descarta la selección precargada.
    if (mode !== 'DIRECT' || thirdPartyId !== source.thirdPartyId) { setPrefillPending(false); return }
    if (prefillCatalog.loading || prefillCatalog.errorMessage) {return}
    const requested = [...new Set(source.unitIds)]
    const found = new Map(prefillCatalog.items.filter(item => item.unitType === 'PRODUCT').map(item => [item.unitId, item]))
    const resolved = requested.slice(0, MAX_PREFILL).filter(unitId => found.has(unitId))
    setRows(current => [
      ...resolved.filter(unitId => !current.some(row => row.unitType === 'PRODUCT' && row.unitId === unitId))
        .map(unitId => ({ unitType: 'PRODUCT' as const, unitId, receiptLineId: `PRODUCT:${unitId}`, label: found.get(unitId)?.unitName ?? unitId, pending: 1_000_000, include: true, qty: 1, unitPrice: '', taxCode: '', taxAmount: '', destination: null })),
      ...current
    ])
    setPrefillRemoved(requested.length - resolved.length)
    setPrefillPending(false)
  }, [mode, prefillCatalog.errorMessage, prefillCatalog.items, prefillCatalog.loading, prefillKey, prefillPending, show, thirdPartyId])

  useEffect(() => {
    if (!show || !thirdPartyId || mode !== 'RECEIVED') {return}
    setRows(pending.items.filter(item => !receiptId || item.receiptId === receiptId).map(item => ({
      receiptLineId: item.receiptLineId, label: `${item.unitName ?? item.unitId} · recepción #${item.receiptNumber}`, pending: item.pending,
      include: true, qty: item.pending, unitPrice: item.unitCost, taxCode: '', taxAmount: '', destination: null
    })))
  }, [pending.items, mode, receiptId, show, thirdPartyId])

  const setRow = (index: number, patch: Partial<Row>) => setRows(current => current.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  const selected = rows.filter(row => row.include && row.qty > 0)
  // El proveedor debe estar entre los activos cargados: uno precargado que no aparece (archivado o fuera de la lista) no se puede enviar.
  // La lista trae hasta 200 proveedores activos: uno fuera de ella se confirma por identificador.
  const supplierListed = suppliers.items.some(supplier => supplier.id === thirdPartyId)
  const supplierLookup = useThirdParty(show && thirdPartyId && !supplierListed && !suppliers.loading ? thirdPartyId : null)
  const supplierChecking = Boolean(thirdPartyId) && !supplierListed && (suppliers.loading || supplierLookup.loading)
  // Una compra directa exige proveedor activo. La mercancía ya recibida se puede facturar aunque
  // el proveedor se haya archivado después; el servidor aplica sus propias reglas.
  const supplierConfirmed = supplierListed || Boolean(supplierLookup.thirdParty && supplierLookup.thirdParty.isSupplier && (mode === 'RECEIVED' || supplierLookup.thirdParty.status === 'ACTIVE'))
  const valid = Boolean(!prefillPending && thirdPartyId && supplierConfirmed && docNumber.trim() && issueDate && selected.length && selected.every(row => row.destination && /^\d+(\.\d{1,2})?$/.test(row.unitPrice)))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (saving || !valid) {return}
    const header = {
      thirdPartyId, docKind, docPrefix: docPrefix.trim() || null, docNumber: docNumber.trim(), cufe: cufe.trim() || null, issueDate, dueDate: dueDate || null,
    }
    const fiscal = (row: Row) => ({ qty: row.qty, unitPrice: row.unitPrice, taxCode: row.taxCode || null, taxAmount: row.taxAmount.trim() || null, destination: row.destination! })
    const send = () => mode === 'DIRECT'
      ? registerDirectPurchase(requestKey.current, { ...header, lines: selected.map(row => ({ ...fiscal(row), unitType: row.unitType ?? 'PRODUCT', unitId: row.unitId! })) })
      : registerSupplierInvoice(requestKey.current, { ...header, lines: selected.map(row => ({ ...fiscal(row), receiptLineId: row.receiptLineId })) })
    let result: Awaited<ReturnType<typeof send>>
    setFormError('')
    try {
      result = await send()
    } catch {
      // La clave de reintento se conserva: repetir el envío sin cambiar el formulario no duplica la operación.
      setFormError('No se pudo confirmar el registro. Revisa la conexión y vuelve a intentarlo: mientras no cambies el formulario, el reintento no duplica la operación.')
      return
    }
    sendNotification({
      title: result?.success ? 'Factura registrada' : 'No se pudo registrar',
      description: result?.success ? `Total ${result.invoice?.total ?? ''} · IVA descontable ${result.invoice?.deductible ?? ''}` : (result?.message ?? 'Error inesperado'),
      backgroundColor: result?.success ? 'success' : 'error'
    })
    if (result?.success) {onClose()}
  }

  return (
    <AwesomeModal
      borderRadius='12px'
      btnCancel
      btnConfirm
      cancel='Cancelar'
      confirm='Registrar factura'
      customHeight='auto'
      disabled={saving || !valid}
      header
      hideOnConfirm={false}
      onConfirm={() => { const form = document.getElementById(formId); if (form instanceof HTMLFormElement) {form.requestSubmit()} }}
      onHide={onClose}
      padding={0}
      preventClose={saving}
      show={show}
      size={styles.dialog}
      title='Registrar factura de proveedor'
    >
      <form className={styles.dialogBody} id={formId} onSubmit={submit}>
        <label className={styles.field}><span>Flujo de compra</span><select value={mode} onChange={event => {setMode(event.target.value as 'RECEIVED' | 'DIRECT'); setRows([]); requestKey.current = newPurchaseRequestKey()}}><option value='RECEIVED'>Facturar mercancía recibida</option><option value='DIRECT'>Compra directa: recibir y facturar</option></select></label>
        {mode === 'DIRECT' && <Text color='gray-dark' size='sm'>Se registrará la entrada al inventario junto con la factura, en una sola operación.</Text>}
        <div className={styles.grid}>
          <label className={styles.field}>
            <span>Proveedor*</span>
            <select aria-label='Proveedor*' disabled={suppliers.loading} onChange={event => {setThirdPartyId(event.target.value); setRows([])}} required value={thirdPartyId}>
              <option value=''>Selecciona…</option>
              {thirdPartyId && !supplierListed && <option value={thirdPartyId}>{supplierChecking ? 'Confirmando proveedor…' : supplierLookup.thirdParty?.name ?? 'Proveedor no disponible'}</option>}
              {suppliers.items.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
          </label>
          {suppliers.loading && <p role='status'>Cargando proveedores…</p>}
          {thirdPartyId && !supplierConfirmed && !supplierChecking && !suppliers.errorMessage && <p role='alert' className={styles.error}>{supplierLookup.thirdParty ? 'El proveedor seleccionado está archivado. Restáuralo en Proveedores o elige otro para registrar la compra.' : 'El proveedor seleccionado no se pudo confirmar como activo. Elige otro proveedor para registrar la compra.'}</p>}
          {suppliers.errorMessage && <p role='alert' className={styles.error}>{suppliers.errorMessage} <Button type='button' onClick={() => {void suppliers.refetch()}}>Reintentar</Button></p>}
          <label className={styles.field}>
            <span>Tipo de documento*</span>
            <select onChange={event => setDocKind(event.target.value as SupplierDocKind)} value={docKind}>
              {(Object.keys(SUPPLIER_DOC_KIND_LABEL) as SupplierDocKind[]).map(kind => <option key={kind} value={kind}>{SUPPLIER_DOC_KIND_LABEL[kind]}</option>)}
            </select>
          </label>
          <label className={styles.field}><span>Prefijo</span><input maxLength={10} onChange={event => setDocPrefix(event.target.value)} value={docPrefix} /></label>
          <label className={styles.field}><span>Número*</span><input maxLength={30} onChange={event => setDocNumber(event.target.value)} required value={docNumber} /></label>
          <label className={styles.field}><span>Fecha de emisión*</span><input onChange={event => setIssueDate(event.target.value)} required type='date' value={issueDate} /></label>
          <label className={styles.field}><span>Vencimiento (vacío = plazo del proveedor)</span><input onChange={event => setDueDate(event.target.value)} type='date' value={dueDate} /></label>
        </div>
        <label className={styles.field}><span>CUFE / CUDE</span><input maxLength={120} onChange={event => setCufe(event.target.value)} value={cufe} /></label>

        <Text as='h4' size='md' weight='bold'>{mode === 'DIRECT' ? 'Productos de la compra' : 'Mercancía recibida por facturar'}</Text>
        {mode === 'DIRECT' && <div className={styles.history}>
          <label className={styles.field}>Buscar producto<input type='search' value={search} onChange={event => setSearch(event.target.value)} /></label>
          <select aria-label='Agregar producto a compra directa' value='' onChange={event => {
            const choices = [...catalog.items.map(item => ({ unitType: item.unitType, unitId: item.unitId, name: item.unitName ?? item.unitId })), ...(products as Array<{ pId: string, pName: string }>).map(item => ({ unitType: 'PRODUCT' as const, unitId: item.pId, name: item.pName }))]
            const item = choices.find(value => `${value.unitType}:${value.unitId}` === event.target.value)
            if (item && !rows.some(row => row.unitType === item.unitType && row.unitId === item.unitId)) {setRows(current => [...current, { unitType: item.unitType, unitId: item.unitId, receiptLineId: `${item.unitType}:${item.unitId}`, label: item.name, pending: 1000000, include: true, qty: 1, unitPrice: '', taxCode: '', taxAmount: '', destination: null }])}
          }}><option value=''>Agregar producto…</option><optgroup label='Catálogo del proveedor'>{catalog.items.map(item => <option key={item.id} value={`${item.unitType}:${item.unitId}`}>{item.unitName ?? item.unitId}</option>)}</optgroup><optgroup label='Catálogo general'>{(products as Array<{ pId: string, pName: string }>).map(item => <option key={item.pId} value={`PRODUCT:${item.pId}`}>{item.pName}</option>)}</optgroup></select>
        </div>}

        {prefillPending && !prefillCatalog.errorMessage && <p role='status'>Confirmando los productos seleccionados…</p>}
        {prefillPending && prefillCatalog.errorMessage && <p role='alert' className={styles.error}>No se pudieron confirmar los productos seleccionados. La compra no se puede registrar hasta confirmarlos. <Button type='button' onClick={() => {void prefillCatalog.refetch()}}>Reintentar</Button></p>}
        {prefillRemoved > 0 && <p role='alert' className={styles.error}>{prefillRemoved === 1 ? 'Se quitó 1 producto' : `Se quitaron ${prefillRemoved} productos`} de la selección: ya no {prefillRemoved === 1 ? 'está' : 'están'} en el catálogo de este proveedor o {prefillRemoved === 1 ? 'supera' : 'superan'} el máximo de {MAX_PREFILL} por compra.</p>}
        <div className={styles.tableScroll}><table className={styles.table}>
          <thead><tr><th aria-label='Incluir' /><th>Producto</th><th>Pendiente</th><th>Cantidad</th><th>Precio unitario (sin impuesto)</th><th>Impuesto</th><th>Impuesto facturado</th><th>Destinación</th></tr></thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={row.receiptLineId}>
                <td><input aria-label={`Incluir ${row.label}`} checked={row.include} onChange={event => setRow(index, { include: event.target.checked })} type='checkbox' /></td>
                <td>{row.label}</td>
                <td>{mode === 'DIRECT' ? '—' : row.pending}</td>
                <td><input aria-label={`Cantidad de ${row.label}`} max={row.pending} min={1} onChange={event => setRow(index, { qty: Math.min(row.pending, Math.max(0, Number.parseInt(event.target.value || '0', 10))) })} type='number' value={row.qty} /></td>
                <td><input aria-label={`Precio de ${row.label}`} inputMode='decimal' onChange={event => setRow(index, { unitPrice: event.target.value.replace(',', '.') })} value={row.unitPrice} /></td>
                <td>
                  <select aria-label={`Impuesto de ${row.label}`} onChange={event => setRow(index, { taxCode: event.target.value })} value={row.taxCode}>
                    {TAX_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </td>
                <td><input aria-label={`Impuesto facturado de ${row.label}`} inputMode='decimal' onChange={event => setRow(index, { taxAmount: event.target.value.replace(',', '.') })} placeholder='Calculado' value={row.taxAmount} /></td>
                <td>
                  <select aria-label={`Destinación de ${row.label}`} onChange={event => setRow(index, { destination: event.target.value ? event.target.value as PurchaseDestination : null })} value={row.destination ?? ''}>
                    {row.destination === null && <option value=''>Selecciona destinación</option>}
                    {DESTINATION_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </td>
              </tr>
            ))}
            {mode === 'RECEIVED' && thirdPartyId && !pending.loading && rows.length === 0 && <tr><td className={styles.empty} colSpan={8}>Este proveedor no tiene mercancía recibida pendiente de facturar</td></tr>}
          </tbody>
        </table></div>
        {formError && <p role='alert' className={styles.error}>{formError}</p>}
        <Text color='gray-dark' size='sm'>Si el impuesto de la factura difiere más de $1 del calculado, se rechaza para revisión. La diferencia entre el costo de la recepción y el facturado ajusta el inventario (y el costo de ventas por lo ya vendido).</Text>
      </form>
    </AwesomeModal>
  )
}
