'use client'

import {
  newPurchaseRequestKey,
  type PurchaseOrder,
  type PurchaseOrderInput,
  type PurchaseOrderLineInput,
  useProductsFood,
  useSupplierProducts,
  useThirdParties
} from 'npm-pkg-hook'
import {
  AwesomeModal, Button, InputDate, InputHooks, NewSelect, NumberFormat, Options, QuantityButton, Text
} from 'pkg-components'
import {
  type CSSProperties, type FormEvent, useContext, useEffect, useId, useRef, useState
} from 'react'

import { Context } from '../../../context/Context'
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
type ProductChoice = { unitType: 'PRODUCT' | 'EXTRA', unitId: string, name: string, reference?: string }
type SupplierChoice = { id: string, label: string }
const unitKey = ({ unitType, unitId }: ProductChoice | FormLine) => `${unitType}:${unitId}`
const MAX_QUANTITY = 1_000_000
const MAX_LINES = 200
const selectStyle = { '--ns-height': '56px', '--new-select-list-position': 'relative' } as CSSProperties
// Misma altura que InputHooks para alinear precio e impuesto en la fila del producto.
const lineSelectStyle = { '--ns-height': '60px', '--new-select-list-position': 'relative' } as CSSProperties

interface PurchaseOrderFormProps {
  order: PurchaseOrder | null
  show: boolean
  submitting: boolean
  onClose: () => void
  onSubmit: (input: PurchaseOrderInput, requestKey: string, order: PurchaseOrder | null) => Promise<boolean>
  prefill?: { thirdPartyId: string, unitIds: string[] }
}

/** Crear o editar (borrador) una orden de compra. Totales e impuestos los calcula el backend. */
export const PurchaseOrderForm = ({ order, show, submitting, onClose, onSubmit, prefill }: PurchaseOrderFormProps) => {
  const dateId = useId()
  const requestKey = useRef(newPurchaseRequestKey())
  const suppliers = useThirdParties({ role: 'SUPPLIER', limit: 200, skip: !show })
  const [query, setQuery] = useState('')
  const [formError, setFormError] = useState('')
  const { sendNotification } = useContext(Context)
  // Línea recién agregada o con el foco: recibe el contorno animado.
  const [activeLine, setActiveLine] = useState<string | null>(null)
  const [products, productState] = useProductsFood({ search: query || null, max: 20, callback: () => undefined })
  const [thirdPartyId, setThirdPartyId] = useState('')
  const supplierCatalog = useSupplierProducts({ thirdPartyId: thirdPartyId || null }, !show || !thirdPartyId)
  // El prefill se identifica por contenido: otro objeto con los mismos datos no reinicia lo escrito ni la clave de idempotencia.
  const prefillKey = prefill ? `${prefill.thirdPartyId}:${prefill.unitIds.join(',')}` : ''
  const prefillRef = useRef(prefill)
  prefillRef.current = prefill
  const prefillIds = [...new Set(prefill?.unitIds ?? [])].slice(0, MAX_LINES)
  // Consulta específica: el catálogo general del proveedor solo trae las primeras 500 filas.
  const prefillCatalog = useSupplierProducts({ thirdPartyId: prefill?.thirdPartyId ?? null, unitType: 'PRODUCT', unitIds: prefillIds }, !show || prefillIds.length === 0)
  const [prefillPending, setPrefillPending] = useState(Boolean(prefill))
  const [prefillRemoved, setPrefillRemoved] = useState(0)
  const [expectedDate, setExpectedDate] = useState('')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<FormLine[]>([])
  const [showNotes, setShowNotes] = useState(false)
  const [openLineNote, setOpenLineNote] = useState<string | null>(null)

  useEffect(() => {
    if (!show) {return}
    requestKey.current = newPurchaseRequestKey()
    setQuery('')
    setFormError('')
    const source = prefillRef.current
    setPrefillPending(Boolean(source))
    setPrefillRemoved(0)
    setThirdPartyId(source?.thirdPartyId ?? order?.thirdPartyId ?? '')
    setExpectedDate(order?.expectedDate ?? '')
    setNotes(order?.notes ?? '')
    setShowNotes(Boolean(order?.notes))
    setOpenLineNote(null)
    // Las líneas precargadas se agregan solo cuando el catálogo del proveedor las confirma.
    setLines(source
      ? []
      : order?.lines.map(line => ({
      unitType: line.unitType, unitId: line.unitId, qty: line.qtyOrdered, unitPrice: line.unitPrice, taxCode: line.taxCode, description: line.description, name: line.unitName ?? line.unitId
      })) ?? [])
  }, [order, prefillKey, show])

  useEffect(() => {
    const source = prefillRef.current
    if (!show || !source || !prefillPending || prefillCatalog.loading || prefillCatalog.errorMessage) {return}
    const requested = [...new Set(source.unitIds)]
    const found = new Map(prefillCatalog.items.filter(item => item.unitType === 'PRODUCT').map(item => [item.unitId, item]))
    const resolved = requested.slice(0, MAX_LINES).filter(unitId => found.has(unitId))
    setLines(current => [
      ...resolved.filter(unitId => !current.some(line => line.unitType === 'PRODUCT' && line.unitId === unitId))
        .map(unitId => ({ unitType: 'PRODUCT' as const, unitId, qty: 1, unitPrice: '', taxCode: null, description: null, name: found.get(unitId)?.unitName ?? unitId })),
      ...current
    ])
    setPrefillRemoved(requested.length - resolved.length)
    setPrefillPending(false)
  }, [prefillCatalog.errorMessage, prefillCatalog.items, prefillCatalog.loading, prefillKey, prefillPending, show])

  useEffect(() => {
    if (activeLine) {document.getElementById(`${dateId}-card-${activeLine}`)?.scrollIntoView?.({ block: 'nearest' })}
  }, [activeLine, dateId])

  const addProduct = (product: ProductChoice | null) => {
    if (submitting || !product) {return}
    const key = unitKey(product)
    setLines(current => {
      const currentLine = current.find(line => unitKey(line) === key)
      if (currentLine) {
        return current.map(line => line === currentLine ? { ...line, qty: Math.min(MAX_QUANTITY, line.qty + 1) } : line)
      }
      if (current.length >= MAX_LINES) {return current}
      return [...current, { unitType: product.unitType, unitId: product.unitId, name: product.name, qty: 1, unitPrice: '', taxCode: null, description: null }]
    })
    setActiveLine(key)
    setQuery('')
  }
  const setLine = (index: number, patch: Partial<FormLine>) => setLines(current => current.map((line, i) => (i === index ? { ...line, ...patch } : line)))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting || !valid) {return}
    setFormError('')
    const input: PurchaseOrderInput = { thirdPartyId, expectedDate: expectedDate || null, notes: notes || null, lines: lines.map(line => ({ unitType: line.unitType, unitId: line.unitId, qty: line.qty, unitPrice: line.unitPrice, taxCode: line.taxCode, description: line.description })) }
    try {
      if (await onSubmit(input, requestKey.current, order)) {onClose()}
    } catch {
      setFormError('No pudimos guardar la orden. Revisa la conexión e inténtalo de nuevo.')
      sendNotification({ title: 'No se pudo guardar la orden', description: 'Revisa la conexión e inténtalo de nuevo.', backgroundColor: 'error' })
    }
  }

  const amounts = lines.map(lineSubtotal)
  const subtotal = amounts.reduce<bigint>((sum, amount) => sum + (amount ?? BigInt(0)), BigInt(0))
  const valid = !prefillPending && !!thirdPartyId && lines.length > 0 && amounts.every(amount => amount !== null)
  const lookup = productState as { loading?: boolean, error?: unknown }
  const candidates = new Map<string, ProductChoice>()
  supplierCatalog.items.forEach(item => {
    const choice = { unitType: item.unitType, unitId: item.unitId, name: item.unitName ?? item.unitId, reference: item.supplierSku ?? undefined }
    candidates.set(unitKey(choice), choice)
  })
  for (const product of products as Array<{ pId: string, pName: string }>) {
    const choice = { unitType: 'PRODUCT' as const, unitId: product.pId, name: product.pName }
    if (!candidates.has(unitKey(choice))) {candidates.set(unitKey(choice), choice)}
  }
  const quantities = new Map(lines.map(line => [unitKey(line), line.qty]))
  const date = expectedDate ? new Date(`${expectedDate}T12:00:00`) : null
  const quantity = lines.reduce((sum, line) => sum + line.qty, 0)
  const hint = prefillPending ? 'Espera a que se confirmen los productos seleccionados.' : !thirdPartyId ? 'Selecciona un proveedor.' : !lines.length ? 'Agrega al menos un producto.' : !valid ? 'Completa las cantidades y los precios.' : ''

  return (
    <AwesomeModal
      borderRadius='12px'
      footer={false}
      customHeight='auto'
      header
      onHide={onClose}
      padding={0}
      preventClose={submitting}
      show={show}
      size={formStyles.modal}
      title={order ? `Editar orden #${order.number}` : 'Nueva orden de compra'}
    >
      <form className={formStyles.form} noValidate onSubmit={submit}>
        <div className={formStyles.body}>
          <fieldset className={formStyles.section} disabled={submitting}>
            <legend>Proveedor y entrega</legend>
            <div className={formStyles.grid}>
              <NewSelect<SupplierChoice>
                autoSelectDefault={false}
                disabled={submitting}
                getOptionLabel={supplier => supplier.label}
                getOptionValue={supplier => supplier.id}
                loading={suppliers.loading}
                name='purchase-supplier'
                onValueChange={value => setThirdPartyId(String(value ?? ''))}
                options={suppliers.items.map(supplier => ({ id: supplier.id, label: `${supplier.name} · ${supplier.docType} ${supplier.docNumber}` }))}
                placeholder='Busca por nombre o documento'
                preserveMissingValue
                required
                style={selectStyle}
                title='Proveedor'
                value={thirdPartyId}
              />
              <div className={formStyles.dateField}>
                <InputDate
                  date={date}
                  disabled={submitting}
                  floating
                  id={dateId}
                  label='Fecha esperada'
                  onChange={value => setExpectedDate(value.toLocaleDateString('sv-SE'))}
                  onCleanValue={() => setExpectedDate('')}
                  placeholder='Sin fecha'
                  showClearButton={Boolean(date)}
                  style={{ width: '100%', height: 56 }}
                  value={date}
                />
              </div>
            </div>
            {suppliers.errorMessage && <div className={formStyles.inline}>
              <Text color='error' role='alert'>{suppliers.errorMessage}</Text>
              <Button onClick={() => { void suppliers.refetch() }} type='button'>Reintentar</Button>
            </div>}
            <Options active={showNotes} density='compact' handleClick={() => setShowNotes(current => !current)} label='Notas para el proveedor' variant='ghost'>
              <InputHooks aria-label='Notas para el proveedor' as='textarea' maxLength={2000} name='purchase-notes' onChange={event => setNotes(event.target.value)} placeholder='Instrucciones de entrega o referencia de la compra' value={notes} />
            </Options>
          </fieldset>
          <fieldset className={formStyles.section} disabled={submitting}>
            <legend>Productos <Text as='span' className={formStyles.legendHint} color='gray-dark' size='sm'>Precios sin impuestos</Text></legend>
            <NewSelect<ProductChoice>
              autoSelectDefault={false}
              debounceMs={250}
              disabled={submitting}
              emptyMessage={lookup.error ? 'No se pudo consultar el catálogo. Prueba otra búsqueda.' : 'No se encontraron productos.'}
              getOptionDisabled={option => (quantities.get(unitKey(option)) ?? 0) >= MAX_QUANTITY || (lines.length >= MAX_LINES && !quantities.has(unitKey(option)))}
              getOptionLabel={option => option.reference ? `${option.name} · ${option.reference}` : option.name}
              getOptionValue={unitKey}
              loading={Boolean(lookup.loading) || supplierCatalog.loading}
              maxResults={20}
              name='purchase-product'
              onSearch={setQuery}
              onValueChange={(_value, option) => addProduct(option)}
              options={[...candidates.values()]}
              placeholder='Busca por producto o referencia del proveedor'
              renderOption={option => <span className={formStyles.option}>
                <span>{option.name}{option.reference ? ` · ${option.reference}` : ''}</span>
                <Text as='span' size='sm' color='gray-dark'>{quantities.has(unitKey(option)) ? '+1 unidad' : option.unitType === 'EXTRA' ? 'Complemento' : 'Agregar'}</Text>
              </span>}
              style={selectStyle}
              title='Agregar producto'
              value=''
            />
            {supplierCatalog.errorMessage && <Text color='error' role='alert'>No se pudo cargar el catálogo de este proveedor.</Text>}
            {prefillPending && !prefillCatalog.errorMessage && <Text color='gray-dark' role='status' size='sm'>Confirmando los productos seleccionados…</Text>}
            {prefillPending && prefillCatalog.errorMessage && <div className={formStyles.inline}>
              <Text color='error' role='alert'>No se pudieron confirmar los productos seleccionados. La orden no se puede guardar hasta confirmarlos.</Text>
              <Button onClick={() => { void prefillCatalog.refetch() }} type='button'>Reintentar</Button>
            </div>}
            {prefillRemoved > 0 && <Text color='error' role='alert' size='sm'>{prefillRemoved === 1 ? 'Se quitó 1 producto' : `Se quitaron ${prefillRemoved} productos`} de la selección: ya no {prefillRemoved === 1 ? 'está' : 'están'} en el catálogo de este proveedor o {prefillRemoved === 1 ? 'supera' : 'superan'} el máximo de {MAX_LINES} líneas.</Text>}
            {lines.length === 0 && !prefillPending && <Text color='gray-dark' size='sm'>Selecciona un producto para indicar cuántas unidades vas a pedir.</Text>}
            <div className={formStyles.lines}>
              {lines.map((line, index) => (
                <article className={formStyles.line} data-selected={activeLine === unitKey(line)} id={`${dateId}-card-${unitKey(line)}`} key={unitKey(line)} onFocusCapture={() => setActiveLine(unitKey(line))}>
                  <div className={formStyles.lineHeading}>
                    <Text as='h3' id={`${dateId}-line-${index}`} weight='bold'>{line.name}</Text>
                    <Button title={`Quitar ${line.name}`} onClick={() => setLines(current => current.filter((_, i) => i !== index))} padding='6px 12px' type='button'>Quitar</Button>
                  </div>
                  <div className={formStyles.lineFields}>
                    <div className={formStyles.field}>
                      <Text color='gray-dark' size='sm'>Cantidad</Text>
                      <QuantityButton commitOnChange editable inputAriaLabel={`Cantidad de ${line.name}`} min={1} max={MAX_QUANTITY} handleDecrement={() => setLine(index, { qty: Math.max(1, line.qty - 1) })} handleIncrement={() => setLine(index, { qty: Math.min(MAX_QUANTITY, line.qty + 1) })} onChangeQuantity={qty => setLine(index, { qty })} quantity={line.qty} />
                    </div>
                    <InputHooks aria-label={`Precio de ${line.name}`} marginBottom='0' name={`price-${index}`} onChange={event => setLine(index, { unitPrice: event.target.value.replace(',', '.') })} title='Precio unitario' value={line.unitPrice} />
                    <NewSelect ariaDescribedBy={`${dateId}-line-${index}`} autoSelectDefault={false} clearable={Boolean(line.taxCode)} disabled={submitting} getOptionLabel={option => option.label} getOptionValue={option => option.value} name={`tax-${index}`} onValueChange={value => setLine(index, { taxCode: value ? String(value) : null })} options={TAX_OPTIONS.slice(1)} placeholder='Sin impuesto' style={lineSelectStyle} title='Impuesto de compra' value={line.taxCode ?? ''} />
                    <div className={formStyles.lineAmount}><Text align='right' size='sm' color='gray-dark'>Subtotal</Text><NumberFormat value={amounts[index]} /></div>
                  </div>
                  {line.unitPrice && amounts[index] === null && <Text color='error' role='alert' size='sm'>Usa un precio no negativo con máximo dos decimales.</Text>}
                  <Options active={openLineNote === unitKey(line)} density='compact' handleClick={() => setOpenLineNote(current => current === unitKey(line) ? null : unitKey(line))} label={line.description || 'Agregar nota del producto'} variant='ghost'>
                    <InputHooks aria-label={`Descripción para ${line.name}`} maxLength={200} name={`line-note-${index}`} onChange={event => setLine(index, { description: event.target.value })} placeholder='Referencia o presentación' value={line.description ?? ''} />
                  </Options>
                </article>
              ))}
            </div>
          </fieldset>
          {formError && <Text color='error' role='alert'>{formError}</Text>}
        </div>
        <footer className={formStyles.footer}>
          <div className={formStyles.summary} aria-label='Resumen de la compra' aria-live='polite'>
            <Text size='sm' color='gray-dark'>Subtotal sin impuestos · {quantity} {quantity === 1 ? 'unidad' : 'unidades'}</Text>
            <NumberFormat value={amounts.some(amount => amount === null) ? null : subtotal} />
            <Text size='sm' color='gray-dark'>{hint || 'Se guardará como borrador.'}</Text>
          </div>
          <div className={formStyles.actions}><Button disabled={submitting} onClick={onClose} type='button'>Cancelar</Button><Button primary disabled={submitting || !valid} loading={submitting} type='submit'>{submitting ? 'Guardando…' : order ? 'Guardar cambios' : 'Crear orden'}</Button></div>
        </footer>
      </form>
    </AwesomeModal>
  )
}
