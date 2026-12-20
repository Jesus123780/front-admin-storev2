'use client'

import {
  newPurchaseRequestKey,
  type PurchaseOrder,
  type PurchaseOrderInput,
  type PurchaseOrderLineInput,
  type ThirdParty,
  useProductsFood,
  useSupplierProducts,
  useThirdParty
} from 'npm-pkg-hook'
import {
  AmountInput, AwesomeModal, Button, getCurrencySymbol, Icon, InputDate, InputHooks, NewSelect, NumberFormat, Options, QuantityButton, Text, Tooltip
} from 'pkg-components'
import {
  type CSSProperties, type FormEvent, useContext, useEffect, useId, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { QuickSupplierDialog } from '../components/QuickSupplierDialog'
import { SupplierCombobox } from '../components/SupplierCombobox'
import { lineSubtotal } from './purchase-order-preview'
import formStyles from './PurchaseOrderForm.module.css'
import { SelectedSupplierCard } from './SelectedSupplierCard'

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

/** `lastCost` es solo una sugerencia visible: nunca se envía ni se copia al precio sin acción del usuario. */
interface FormLine extends PurchaseOrderLineInput { name: string, lastCost?: string | null, reference?: string | null }
type ProductChoice = { unitType: 'PRODUCT' | 'EXTRA', unitId: string, name: string, reference?: string, fromSupplier?: boolean, lastCost?: string | null }
/** Precio aceptado por la orden: no negativo, hasta dos decimales (mismo formato que `lineSubtotal`). */
const ORDER_PRICE = /^\d+(?:\.\d{1,2})?$/
const SUPPLIER_SEARCH_LIMIT = 20
const unitKey = ({ unitType, unitId }: ProductChoice | FormLine) => `${unitType}:${unitId}`
const MAX_QUANTITY = 1_000_000
const MAX_LINES = 200
const selectStyle = { '--ns-height': '56px', '--new-select-list-position': 'relative' } as CSSProperties
// Misma altura que InputHooks para alinear precio e impuesto en la fila del producto.
/** La lista del impuesto se superpone a la tarjeta (posición absoluta por defecto): no la estira al abrirse. */
const lineSelectStyle = { '--ns-height': '48px' } as CSSProperties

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
  const { canOperation } = useAccess()
  const canCreateSupplier = canOperation('createThirdParty')
  const [creatingSupplier, setCreatingSupplier] = useState(false)
  const [query, setQuery] = useState('')
  const [formError, setFormError] = useState('')
  const { sendNotification } = useContext(Context)
  // Línea recién agregada o con el foco: recibe el contorno animado.
  const [activeLine, setActiveLine] = useState<string | null>(null)
  // Línea cuyo precio se acaba de tomar del último costo: realce breve del campo y aviso para lectores de pantalla.
  const [appliedCost, setAppliedCost] = useState<string | null>(null)
  useEffect(() => {
    if (!appliedCost) {return}
    const timer = setTimeout(() => setAppliedCost(null), 1600)
    return () => clearTimeout(timer)
  }, [appliedCost])
  const [products, productState] = useProductsFood({ search: query || null, max: 20, callback: () => undefined })
  const [thirdPartyId, setThirdPartyId] = useState('')
  const supplierInfo = useThirdParty(show && thirdPartyId ? thirdPartyId : null)
  const supplier: ThirdParty | null = supplierInfo.thirdParty?.id === thirdPartyId ? supplierInfo.thirdParty : null
  // Productos del proveedor primero: búsqueda y paginación en el servidor (antes traía hasta 500 filas sin filtrar).
  const supplierCatalog = useSupplierProducts({ thirdPartyId: thirdPartyId || null, search: query.trim() || null, limit: SUPPLIER_SEARCH_LIMIT }, !show || !thirdPartyId)
  const supplierLinks = useSupplierProducts({ thirdPartyId: thirdPartyId || null, limit: 1 }, !show || !thirdPartyId)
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
  // Al cambiar de proveedor las líneas se conservan; se señalan las que no están asociadas al nuevo proveedor.
  const productLineIds = [...new Set(lines.filter(line => line.unitType === 'PRODUCT').map(line => line.unitId))].sort().slice(0, MAX_LINES)
  const lineLinks = useSupplierProducts({ thirdPartyId: thirdPartyId || null, unitType: 'PRODUCT', unitIds: productLineIds }, !show || !thirdPartyId || productLineIds.length === 0 || prefillPending)
  const linkedLineIds = lineLinks.loading || lineLinks.errorMessage ? null : new Set(lineLinks.items.map(item => item.unitId))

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
      return [...current, { unitType: product.unitType, unitId: product.unitId, name: product.name, qty: 1, unitPrice: '', taxCode: null, description: null, lastCost: product.lastCost ?? null, reference: product.reference ?? null }]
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
    const choice = { unitType: item.unitType, unitId: item.unitId, name: item.unitName ?? item.unitId, reference: item.supplierSku ?? undefined, fromSupplier: true, lastCost: item.lastCost }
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
    <>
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
              <SupplierCombobox
                disabled={submitting}
                name='purchase-supplier'
                onChange={id => setThirdPartyId(id ?? '')}
                onCreate={canCreateSupplier ? () => setCreatingSupplier(true) : undefined}
                required
                showProductCounts
                skip={!show}
                title='Proveedor'
                value={thirdPartyId || null}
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
            {thirdPartyId && <SelectedSupplierCard loading={supplierInfo.loading} productCount={supplierLinks.loading || supplierLinks.errorMessage ? null : supplierLinks.total} supplier={supplier} />}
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
              placeholder={thirdPartyId ? 'Busca por producto o referencia del proveedor' : 'Selecciona un proveedor para ver primero sus productos'}
              renderOption={option => <span className={formStyles.option}>
                <span>{option.name}{option.reference ? ` · ${option.reference}` : ''}</span>
                <Text as='span' size='sm' color='gray-dark'>{quantities.has(unitKey(option)) ? '+1 unidad' : [option.fromSupplier ? 'Del proveedor' : null, option.unitType === 'EXTRA' ? 'Complemento' : null].filter(Boolean).join(' · ') || 'Agregar'}</Text>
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
              {lines.map((line, index) => {
                const key = unitKey(line)
                const base = `${dateId}-line-${index}`
                const amount = amounts[index]
                const priceInvalid = Boolean(line.unitPrice) && amount === null
                const lastCostUsable = Boolean(line.lastCost && ORDER_PRICE.test(line.lastCost))
                // Comparación numérica: "5800.5" y "5800.50" son el mismo precio. Vacío o inválido no cuenta.
                const usingLastCost = lastCostUsable && ORDER_PRICE.test(line.unitPrice) && Number(line.unitPrice) === Number(line.lastCost)
                return (
                  <article aria-labelledby={base} className={formStyles.line} data-invalid={priceInvalid} data-selected={activeLine === key} id={`${dateId}-card-${key}`} key={key} onFocusCapture={() => setActiveLine(key)}>
                    <header className={formStyles.lineHeading}>
                      <div className={formStyles.lineTitle}>
                        <Text as='h3' id={base} weight='bold'>{line.name}</Text>
                        {line.reference && <Text color='gray-dark' size='sm'>Ref. proveedor {line.reference}</Text>}
                      </div>
                      <div aria-live='polite' className={formStyles.lineAmount}>
                        <Text color='gray-dark' size='sm'>Subtotal sin impuesto</Text>
                        {amount !== null
                          ? <strong className={formStyles.amountValue}><NumberFormat value={amount} /></strong>
                          : <span className={formStyles.amountPending} data-error={priceInvalid}>{priceInvalid ? 'Revisa el precio' : 'Falta el precio'}</span>}
                      </div>
                      <Tooltip position='top' text={`Quitar ${line.name}`}>
                        <Button className={formStyles.remove} destructive iconName='IconDelete' iconSize={18} onClick={() => setLines(current => current.filter((_, i) => i !== index))} padding='8px' title={`Quitar ${line.name}`} type='button' />
                      </Tooltip>
                    </header>
                    <div className={formStyles.lineFields}>
                      <div className={formStyles.field}>
                        <Text as='span' className={formStyles.fieldLabel} id={`${base}-qty`} size='sm'>Cantidad</Text>
                        <div className={formStyles.qty}>
                          <QuantityButton commitOnChange editable padding='0 0.5rem' inputAriaLabel={`Cantidad de ${line.name}`} min={1} max={MAX_QUANTITY} handleDecrement={() => setLine(index, { qty: Math.max(1, line.qty - 1) })} handleIncrement={() => setLine(index, { qty: Math.min(MAX_QUANTITY, line.qty + 1) })} onChangeQuantity={qty => setLine(index, { qty })} quantity={line.qty} />
                        </div>
                      </div>
                      <div className={formStyles.field}>
                        <Text as='span' className={formStyles.fieldLabel} id={`${base}-price-label`} size='sm'>Precio unitario</Text>
                        <div className={formStyles.price} data-applied={appliedCost === key} data-invalid={priceInvalid}>
                          <AmountInput allowDecimals aria-describedby={priceInvalid ? `${base}-price-error` : undefined} aria-invalid={priceInvalid} aria-label={`Precio de ${line.name}`} decimalsLimit={2} density='compact' disabled={submitting} id={`${base}-price`} name={`price-${index}`} onValueChange={value => setLine(index, { unitPrice: String(value ?? '') })} placeholder='Ej. 4.000' prefix={getCurrencySymbol()} value={line.unitPrice} />
                        </div>
                        {priceInvalid && <span aria-live='polite' className={formStyles.fieldError} id={`${base}-price-error`}>Usa un precio no negativo con máximo dos decimales.</span>}
                        {line.lastCost && <div className={formStyles.costHint}>
                          <Text as='span' color='gray-dark' size='sm'>Último costo: <NumberFormat value={line.lastCost} /></Text>
                          {usingLastCost
                            ? <Text as='span' className={formStyles.costApplied} size='sm'><Icon color='currentColor' icon='IconMiniCheck' size={14} />En uso</Text>
                            : lastCostUsable && <Button className={formStyles.textAction} onClick={() => { setLine(index, { unitPrice: line.lastCost ?? '' }); setAppliedCost(key) }} padding='2px 6px' title={`Usar el último costo como precio de ${line.name}`} type='button'>Usar este precio</Button>}
                        </div>}
                        <span aria-live='polite' className={formStyles.srOnly}>{appliedCost === key ? `Precio de ${line.name} actualizado al último costo` : ''}</span>
                      </div>
                      <div className={formStyles.field}>
                        <Text as='span' className={formStyles.fieldLabel} id={`${base}-tax`} size='sm'>Impuesto de compra</Text>
                        <NewSelect ariaDescribedBy={base} ariaLabel={`Impuesto de compra de ${line.name}`} autoSelectDefault={false} clearable={Boolean(line.taxCode)} disabled={submitting} getOptionLabel={option => option.label} getOptionValue={option => option.value} name={`tax-${index}`} onValueChange={value => setLine(index, { taxCode: value ? String(value) : null })} options={TAX_OPTIONS.slice(1)} placeholder='Sin impuesto' style={lineSelectStyle} value={line.taxCode ?? ''} />
                      </div>
                    </div>
                    {line.unitType === 'PRODUCT' && linkedLineIds && !linkedLineIds.has(line.unitId) && <Text color='gray-dark' size='sm'>No está asociado a este proveedor: confirma la referencia y el precio.</Text>}
                    <Options active={openLineNote === key} className={formStyles.note} density='compact' endAdornment={line.description ? <Text as='span' color='gray-dark' size='sm'>Editar</Text> : undefined} handleClick={() => setOpenLineNote(current => current === key ? null : key)} icon={<Icon color='currentColor' icon={line.description ? 'IconEdit' : 'IconPlus'} size={14} />} label={line.description ? <span className={formStyles.noteText}>Nota: {line.description}</span> : <>Agregar nota<span className={formStyles.srOnly}> de {line.name}</span></>} variant='ghost'>
                      <InputHooks aria-label={`Descripción para ${line.name}`} maxLength={200} name={`line-note-${index}`} onChange={event => setLine(index, { description: event.target.value })} placeholder='Referencia o presentación' value={line.description ?? ''} />
                    </Options>
                  </article>
                )
              })}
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
    {/* Fuera del modal de la orden: dentro quedaría recortado a su altura. */}
    {canCreateSupplier && <QuickSupplierDialog onClose={() => setCreatingSupplier(false)} onCreated={created => { setThirdPartyId(created.id); setCreatingSupplier(false) }} open={creatingSupplier} />}
    </>
  )
}
