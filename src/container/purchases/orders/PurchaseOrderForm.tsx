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
 AwesomeModal, InputHooks, Text 
} from 'pkg-components'
import {
  type FormEvent, useEffect, useId, useRef, useState
} from 'react'

import styles from '../styles.module.css'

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
  const [products] = useProductsFood({ search: search.trim() || null, max: 20, callback: () => undefined })
  const [thirdPartyId, setThirdPartyId] = useState('')
  const [expectedDate, setExpectedDate] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<FormLine[]>([])

  useEffect(() => {
    if (!show) {return}
    requestKey.current = newPurchaseRequestKey()
    setThirdPartyId(order?.thirdPartyId ?? '')
    setExpectedDate(order?.expectedDate ?? '')
    setNotes(order?.notes ?? '')
    setLines(order?.lines.map(line => ({
      unitType: line.unitType, unitId: line.unitId, qty: line.qtyOrdered, unitPrice: line.unitPrice, taxCode: line.taxCode, description: line.description, name: line.unitName ?? line.unitId
    })) ?? [])
  }, [order, show])

  const addProduct = (product: { pId: string, pName: string, taxCode?: string | null }) => {
    if (lines.some(line => line.unitType === 'PRODUCT' && line.unitId === product.pId)) {return}
    setLines(current => [...current, { unitType: 'PRODUCT', unitId: product.pId, qty: 1, unitPrice: '0', taxCode: product.taxCode ?? null, name: product.pName }])
    setSearch('')
  }
  const setLine = (index: number, patch: Partial<FormLine>) => setLines(current => current.map((line, i) => (i === index ? { ...line, ...patch } : line)))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const input: PurchaseOrderInput = { thirdPartyId, expectedDate: expectedDate || null, notes: notes || null, lines: lines.map(line => ({ unitType: line.unitType, unitId: line.unitId, qty: line.qty, unitPrice: line.unitPrice, taxCode: line.taxCode, description: line.description })) }
    if (await onSubmit(input, requestKey.current, order)) {onClose()}
  }

  const candidates = (products as Array<{ pId: string, pName: string, taxCode?: string | null }>).filter(product => search.trim() && !lines.some(line => line.unitId === product.pId))

  return (
    <AwesomeModal
      borderRadius='12px'
      btnCancel
      btnConfirm
      cancel='Cancelar'
      confirm={order ? 'Guardar cambios' : 'Crear orden'}
      customHeight='auto'
      disabled={submitting || !thirdPartyId || lines.length === 0}
      header
      hideOnConfirm={false}
      onConfirm={() => { const form = document.getElementById(formId); if (form instanceof HTMLFormElement) {form.requestSubmit()} }}
      onHide={onClose}
      padding={0}
      show={show}
      size={styles.dialog}
      title={order ? `Editar orden #${order.number}` : 'Nueva orden de compra'}
    >
      <form className={styles.dialogBody} id={formId} onSubmit={submit}>
        <div className={styles.grid}>
          <label className={styles.field}>
            <span>Proveedor*</span>
            <select onChange={event => setThirdPartyId(event.target.value)} required value={thirdPartyId}>
              <option value=''>Selecciona…</option>
              {suppliers.items.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name} · {supplier.docType} {supplier.docNumber}</option>)}
            </select>
          </label>
          <label className={styles.field}>
            <span>Fecha esperada</span>
            <input onChange={event => setExpectedDate(event.target.value)} type='date' value={expectedDate} />
          </label>
        </div>
        <InputHooks name='notes' onChange={event => setNotes(event.target.value)} title='Notas' value={notes} />

        <Text as='h4' size='md' weight='bold'>Productos</Text>
        <div className={styles.picker}>
          <InputHooks name='productSearch' onChange={event => setSearch(event.target.value)} title='Buscar producto para agregar' value={search} />
          {candidates.length > 0 && (
            <ul className={styles.suggestions} role='listbox'>
              {candidates.map(product => (
                <li key={product.pId}><button onClick={() => addProduct(product)} type='button'>{product.pName}</button></li>
              ))}
            </ul>
          )}
        </div>

        <table className={styles.table}>
          <thead><tr><th>Producto</th><th>Cantidad</th><th>Precio unitario (sin impuesto)</th><th>Impuesto</th><th aria-label='Quitar' /></tr></thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={`${line.unitType}:${line.unitId}`}>
                <td>{line.name}</td>
                <td><input aria-label={`Cantidad de ${line.name}`} min={1} onChange={event => setLine(index, { qty: Number.parseInt(event.target.value || '0', 10) })} step={1} type='number' value={line.qty} /></td>
                <td><input aria-label={`Precio de ${line.name}`} inputMode='decimal' onChange={event => setLine(index, { unitPrice: event.target.value.replace(',', '.') })} value={line.unitPrice} /></td>
                <td>
                  <select aria-label={`Impuesto de ${line.name}`} onChange={event => setLine(index, { taxCode: event.target.value || null })} value={line.taxCode ?? ''}>
                    {TAX_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </td>
                <td><button className={styles.link} onClick={() => setLines(current => current.filter((_, i) => i !== index))} type='button'>Quitar</button></td>
              </tr>
            ))}
            {lines.length === 0 && <tr><td className={styles.empty} colSpan={5}>Busca un producto para agregarlo</td></tr>}
          </tbody>
        </table>
        <Text color='gray-dark' size='sm'>Los totales e impuestos estimados se calculan al guardar. El costo real lo fija la factura del proveedor.</Text>
      </form>
    </AwesomeModal>
  )
}
