'use client'

import {
  newPurchaseRequestKey,
  type PurchaseOrder,
  type PurchaseOrderInput,
  type PurchaseOrderLineInput,
  useProductsFood,
  useThirdParties
} from 'npm-pkg-hook'
import {
 AwesomeModal, Button, NumberFormat, Text
} from 'pkg-components'
import {
  type FormEvent, useEffect, useId, useRef, useState
} from 'react'

import styles from '../styles.module.css'
import { lineSubtotal } from './purchase-order-preview'
import formStyles from './PurchaseOrderForm.module.css'

/** Tributos del catálogo del backend (taxes/domain/tax-catalog.ts). El backend valida y calcula. */
export const TAX_OPTIONS = [
  { value: '', label: 'Sin impuesto' },
  { value: 'IVA_19', label: 'IVA 19%' },
  { value: 'IVA_5', label: 'IVA 5%' },
  { value: 'IVA_EXENTO', label: 'IVA exento' },
  { value: 'IVA_EXCLUIDO', label: 'Excluido de IVA' },
  { value: 'INC_8', label: 'INC 8%' },
  { value: 'INC_BOLSA', label: 'INC bolsa' },
  { value: 'NO_GRAVADO', label: 'No gravado' }
]

interface FormLine extends PurchaseOrderLineInput { name: string }

interface PurchaseOrderFormProps {
  order: PurchaseOrder | null
  show: boolean
  submitting: boolean
  onClose: () => void
  onSubmit: (input: PurchaseOrderInput, requestKey: string, order: PurchaseOrder | null) => Promise<boolean>
}

/** Crear o editar (borrador) una orden de compra. Totales e impuestos los calcula el backend. */
export const PurchaseOrderForm = ({ order, show, submitting, onClose, onSubmit }: PurchaseOrderFormProps) => {
  const formId = useId()
  const requestKey = useRef(newPurchaseRequestKey())
  const suppliers = useThirdParties({ role: 'SUPPLIER', limit: 200 })
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [formError, setFormError] = useState('')
  const [products, productState] = useProductsFood({ search: query || null, max: 20, callback: () => undefined })
  const [thirdPartyId, setThirdPartyId] = useState('')
  const [expectedDate, setExpectedDate] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<FormLine[]>([])

  useEffect(() => {
    if (!show) {return}
    requestKey.current = newPurchaseRequestKey()
    setSearch('')
    setFormError('')
    setThirdPartyId(order?.thirdPartyId ?? '')
    setExpectedDate(order?.expectedDate ?? '')
    setNotes(order?.notes ?? '')
    setLines(order?.lines.map(line => ({
      unitType: line.unitType, unitId: line.unitId, qty: line.qtyOrdered, unitPrice: line.unitPrice, taxCode: line.taxCode, description: line.description, name: line.unitName ?? line.unitId
    })) ?? [])
  }, [order, show])

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])

  const addProduct = (product: { pId: string, pName: string, taxCode?: string | null }) => {
    if (lines.length >= 200) {return}
    setLines(current => current.some(line => line.unitType === 'PRODUCT' && line.unitId === product.pId) ? current.map(line => line.unitType === 'PRODUCT' && line.unitId === product.pId ? { ...line, qty: line.qty + 1 } : line) : [...current, { unitType: 'PRODUCT', unitId: product.pId, qty: 1, unitPrice: '0', taxCode: product.taxCode ?? null, name: product.pName }])
    setSearch('')
  }
  const setLine = (index: number, patch: Partial<FormLine>) => setLines(current => current.map((line, i) => (i === index ? { ...line, ...patch } : line)))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting || !thirdPartyId || lines.length === 0 || amounts.some(amount => amount === null)) {return}
    setFormError('')
    const input: PurchaseOrderInput = { thirdPartyId, expectedDate: expectedDate || null, notes: notes || null, lines: lines.map(line => ({ unitType: line.unitType, unitId: line.unitId, qty: line.qty, unitPrice: line.unitPrice, taxCode: line.taxCode, description: line.description })) }
    try {
      if (await onSubmit(input, requestKey.current, order)) {onClose()}
    } catch { setFormError('No pudimos guardar la orden. Revisa la conexión e inténtalo de nuevo.') }
  }

  const amounts = lines.map(lineSubtotal)
  const subtotal = amounts.reduce<bigint>((sum, amount) => sum + (amount ?? BigInt(0)), BigInt(0))
  const valid = !!thirdPartyId && lines.length > 0 && amounts.every(amount => amount !== null)
  const lookup = productState as { loading?: boolean, error?: unknown }
  const searching = lookup.loading || search.trim() !== query
  const candidates = (products as Array<{ pId: string, pName: string, taxCode?: string | null }>)

  return (
    <AwesomeModal
      borderRadius='12px'
      footer={false}
      cancel='Cancelar'
      confirm={order ? 'Guardar cambios' : 'Crear orden'}
      customHeight='auto'
      header
      hideOnConfirm={false}
      onConfirm={() => { const form = document.getElementById(formId); if (form instanceof HTMLFormElement) {form.requestSubmit()} }}
      onHide={() => { if (!submitting) {onClose()} }}
      padding={0}
      show={show}
      size={formStyles.modal}
      title={order ? `Editar orden #${order.number}` : 'Nueva orden de compra'}
    >
      <form className={formStyles.form} id={formId} onSubmit={submit}>
        <div className={formStyles.body}>
          <div className={formStyles.intro}>
            <span className={formStyles.badge}>Borrador</span>
            <Text color='gray-dark' size='sm'>Define lo que vas a pedir. El inventario se actualiza cuando recibes la mercancía.</Text>
          </div>
          <fieldset className={formStyles.section} disabled={submitting}>
            <legend>Datos de la compra</legend>
            <div className={formStyles.grid}>
              <label className={formStyles.field}>
                <span>Proveedor <span aria-hidden='true'>*</span></span>
                <select onChange={event => setThirdPartyId(event.target.value)} required value={thirdPartyId}>
                  <option value=''>Selecciona un proveedor</option>
                  {suppliers.items.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name} · {supplier.docType} {supplier.docNumber}</option>)}
                </select>
              </label>
              <label className={formStyles.field}>
                <span>Fecha esperada <small>Opcional</small></span>
                <input onChange={event => setExpectedDate(event.target.value)} type='date' value={expectedDate} />
              </label>
            </div>
            <label className={formStyles.field}>
              <span>Notas para el proveedor <small>Opcional</small></span>
              <textarea maxLength={2000} onChange={event => setNotes(event.target.value)} placeholder='Horario de entrega, instrucciones o referencia de la compra…' rows={2} value={notes} />
            </label>
          </fieldset>
          <fieldset className={formStyles.section} disabled={submitting}>
            <legend>Productos <span className={formStyles.count}>{lines.length}</span></legend>
            <label className={formStyles.field}>
              <span>Buscar en el catálogo</span>
              <input autoComplete='off' name='productSearch' onChange={event => setSearch(event.target.value)} placeholder='Escribe el nombre del producto…' type='search' value={search} />
            </label>
            {search.trim() && <div className={formStyles.results} aria-live='polite'>
              {searching ? <p>Buscando productos…</p> : lookup.error ? <p role='alert'>No pudimos consultar el catálogo. Intenta buscar de nuevo.</p> : candidates.length === 0 ? <p>Sin resultados. Prueba con otro nombre.</p> : candidates.map(product => (
                <button disabled={lines.length >= 200} key={product.pId} onClick={() => addProduct(product)} type='button'>
                  <span>{product.pName}</span><strong>{lines.some(line => line.unitType === 'PRODUCT' && line.unitId === product.pId) ? '+ 1 unidad' : '+ Agregar'}</strong>
                </button>
              ))}
            </div>}
            {lines.length === 0 ? <div className={formStyles.empty}>
              <strong>Tu orden empieza aquí</strong><p>Busca y agrega los productos que necesitas comprar.</p><span>Después podrás definir cantidades, precios e impuestos.</span>
            </div> : <div className={formStyles.lines}>
              {lines.map((line, index) => (
                <article className={formStyles.line} key={`${line.unitType}:${line.unitId}`}>
                  <div className={formStyles.lineHeading}><strong>{index + 1}. {line.name}</strong><button aria-label={`Quitar ${line.name}`} className={styles.link} onClick={() => setLines(current => current.filter((_, i) => i !== index))} type='button'>Quitar</button></div>
                  <div className={formStyles.lineFields}>
                    <label className={formStyles.field}><span>Cantidad</span><input aria-label={`Cantidad de ${line.name}`} min={1} max={1000000} required onChange={event => setLine(index, { qty: Number(event.target.value) })} step={1} type='number' value={line.qty || ''} /></label>
                    <label className={formStyles.field}><span>Precio unitario sin impuesto</span><input aria-label={`Precio de ${line.name}`} inputMode='decimal' required pattern='[0-9]+([.,][0-9]{1,2})?' onChange={event => setLine(index, { unitPrice: event.target.value.replace(',', '.') })} value={line.unitPrice} /></label>
                    <label className={formStyles.field}><span>Impuesto</span><select aria-label={`Impuesto de ${line.name}`} onChange={event => setLine(index, { taxCode: event.target.value || null })} value={line.taxCode ?? ''}>{TAX_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                    <div className={formStyles.lineAmount}><span>Subtotal</span><strong><NumberFormat value={amounts[index]} /></strong></div>
                  </div>
                  {amounts[index] === null && <p className={styles.error} role='alert'>Usa una cantidad entera positiva y un precio válido con máximo dos decimales.</p>}
                  <details><summary>Referencia o nota del producto</summary><label className={formStyles.field}><span>Descripción para {line.name}</span><input maxLength={200} onChange={event => setLine(index, { description: event.target.value })} placeholder='Presentación, empaque o referencia del proveedor' value={line.description ?? ''} /></label></details>
                </article>
              ))}
            </div>}
          </fieldset>
          <aside className={formStyles.summary} aria-label='Resumen de la compra' aria-live='polite'>
            <div><strong>Resumen de la orden</strong><span>{lines.length} productos · {lines.reduce((sum, line) => sum + (Number.isSafeInteger(line.qty) ? line.qty : 0), 0)} unidades</span></div>
            <div className={formStyles.summaryAmount}><span>Subtotal sin impuestos</span><strong><NumberFormat value={amounts.some(amount => amount === null) ? null : subtotal} /></strong></div>
            <p>Los impuestos y el total estimado se calculan al guardar. El costo real se confirma con la factura del proveedor.</p>
          </aside>
          {formError && <p className={styles.error} role='alert'>{formError}</p>}
        </div>
        <footer className={formStyles.footer}>
          <span className={styles.muted}>{!thirdPartyId ? 'Selecciona un proveedor para continuar' : lines.length === 0 ? 'Agrega al menos un producto' : 'Se guardará como borrador'}</span>
          <div><Button disabled={submitting} onClick={onClose} type='button'>Cancelar</Button><Button primary disabled={submitting || !valid} loading={submitting} type='submit'>{submitting ? 'Guardando…' : order ? 'Guardar cambios' : 'Crear orden'}</Button></div>
        </footer>
      </form>
    </AwesomeModal>
  )
}
