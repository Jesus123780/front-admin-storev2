'use client'

import { useApolloClient } from '@apollo/client'
import {
  newPurchaseRequestKey, type ReceivedFiscalDocument, type SupplierInvoiceTaxPreviewInput, useInventoryValuations, usePendingReceiptLines, useProductsFood, useSupplierInvoiceMutations, useSupplierInvoiceTaxPreview, useSupplierProducts,
useThirdParty
} from 'npm-pkg-hook'
import {
  AwesomeModal, Button, StepsNav, type StepsNavStatus, Text
} from 'pkg-components'
import {
  useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { noticeLink } from '../../../utils/routes/noticeLinks'
import { QuickSupplierDialog } from '../components/QuickSupplierDialog'
import { businessToday, money } from './invoice-format'
import { DocumentStep } from './register/DocumentStep'
import {
  type DraftHeader, type DraftRow, emptyHeader, headerErrors, lineBaseMinor, PRICE_PATTERN, type PurchaseFlow, rowErrors, selectedRows, stepStates, vatResponsibleAt
} from './register/invoice-draft'
import { LinesStep, type ProductChoice } from './register/LinesStep'
import { compareWithXml, needsXmlConfirmation } from './register/received-xml'
import { ReceivedLines, ReceivedXml } from './register/ReceivedXml'
import { ReviewStep } from './register/ReviewStep'
import { SupplierStep, type SupplierStepLinks } from './register/SupplierStep'
import { type UnvaluedProduct, ValuationRequiredNotice } from './register/ValuationRequiredNotice'
import styles from './register/wizard.module.css'

const MAX_PREFILL = 500
const PREVIEW_DEBOUNCE_MS = 400
const STEP_TITLES = ['Proveedor', 'Documento', 'Mercancía', 'Revisión'] as const
const LAST_STEP = STEP_TITLES.length - 1

/** Códigos del backend que corresponden a datos del documento: el error se muestra en el paso 2. */
const DOCUMENT_CODES = new Set(['PURCHASE_INVOICE_DUPLICATE', 'PURCHASE_INVOICE_NUMBER_INVALID', 'PURCHASE_INVOICE_PREFIX_INVALID', 'PURCHASE_INVOICE_CUFE_INVALID', 'PURCHASE_INVOICE_DATE_INVALID', 'PURCHASE_INVOICE_DATE_FUTURE', 'PURCHASE_INVOICE_DUE_INVALID', 'PURCHASE_INVOICE_DOC_KIND_INVALID'])

/** Registrar la factura del proveedor sobre lo recibido. El backend resuelve el IVA descontable y ajusta el costo. */
export type InvoicePrefill =
  | { thirdPartyId: string, unitIds: string[] }
  | { thirdPartyId: string, receiptId: string }
  /** Desde «subir existencias»: una unidad concreta; el proveedor se elige aquí. */
  | { unit: { unitType: 'PRODUCT' | 'EXTRA', unitId: string, name: string } }

const directRow = (unitType: 'PRODUCT' | 'EXTRA', unitId: string, label: string): DraftRow => ({
  key: `${unitType}:${unitId}`, unitType, unitId, receiptLineId: `${unitType}:${unitId}`, receiptNumber: null, label, reference: null, pending: null, receivedCost: null,
  include: true, qty: 1, unitPrice: '', taxCode: '', taxAmount: '', destination: null
})

/**
 * Asistente de registro de facturas de proveedor en cuatro pasos (proveedor, documento, mercancía, revisión).
 * Conserva los datos al navegar, valida cada paso antes de avanzar y evita registros duplicados.
 * @param props
 * @param props.show
 * @param props.onClose
 * @param props.prefill
 * @returns Modal del asistente.
 */
export const InvoiceForm = ({ show, onClose, prefill }: { show: boolean, onClose: () => void, prefill?: InvoicePrefill | null }) => {
  const { sendNotification } = useContext(Context)
  const client = useApolloClient()
  const { canOperation } = useAccess()
  const today = businessToday()
  const requestKey = useRef(newPurchaseRequestKey())
  const submitting = useRef(false)
  const stepHeading = useRef<HTMLHeadingElement>(null)
  const [step, setStep] = useState(0)
  const [attempted, setAttempted] = useState<boolean[]>([false, false, false, false])
  const [thirdPartyId, setThirdPartyId] = useState(prefill && 'thirdPartyId' in prefill ? prefill.thirdPartyId : '')
  const [mode, setMode] = useState<PurchaseFlow>(prefill && !('receiptId' in prefill) ? 'DIRECT' : 'RECEIVED')
  const [search, setSearch] = useState('')
  const [header, setHeader] = useState<DraftHeader>(emptyHeader)
  const [rows, setRows] = useState<DraftRow[]>([])
  const [received, setReceived] = useState<ReceivedFiscalDocument | null>(null)
  /** Diferencias con el XML que alguien ya revisó: si cambia algún dato hay que volver a confirmar. */
  const [confirmedXml, setConfirmedXml] = useState<string | null>(null)
  const [formError, setFormError] = useState('')
  const [supplierDialog, setSupplierDialog] = useState<'create' | 'edit' | null>(null)
  // Tras un conflicto de idempotencia la factura pudo quedar registrada: no se permite reenviar hasta cerrar y revisar Facturas.
  const [conflictLocked, setConflictLocked] = useState(false)
  const [serverFieldErrors, setServerFieldErrors] = useState<Partial<Record<keyof DraftHeader, string>>>({})
  // Cada intento de avanzar con problemas en la mercancía lleva el foco al primero.
  const [linesFocusSignal, setLinesFocusSignal] = useState(0)
  const [products] = useProductsFood({ search: search || null, max: 20, callback: () => undefined })
  const catalog = useSupplierProducts({ thirdPartyId: thirdPartyId || null }, !show || !thirdPartyId || mode !== 'DIRECT')
  const pending = usePendingReceiptLines(show && mode === 'RECEIVED' ? thirdPartyId || null : null)
  const { registerSupplierInvoice, registerDirectPurchase, saving } = useSupplierInvoiceMutations()
  const directPrefill = prefill && 'unitIds' in prefill ? prefill : null
  // El prefill se identifica por contenido: otro objeto con los mismos datos no reinicia lo escrito ni la clave de idempotencia.
  const prefillUnit = prefill && 'unit' in prefill ? prefill.unit : null
  const prefillKey = !prefill ? '' : 'unit' in prefill ? `UNIT:${prefill.unit.unitType}:${prefill.unit.unitId}` : 'unitIds' in prefill ? `DIRECT:${prefill.thirdPartyId}:${prefill.unitIds.join(',')}` : `RECEIPT:${prefill.thirdPartyId}:${prefill.receiptId}`
  const prefillRef = useRef(prefill)
  prefillRef.current = prefill
  const prefillIds = [...new Set(directPrefill?.unitIds ?? [])].slice(0, MAX_PREFILL)
  // Consulta específica: el catálogo general del proveedor solo trae las primeras 500 filas.
  const prefillCatalog = useSupplierProducts({ thirdPartyId: directPrefill?.thirdPartyId ?? null, unitType: 'PRODUCT', unitIds: prefillIds }, !show || prefillIds.length === 0)
  const [prefillPending, setPrefillPending] = useState(Boolean(directPrefill))
  const [prefillRemoved, setPrefillRemoved] = useState(0)
  const receiptId = prefill && 'receiptId' in prefill && thirdPartyId === prefill.thirdPartyId ? prefill.receiptId : null

  // Modalidades que el usuario puede registrar (el backend vuelve a validar el permiso).
  const flows = useMemo<PurchaseFlow[]>(() => {
    const allowed: PurchaseFlow[] = []
    if (canOperation('registerSupplierInvoice')) {allowed.push('RECEIVED')}
    if (canOperation('registerDirectPurchase')) {allowed.push('DIRECT')}
    return allowed.length ? allowed : ['RECEIVED']
  }, [canOperation])

  useEffect(() => {
    if (!show) {return}
    requestKey.current = newPurchaseRequestKey()
    submitting.current = false
    setConflictLocked(false)
    const source = prefillRef.current
    const catalogPrefill = Boolean(source && 'unitIds' in source)
    const unit = source && 'unit' in source ? source.unit : null
    setPrefillPending(catalogPrefill); setPrefillRemoved(0); setFormError(''); setServerFieldErrors({}); setReceived(null); setConfirmedXml(null)
    setMode(catalogPrefill || unit ? 'DIRECT' : 'RECEIVED'); setSearch(''); setThirdPartyId(source && 'thirdPartyId' in source ? source.thirdPartyId : ''); setHeader(emptyHeader())
    setAttempted([false, false, false, false])
    // Con proveedor y mercancía ya definidos (desde una recepción o el catálogo) se empieza por el documento.
    setStep(source && !unit ? 1 : 0)
    // Las líneas precargadas se agregan solo cuando el catálogo del proveedor las confirma; una unidad concreta ya viene elegida.
    setRows(unit ? [directRow(unit.unitType, unit.unitId, unit.name)] : [])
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
      ...resolved.filter(unitId => !current.some(row => row.key === `PRODUCT:${unitId}`)).map(unitId => directRow('PRODUCT', unitId, found.get(unitId)?.unitName ?? unitId)),
      ...current
    ])
    setPrefillRemoved(requested.length - resolved.length)
    setPrefillPending(false)
  }, [mode, prefillCatalog.errorMessage, prefillCatalog.items, prefillCatalog.loading, prefillKey, prefillPending, show, thirdPartyId])

  useEffect(() => {
    if (!show || !thirdPartyId || mode !== 'RECEIVED') {return}
    setRows(current => pending.items.filter(item => !receiptId || item.receiptId === receiptId).map(item => {
      // Lo que el usuario ya escribió en una línea se conserva cuando la lista se actualiza.
      const previous = current.find(row => row.key === item.receiptLineId)
      return previous
        ? { ...previous, pending: item.pending, qty: Math.min(previous.qty, item.pending) }
        : {
            key: item.receiptLineId, unitType: item.unitType, unitId: item.unitId, receiptLineId: item.receiptLineId, receiptNumber: item.receiptNumber,
            label: item.unitName ?? item.unitId, reference: null, pending: item.pending, receivedCost: item.unitCost,
            include: true, qty: item.pending, unitPrice: item.unitCost, taxCode: '', taxAmount: '', destination: null
          }
    }))
  }, [pending.items, mode, receiptId, show, thirdPartyId])

  // Proveedor: se confirma por identificador. La mercancía ya recibida se puede facturar aunque el proveedor
  // se haya archivado después; una compra directa exige proveedor activo. El servidor aplica sus propias reglas.
  const supplierLookup = useThirdParty(show && thirdPartyId ? thirdPartyId : null)
  const supplier = supplierLookup.thirdParty?.id === thirdPartyId ? supplierLookup.thirdParty : null
  const supplierChecking = Boolean(thirdPartyId) && supplierLookup.loading && !supplier
  const supplierConfirmed = Boolean(supplier && supplier.isSupplier && (mode === 'RECEIVED' || supplier.status === 'ACTIVE'))
  const supplierProblem = !thirdPartyId || supplierChecking || supplierConfirmed
    ? null
    : supplier ? 'El proveedor seleccionado está archivado. Restáuralo en Proveedores o elige otro para registrar la compra.' : 'El proveedor seleccionado no se pudo confirmar como activo. Elige otro proveedor para registrar la compra.'

  const selected = selectedRows(rows)
  const headerIssues = { ...headerErrors(header, today), ...serverFieldErrors }
  const lineIssues = rowErrors(rows)

  // Vista previa tributaria (servidor) con debounce: misma tarifa, tolerancia y tratamiento que el registro.
  const previewSource = useMemo<SupplierInvoiceTaxPreviewInput | null>(() => {
    const lines = selected.filter(row => lineBaseMinor(row) !== null && (!row.taxAmount || PRICE_PATTERN.test(row.taxAmount)))
    if (!thirdPartyId || lines.length === 0) {return null}
    return {
      thirdPartyId, docKind: header.docKind, issueDate: header.issueDate && header.issueDate <= today ? header.issueDate : today,
      lines: lines.map(row => ({ key: row.key, qty: row.qty, unitPrice: row.unitPrice, taxCode: row.taxCode || null, taxAmount: row.taxAmount || null, destination: row.destination }))
    }
  }, [header.docKind, header.issueDate, selected, thirdPartyId, today])
  const previewSignature = JSON.stringify(previewSource)
  const [previewInput, setPreviewInput] = useState<SupplierInvoiceTaxPreviewInput | null>(null)
  useEffect(() => {
    const timer = window.setTimeout(() => setPreviewInput(previewSignature === 'null' ? null : JSON.parse(previewSignature) as SupplierInvoiceTaxPreviewInput), PREVIEW_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [previewSignature])
  const canPreview = canOperation('supplierInvoiceTaxPreview', 'QUERY')
  const taxPreview = useSupplierInvoiceTaxPreview(show && canPreview ? previewInput : null)
  const previewLines = useMemo(() => new Map((taxPreview.preview?.lines ?? []).map(line => [line.key, line])), [taxPreview.preview])
  const taxIssueCodes = selected.flatMap(row => previewLines.get(row.key)?.issue ?? [])
  const taxIssues = taxIssueCodes.length
  const previewCurrent = previewSignature === JSON.stringify(previewInput)
  // Responsabilidad de IVA del proveedor: la de la vista previa (servidor) o, sin ella, la versión del perfil vigente a la emisión.
  // La vista previa solo vale si corresponde al proveedor y datos actuales (tras el debounce puede ser la anterior).
  const previewVat = previewCurrent && previewInput?.thirdPartyId === thirdPartyId ? taxPreview.preview?.supplierVatResponsible ?? null : null
  const vatDate = header.issueDate || today
  const profileVat = supplier ? vatResponsibleAt(supplierLookup.profiles ?? [], vatDate) : null
  // Sin historial de perfiles (p. ej. sin permiso para leerlo), el perfil actual solo sirve si la emisión es hoy.
  const supplierVatResponsible = previewVat ?? profileVat ?? (supplier && vatDate === today ? supplier.currentProfile?.vatResponsible ?? null : null)
  const supplierHref = thirdPartyId ? `/suppliers?${new URLSearchParams({ supplier: thirdPartyId })}` : null
  const refetchSupplier = supplierLookup.refetch
  const refetchPreview = taxPreview.refetch
  const supplierTaxIssue = taxIssueCodes.some(code => code === 'PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE' || code === 'PURCHASE_SUPPLIER_PROFILE_MISSING') || supplierVatResponsible === false
  // Al volver de corregir la información tributaria del proveedor en otra pestaña, se recalcula sin perder lo escrito.
  useEffect(() => {
    if (!show || !supplierTaxIssue) {return}
    const onFocus = () => { void Promise.all([refetchSupplier?.(), refetchPreview?.()]).catch(() => undefined) }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refetchPreview, refetchSupplier, show, supplierTaxIssue])

  // Compra directa: el servidor rechaza (VALUATION_OPENING_REQUIRED) unidades que suman a existencias sin costo; se avisa antes de enviar.
  const valuationUnits = useMemo(() => (mode === 'DIRECT'
    ? selected.flatMap(row => (row.unitId ? [{ unitType: row.unitType ?? 'PRODUCT' as const, unitId: row.unitId }] : []))
    : []), [mode, selected])
  const valuations = useInventoryValuations(valuationUnits, !show || !canOperation('inventoryValuations', 'QUERY'))
  const unvalued = useMemo<UnvaluedProduct[]>(() => {
    const byUnit = new Map(valuations.items.map(item => [`${item.unitType}:${item.unitId}`, item]))
    // Una vez por unidad: el mismo producto puede ir en varias líneas.
    return [...new Map(selected.map(row => [`${row.unitType ?? 'PRODUCT'}:${row.unitId}`, row])).entries()].flatMap(([key, row]) => {
      const valuation = row.unitId ? byUnit.get(key) : undefined
      return valuation && !valuation.opened && valuation.qtyOnHand > 0 ? [{ unitType: valuation.unitType, unitId: valuation.unitId, label: row.label, units: valuation.qtyOnHand }] : []
    })
  }, [selected, valuations.items])
  const refetchValuations = valuations.refetch
  // Al volver de registrar el costo en otra pestaña, el aviso se actualiza solo.
  useEffect(() => {
    if (unvalued.length === 0) {return}
    const onFocus = () => { void refetchValuations().catch(() => undefined) }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refetchValuations, unvalued.length])
  const valuationBlocker = unvalued.length ? 'Falta el costo de las unidades que ya tenías' : null

  const states = stepStates({ flow: mode, thirdPartyId, supplierConfirmed, supplierChecking, header, rows, today, prefillPending, taxIssues, taxIssueCodes })
  const firstIncomplete = states.slice(0, LAST_STEP).findIndex(state => !state.complete)
  const reachable = firstIncomplete === -1 ? LAST_STEP : firstIncomplete
  const previewReady = previewCurrent && !taxPreview.loading
  const xmlTotals = canPreview && previewReady && !taxPreview.errorMessage ? taxPreview.preview : null
  const xmlComparison = received && (!canPreview || previewReady) ? compareWithXml(received, header, xmlTotals) : null
  const xmlCheck = xmlComparison && (needsXmlConfirmation(xmlComparison) || xmlComparison.rounding.length > 0) ? xmlComparison : null
  // Lleva también el encabezado y las líneas: sin vista previa sus cambios no se ven en la comparación.
  const xmlSignature = xmlCheck && needsXmlConfirmation(xmlCheck) ? JSON.stringify([received?.code, xmlCheck, header, previewSignature]) : null
  const xmlBlocker = xmlSignature !== null && confirmedXml !== xmlSignature ? 'Revisa la comparación con el XML y confírmala' : null
  const ready = firstIncomplete === -1 && states[LAST_STEP].blocker === null && !valuationBlocker && !xmlBlocker && (!canPreview || previewReady)
  const statuses: StepsNavStatus[] = STEP_TITLES.map((_, index) => {
    if (index === step) {return 'current'}
    if (index > reachable) {return 'blocked'}
    if (attempted[index] && !states[index].complete) {return 'error'}
    return index < step || states[index].complete ? 'completed' : 'pending'
  })

  useEffect(() => { if (show) {stepHeading.current?.focus()} }, [show, step])

  const goTo = (target: number) => {
    if (saving || target === step) {return}
    if (target > step) {
      // Avanzar exige completos todos los pasos anteriores al destino (también los previos al actual,
      // p. ej. un proveedor precargado que no se confirma); el primero incompleto se marca y se muestra.
      const index = states.slice(0, target).findIndex(state => !state.complete)
      if (index !== -1) {
        setAttempted(current => current.map((value, i) => (i === index ? true : value)))
        setStep(index)
        if (index === 2) {setLinesFocusSignal(value => value + 1)}
        return
      }
    }
    setStep(target)
  }

  const changeMode = (next: PurchaseFlow) => {
    if (next === mode) {return}
    // La unidad con la que se abrió la compra no se pierde al ir y volver entre modalidades.
    setMode(next); setRows(next === 'DIRECT' && prefillUnit ? [directRow(prefillUnit.unitType, prefillUnit.unitId, prefillUnit.name)] : []); requestKey.current = newPurchaseRequestKey()
  }

  const changeSupplier = (id: string | null) => {
    // Lo leído del XML es de la factura de otro proveedor.
    if (received && id !== thirdPartyId) { setReceived(null); setHeader(emptyHeader()) }
    // Las líneas dependen del proveedor, salvo la unidad con la que se abrió la compra.
    setThirdPartyId(id ?? ''); setRows(current => (mode === 'DIRECT' && prefillUnit ? current.filter(row => row.key === `${prefillUnit.unitType}:${prefillUnit.unitId}`) : [])); requestKey.current = newPurchaseRequestKey()
  }

  const setRow = useCallback((key: string, patch: Partial<DraftRow>) => setRows(current => current.map(row => (row.key === key ? { ...row, ...patch } : row))), [])
  const removeRow = useCallback((key: string) => setRows(current => current.filter(row => row.key !== key)), [])

  const productChoices = useMemo<ProductChoice[]>(() => {
    const seen = new Set<string>()
    const list: ProductChoice[] = []
    for (const item of catalog.items) {
      const key = `${item.unitType}:${item.unitId}`
      if (!seen.has(key)) { seen.add(key); list.push({ unitType: item.unitType, unitId: item.unitId, name: item.unitName ?? item.unitId, group: 'Catálogo del proveedor' }) }
    }
    for (const item of products as Array<{ pId: string, pName: string }>) {
      const key = `PRODUCT:${item.pId}`
      if (!seen.has(key)) { seen.add(key); list.push({ unitType: 'PRODUCT', unitId: item.pId, name: item.pName, group: 'Catálogo general' }) }
    }
    const term = search.trim().toLowerCase()
    return term ? list.filter(choice => choice.group === 'Catálogo general' || choice.name.toLowerCase().includes(term)) : list
  }, [catalog.items, products, search])

  const submit = async () => {
    if (submitting.current || saving || !ready || conflictLocked) {return}
    submitting.current = true
    const input = {
      thirdPartyId, docKind: header.docKind, docPrefix: header.docPrefix.trim() || null, docNumber: header.docNumber.trim(), cufe: header.cufe.trim() || null, issueDate: header.issueDate, dueDate: header.dueDate || null
    }
    const fiscal = (row: DraftRow) => ({ qty: row.qty, unitPrice: row.unitPrice, taxCode: row.taxCode || null, taxAmount: row.taxAmount.trim() || null, destination: row.destination! })
    const send = () => mode === 'DIRECT'
      ? registerDirectPurchase(requestKey.current, { ...input, lines: selected.map(row => ({ ...fiscal(row), unitType: row.unitType ?? 'PRODUCT', unitId: row.unitId! })) })
      : registerSupplierInvoice(requestKey.current, { ...input, lines: selected.map(row => ({ ...fiscal(row), receiptLineId: row.receiptLineId })) })
    let result: Awaited<ReturnType<typeof send>>
    setFormError('')
    try {
      result = await send()
    } catch {
      // La clave de reintento se conserva: repetir el envío sin cambiar el formulario no duplica la operación.
      setFormError('No se pudo confirmar el registro. Revisa la conexión y vuelve a intentarlo: mientras no cambies el formulario, el reintento no duplica la operación.')
      submitting.current = false
      return
    }
    submitting.current = false
    if (result?.success) {
      sendNotification({ title: 'Factura registrada', description: `Total ${money(result.invoice?.total)} · IVA descontable ${money(result.invoice?.deductible)}`, link: noticeLink.payables(result.invoice?.thirdPartyId), backgroundColor: 'success' })
      onClose()
      return
    }
    if (result?.code === 'PURCHASE_IDEMPOTENCY_CONFLICT') {
      // La clave ya se usó con otros datos tras un intento sin respuesta: esa factura pudo quedar registrada.
      const conflict = 'Esta factura pudo quedar registrada con los datos anteriores. Revisa Facturas antes de registrarla de nuevo.'
      setConflictLocked(true)
      void client.refetchQueries({ include: ['supplierInvoices', 'supplierPayables', 'pendingReceiptLines', 'goodsReceipts'] }).catch(() => undefined)
      sendNotification({ title: 'Revisa Facturas', description: conflict, backgroundColor: 'warning' })
      setFormError(conflict)
      return
    }
    const message = result?.code === 'VALUATION_OPENING_REQUIRED'
      ? 'Algún producto ya tenía unidades sin costo registrado. Registra ese costo en Compras › Valoración del inventario y vuelve a intentarlo.'
      : result?.message ?? 'Error inesperado'
    if (result?.code === 'VALUATION_OPENING_REQUIRED') {void refetchValuations().catch(() => undefined)}
    sendNotification({ title: 'No se pudo registrar', description: message, backgroundColor: 'error' })
    setFormError(message)
    if (result?.code && DOCUMENT_CODES.has(result.code)) {
      const field: keyof DraftHeader = result.code.includes('PREFIX') ? 'docPrefix' : result.code.includes('CUFE') ? 'cufe' : result.code.includes('DUE') ? 'dueDate' : result.code.includes('DATE') ? 'issueDate' : result.code.includes('KIND') ? 'docKind' : 'docNumber'
      setServerFieldErrors({ [field]: message })
      setAttempted(current => current.map((value, i) => (i === 1 ? true : value)))
      setStep(1)
    }
  }

  const blocker = step < LAST_STEP ? (attempted[step] ? states[step].blocker : null) : (states[LAST_STEP].blocker ?? (firstIncomplete !== -1 ? states[firstIncomplete].blocker : valuationBlocker ?? xmlBlocker))
  const pendingForStep = useMemo(() => ({ loading: pending.loading, items: pending.items }), [pending.items, pending.loading])
  // Consultar, corregir o crear el proveedor sin salir del asistente; cada acción respeta su permiso.
  const canReadSuppliers = canOperation('thirdParties', 'QUERY')
  const supplierLinks = useMemo<SupplierStepLinks>(() => ({
    supplierHref: canReadSuppliers ? supplierHref : null,
    receiptHref: canOperation('goodsReceipts', 'QUERY') && canOperation('goodsReceipt', 'QUERY') ? receipt => `/purchases/receipts?${new URLSearchParams({ receipt })}` : null,
    ordersHref: canOperation('purchaseOrders', 'QUERY') ? '/purchases/orders' : null,
    onEditSupplier: canOperation('updateThirdParty') ? () => setSupplierDialog('edit') : null,
    onCreateSupplier: canOperation('createThirdParty') ? () => setSupplierDialog('create') : null
  }), [canOperation, canReadSuppliers, supplierHref])
  const nextStepTitle = STEP_TITLES[step + 1]?.toLowerCase()
  const supplierMissing = step === 0 && !thirdPartyId

  return (
    <>
    <AwesomeModal
      borderRadius='16px'
      customHeight='auto'
      footer={false}
      header
      onHide={onClose}
      padding={0}
      preventClose={saving}
      show={show}
      size={styles.modal}
      title='Registrar factura de proveedor'
    >
      <form
        className={styles.form}
        noValidate
        onSubmit={event => {
          event.preventDefault()
          if (supplierMissing) {
            // El botón se ve deshabilitado (aria-disabled) pero recibe el clic para explicar por qué no avanza.
            setAttempted(current => current.map((value, i) => (i === 0 ? true : value)))
            sendNotification({ title: 'Selecciona el proveedor', description: 'Elige el proveedor de la factura para continuar al documento.', backgroundColor: 'warning' })
            return
          }
          if (step < LAST_STEP) {goTo(step + 1)} else {void submit()}
        }}
      >
        <div className={styles.nav}>
          <StepsNav active={step} ariaLabel='Pasos del registro' busy={saving} onSelect={goTo} statuses={statuses} steps={[...STEP_TITLES]} />
        </div>
        {/* Con proveedor elegido el paso 1 se ajusta a su contenido; sin él se reserva espacio para la lista del selector. */}
        <div className={step === 0 && thirdPartyId ? `${styles.body} ${styles.bodyFit}` : styles.body}>
          <h3 className={styles.srOnly} ref={stepHeading} tabIndex={-1}>{`Paso ${step + 1} de ${STEP_TITLES.length}: ${STEP_TITLES[step]}`}</h3>
          {step === 0 && (
            <SupplierStep
              checking={supplierChecking}
              disabled={saving}
              flow={mode}
              flows={flows}
              onFlow={changeMode}
              links={supplierLinks}
              onSupplier={changeSupplier}
              pending={mode === 'RECEIVED' && thirdPartyId ? pendingForStep : null}
              supplier={supplier}
              supplierProblem={supplierProblem}
              thirdPartyId={thirdPartyId}
              vatLoading={supplierLookup.loading || (canPreview && taxPreview.loading)}
              vatResponsible={supplierVatResponsible}
            />
          )}
          {/* Al cerrar o cambiar de proveedor se desmonta: una lectura en curso no puede llenar otra factura. */}
          {show && step === 1 && canOperation('readReceivedFiscalDocument', 'QUERY') && (
            <ReceivedXml
              key={thirdPartyId}
              disabled={saving || !supplier}
              document={received}
              onClear={() => { setReceived(null); setHeader(emptyHeader()) }}
              onRead={(document, next) => { setReceived(document); setHeader(next); setServerFieldErrors({}) }}
              supplierDocNumber={supplier?.docNumber ?? null}
              today={today}
            />
          )}
          {step === 1 && (
            <DocumentStep
              disabled={saving}
              errors={headerIssues}
              header={header}
              onChange={patch => {
                setHeader(current => ({ ...current, ...patch }))
                setServerFieldErrors(current => {
                  const next = { ...current }
                  for (const key of Object.keys(patch) as Array<keyof DraftHeader>) {delete next[key]}
                  return next
                })
              }}
              showErrors={attempted[1] || Object.keys(serverFieldErrors).length > 0}
              termDays={supplier ? supplier.paymentTermDays ?? 0 : null}
              today={today}
            />
          )}
          {step === 2 && received && <ReceivedLines document={received} />}
          {step === 2 && (
            <LinesStep
              disabled={saving}
              errors={lineIssues}
              flow={mode}
              loading={mode === 'RECEIVED' && pending.loading}
              messages={{ prefillPending, prefillError: prefillCatalog.errorMessage ?? null, onPrefillRetry: () => { void prefillCatalog.refetch() }, prefillRemoved, maxPrefill: MAX_PREFILL }}
              onAddProduct={choice => {
                if (!rows.some(row => row.key === `${choice.unitType}:${choice.unitId}`)) {setRows(current => [...current, directRow(choice.unitType, choice.unitId, choice.name)])}
              }}
              onProductSearch={setSearch}
              onRemove={removeRow}
              onRow={setRow}
              previewLines={previewLines}
              productChoices={productChoices}
              productsLoading={false}
              rows={rows}
              showErrors={attempted[2]}
              supplierSelected={Boolean(thirdPartyId)}
              supplierVatResponsible={supplierVatResponsible}
              supplierHref={supplierHref}
              focusSignal={linesFocusSignal}
              preview={canPreview ? taxPreview.preview : null}
              onRetryTax={() => { void Promise.resolve(refetchPreview?.()).catch(() => undefined) }}
              previewLoading={canPreview && (taxPreview.loading || !previewCurrent)}
              taxCalculation={!canPreview ? 'UNAVAILABLE' : taxPreview.loading || !previewCurrent ? 'LOADING' : taxPreview.errorMessage ? 'ERROR' : 'READY'}
              tolerance={taxPreview.preview?.tolerance ?? null}
            />
          )}
          {step === LAST_STEP && (
            <ReviewStep
              flow={mode}
              formError={formError}
              header={header}
              onEdit={goTo}
              onRetryPreview={canPreview ? () => { void taxPreview.refetch() } : undefined}
              preview={canPreview ? taxPreview.preview : null}
              previewError={canPreview ? taxPreview.errorMessage : 'Sin permiso para calcular el resumen; el total lo calcula el servidor al registrar.'}
              previewLoading={taxPreview.loading || !previewCurrent}
              rows={selected}
              supplier={supplier}
              onConfirmXml={confirmed => { setConfirmedXml(confirmed ? xmlSignature : null) }}
              xmlCheck={xmlCheck}
              xmlConfirmed={xmlCheck !== null && !xmlBlocker}
            />
          )}
          {(step === 2 || step === LAST_STEP) && <ValuationRequiredNotice checking={valuations.loading} onRecheck={() => { void refetchValuations().catch(() => undefined) }} products={unvalued} />}
          {step < LAST_STEP && formError && <p className={styles.alert} role='alert'>{formError}</p>}
        </div>
        <footer className={styles.footer}>
          <div aria-live='polite' className={styles.footerStatus}>
            {blocker
              ? <Text color='error' size='sm'>{blocker}</Text>
              : <Text color='gray-dark' size='sm'>Paso {step + 1} de {STEP_TITLES.length}</Text>}
          </div>
          <div className={styles.footerActions}>
            {step > 0
              ? <Button disabled={saving} onClick={() => goTo(step - 1)} type='button'>Atrás</Button>
              : <Button disabled={saving} onClick={onClose} type='button'>Cancelar</Button>}
            {step < LAST_STEP
              ? <Button aria-disabled={supplierMissing} primary type='submit'>{`Continuar a ${nextStepTitle}`}</Button>
              : <Button disabled={saving || !ready || conflictLocked} loading={saving} primary type='submit'>{saving ? 'Registrando…' : 'Registrar factura'}</Button>}
          </div>
        </footer>
      </form>
    </AwesomeModal>
    {show && supplierDialog && (
      <QuickSupplierDialog
        canReadProfiles={canOperation('thirdPartyTaxProfiles', 'QUERY')}
        canScheduleProfile={canOperation('scheduleThirdPartyTaxProfile')}
        onClose={() => setSupplierDialog(null)}
        onCreated={created => { setSupplierDialog(null); changeSupplier(created.id) }}
        // La ficha y la vista previa tributaria se vuelven a consultar: el IVA mostrado sale siempre del servidor.
        onUpdated={() => { void Promise.all([refetchSupplier?.(), refetchPreview?.()]).catch(() => undefined) }}
        open
        supplier={supplierDialog === 'edit' ? supplier : null}
      />
    )}
    </>
  )
}
