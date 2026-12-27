'use client'

import type { SupplierInvoiceTaxPreview, SupplierInvoiceTaxPreviewLine } from 'npm-pkg-hook'
import {
  Button, Icon, NewSelect, Table, type TableTitleColumn, Text, Tooltip
} from 'pkg-components'
import {
  type CSSProperties, type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState
} from 'react'

import { UnitCardsProvider } from '@/components/UnitIdentity'

import {
  type DraftRow, firstProblemField, includedRows, PRICE_PATTERN, type PurchaseFlow, type RowField, type TaxCalculation
} from './invoice-draft'
import {
 fieldName, LineRow, type LineRowActions, type TextField 
} from './LineRow'
import { MerchandiseSummary } from './MerchandiseSummary'
import styles from './wizard.module.css'

export type ProductChoice = { unitType: 'PRODUCT' | 'EXTRA', unitId: string, name: string, group: 'Catálogo del proveedor' | 'Catálogo general' }

interface LinesStepProps {
  flow: PurchaseFlow
  rows: readonly DraftRow[]
  onRow: (key: string, patch: Partial<DraftRow>) => void
  onRemove: (key: string) => void
  errors: Record<string, Partial<Record<RowField, string>>>
  showErrors: boolean
  previewLines: ReadonlyMap<string, SupplierInvoiceTaxPreviewLine>
  tolerance: string | null
  /** Vista previa completa para el resumen económico; null sin permiso o con datos incompletos. */
  preview: SupplierInvoiceTaxPreview | null
  previewLoading: boolean
  taxCalculation: TaxCalculation
  onRetryTax: () => void
  loading: boolean
  supplierSelected: boolean
  /** Responsabilidad de IVA del proveedor a la fecha de emisión; null si se desconoce. */
  supplierVatResponsible: boolean | null
  /** Ficha del proveedor, para corregir su información tributaria en otra pestaña. */
  supplierHref: string | null
  /** Cambia cada vez que se intenta avanzar con problemas: lleva el foco al primero. */
  focusSignal: number
  /** Compra directa: buscador de productos. */
  productChoices: readonly ProductChoice[]
  productsLoading: boolean
  onProductSearch: (query: string) => void
  onAddProduct: (choice: ProductChoice) => void
  messages: { prefillPending: boolean, prefillError: string | null, onPrefillRetry: () => void, prefillRemoved: number, maxPrefill: number }
  disabled: boolean
}

const HELP = {
  price: 'Valor de una unidad antes de impuestos, tal como aparece en la factura.',
  taxAmount: 'Se calcula solo con la tarifa vigente. Escríbelo únicamente si la factura muestra otro valor.',
  destination: 'Indica cómo vendes este producto. Con IVA o exento de IVA: el IVA de esta compra se descuenta en tu declaración. Excluido de IVA: ese IVA no se descuenta y se suma al costo del producto.'
}

const HeaderHelp = ({ label, text }: { label: string, text: string }) => (
  <Tooltip portal position='top' text={text}>
    <button aria-label={`Qué es ${label}`} className={styles.headerHelp} data-table-drag-ignore type='button'>
      <Icon color='currentColor' icon='IconInfo' size={14} />
    </button>
  </Tooltip>
)

// «*» marca los datos obligatorios; la leyenda bajo la tabla lo explica.
const COLUMNS: TableTitleColumn[] = [
  { id: 'include', key: 'include', name: '', width: '40px', minWidth: 40, resizable: false },
  { id: 'product', key: 'product', name: 'Producto', width: '1.6fr', minWidth: 200 },
  { id: 'qty', key: 'qty', name: 'Cantidad *', width: '.55fr', minWidth: 80 },
  { id: 'price', key: 'price', name: 'Costo unitario *', width: '.95fr', minWidth: 128, render: () => <HeaderHelp label='el costo unitario' text={HELP.price} /> },
  { id: 'tax', key: 'tax', name: 'Impuesto', width: '.9fr', minWidth: 128 },
  { id: 'taxAmount', key: 'taxAmount', name: 'Valor impuesto', width: '.9fr', minWidth: 124, render: () => <HeaderHelp label='el valor del impuesto' text={HELP.taxAmount} /> },
  { id: 'destination', key: 'destination', name: 'Cómo lo vendes *', width: '1fr', minWidth: 144, render: () => <HeaderHelp label='cómo lo vendes' text={HELP.destination} /> },
  { id: 'total', key: 'total', name: 'Total', width: '.85fr', minWidth: 108, justify: 'flex-end' }
]

const plural = (count: number, one: string, many: string) => (count === 1 ? `1 ${one}` : `${count} ${many}`)

/**
 * Paso 3: mercancía y detalle de facturación, editable en la fila.
 * @param props
 * @returns Contenido del paso.
 */
export const LinesStep = ({
  flow, rows, onRow, onRemove, errors, showErrors, previewLines, tolerance, preview, previewLoading, taxCalculation, onRetryTax, loading, supplierSelected,
  supplierVatResponsible, supplierHref, focusSignal, productChoices, productsLoading, onProductSearch, onAddProduct, messages, disabled
}: LinesStepProps) => {
  const allIncluded = rows.length > 0 && rows.every(row => row.include)
  const adderRef = useRef<HTMLDivElement>(null)
  const knownKeys = useRef<ReadonlySet<string>>(new Set(rows.map(row => row.key)))
  const [editingTax, setEditingTax] = useState<ReadonlySet<string>>(new Set())
  const [focusTarget, setFocusTarget] = useState<string | null>(null)

  const focusField = (name: string): boolean => {
    const input = document.getElementsByName(name)[0] as HTMLInputElement | undefined
    if (!input || input.disabled) {return false}
    input.focus()
    input.select?.()
    return true
  }

  // El foco se aplica después del render que crea el control (p. ej. el campo del impuesto al pulsar «Cambiar»)
  // y después del foco del encabezado del paso, que el asistente aplica al cambiar de paso.
  useEffect(() => {
    if (!focusTarget) {return}
    const timer = window.setTimeout(() => { focusField(focusTarget); setFocusTarget(null) }, 0)
    return () => window.clearTimeout(timer)
  }, [focusTarget])

  // Compra directa: el producto recién agregado recibe el foco en su cantidad para seguir escribiendo sin ratón.
  useEffect(() => {
    const added = rows.find(row => !knownKeys.current.has(row.key))
    knownKeys.current = new Set(rows.map(row => row.key))
    if (added && flow === 'DIRECT') {setFocusTarget(fieldName('qty', added.key))}
  }, [flow, rows])

  const issues = useMemo(() => new Map(rows.flatMap(row => {
    const issue = row.include ? previewLines.get(row.key)?.issue : null
    return issue ? [[row.key, issue] as const] : []
  })), [previewLines, rows])

  // Al intentar continuar con problemas, el foco va al primero (fila y columna en orden de lectura).
  useEffect(() => {
    if (focusSignal === 0) {return}
    const target = firstProblemField(rows, errors, issues)
    if (target) {setFocusTarget(target)}
    // Solo reacciona al intento, no a cada cambio de los datos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSignal])

  // Errores visibles: todos tras intentar avanzar; antes, solo los de un valor ya escrito (validación en línea).
  const visibleErrors = useMemo(() => {
    if (showErrors) {return errors}
    const result: Record<string, Partial<Record<RowField, string>>> = {}
    for (const row of rows) {
      const rowErrors = errors[row.key]
      if (!rowErrors) {continue}
      const shown: Partial<Record<RowField, string>> = {}
      if (rowErrors.qty && (row.qty < 1 || (row.pending !== null && row.qty > row.pending))) {shown.qty = rowErrors.qty}
      if (rowErrors.unitPrice && row.unitPrice !== '' && !PRICE_PATTERN.test(row.unitPrice)) {shown.unitPrice = rowErrors.unitPrice}
      if (rowErrors.taxAmount && row.taxAmount !== '') {shown.taxAmount = rowErrors.taxAmount}
      if (Object.keys(shown).length) {result[row.key] = shown}
    }
    return result
  }, [errors, rows, showErrors])

  // Lo que falta para el total definitivo, en lenguaje del comercio.
  const pendingReasons = useMemo(() => {
    const selected = includedRows(rows)
    const count = (field: RowField) => selected.filter(row => errors[row.key]?.[field]).length
    const issueCount = (code: string) => selected.filter(row => issues.get(row.key) === code).length
    const reasons: string[] = []
    const price = count('unitPrice')
    const qty = count('qty')
    const destination = count('destination')
    const notResponsible = issueCount('PURCHASE_TAX_SUPPLIER_NOT_RESPONSIBLE')
    const mismatch = issueCount('PURCHASE_TAX_MISMATCH')
    if (issueCount('PURCHASE_SUPPLIER_PROFILE_MISSING')) {reasons.push('Completa la información tributaria del proveedor')}
    if (qty) {reasons.push(`Corrige la cantidad de ${plural(qty, 'producto', 'productos')}`)}
    if (price) {reasons.push(`Escribe el costo unitario de ${plural(price, 'producto', 'productos')}`)}
    if (notResponsible) {reasons.push(`Quita el IVA de ${plural(notResponsible, 'producto', 'productos')}: el proveedor no lo puede cobrar`)}
    if (mismatch) {reasons.push(`Revisa el valor del impuesto de ${plural(mismatch, 'producto', 'productos')}`)}
    if (destination) {reasons.push(`Indica cómo vendes ${plural(destination, 'producto', 'productos')}`)}
    return reasons
  }, [errors, issues, rows])

  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const handlers = useRef({ onRow, onRemove, onRetryTax, flow })
  handlers.current = { onRow, onRemove, onRetryTax, flow }
  const retryTax = useCallback(() => handlers.current.onRetryTax(), [])

  // Acciones estables: las filas memoizadas no se repintan porque cambie la identidad de un callback.
  const actions = useMemo<LineRowActions>(() => ({
    onRow: (key, patch) => {
      if ('taxCode' in patch || patch.taxAmount === '') {setEditingTax(current => { const next = new Set(current); next.delete(key); return next })}
      handlers.current.onRow(key, patch)
    },
    onRemove: key => handlers.current.onRemove(key),
    onEditTax: key => {
      setEditingTax(current => new Set(current).add(key))
      setFocusTarget(fieldName('tax-amount', key))
    },
    onReviewTax: key => setFocusTarget(fieldName('tax', key)),
    /**
     * Enter baja al mismo campo de la siguiente fila incluida (como en una hoja de cálculo) y evita que el
     * formulario avance de paso. En la última fila de una compra directa vuelve al buscador para agregar otro producto.
     */
    onFieldEnter: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>, field: TextField, rowIndex: number) => {
      if (event.key !== 'Enter' || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) {return}
      event.preventDefault()
      const next = rowsRef.current.slice(rowIndex + 1).find(row => row.include && focusField(fieldName(field, row.key)))
      if (!next && handlers.current.flow === 'DIRECT') {adderRef.current?.querySelector<HTMLInputElement>('input:not([type="hidden"])')?.focus()}
    }
  }), [])

  if (!supplierSelected) {
    return <div className={styles.stepBody}><p className={styles.notice}>Selecciona primero el proveedor para ver {flow === 'DIRECT' ? 'su catálogo' : 'la mercancía pendiente de facturar'}.</p></div>
  }

  return (
    <div className={styles.stepBody}>
      {flow === 'DIRECT' && (
        <div className={styles.adder} ref={adderRef}>
          <NewSelect<ProductChoice & { id: string }>
            autoSelectDefault={false}
            disabled={disabled}
            emptyMessage='Ningún producto coincide con la búsqueda'
            filterOption={() => true}
            getOptionLabel={option => option.name}
            getOptionValue={option => option.id}
            loading={productsLoading}
            name='direct-product'
            onSearch={onProductSearch}
            onValueChange={(_value, option) => { if (option) {onAddProduct(option)} }}
            options={productChoices.map(choice => ({ ...choice, id: `${choice.unitType}:${choice.unitId}` }))}
            placeholder='Escribe el nombre o código del producto'
            renderOption={option => (
              <span className={styles.productOption}>
                <span>{option.name}</span>
                <span className={styles.muted}>{option.group}{option.unitType === 'EXTRA' ? ' · complemento' : ''}</span>
              </span>
            )}
            style={{ '--ns-height': '48px' } as CSSProperties}
            title='Agregar producto'
            value=''
          />
          <Text color='gray-dark' size='sm'>Al registrar la factura, estas unidades entran al inventario.</Text>
        </div>
      )}

      {messages.prefillPending && !messages.prefillError && <p className={styles.notice} role='status'>Confirmando los productos seleccionados…</p>}
      {messages.prefillPending && messages.prefillError && (
        <div className={styles.alertRow} role='alert'>
          <span>No se pudieron confirmar los productos seleccionados. La compra no se puede registrar hasta confirmarlos.</span>
          <Button onClick={messages.onPrefillRetry} type='button'>Reintentar</Button>
        </div>
      )}
      {messages.prefillRemoved > 0 && (
        <p className={styles.alert} role='alert'>
          {messages.prefillRemoved === 1 ? 'Se quitó 1 producto' : `Se quitaron ${messages.prefillRemoved} productos`} de la selección: ya no {messages.prefillRemoved === 1 ? 'está' : 'están'} en el catálogo de este proveedor o {messages.prefillRemoved === 1 ? 'supera' : 'superan'} el máximo de {messages.maxPrefill} por compra.
        </p>
      )}

      {loading && rows.length === 0 && <p className={styles.notice} role='status'>Buscando mercancía pendiente de facturar…</p>}
      {!loading && rows.length === 0 && !messages.prefillPending && (
        <div className={styles.emptyLines} role='status'>
          <Text weight='bold'>{flow === 'DIRECT' ? 'Aún no hay productos en la compra' : 'Sin mercancía pendiente de facturar'}</Text>
          <Text color='gray-dark' size='sm'>{flow === 'DIRECT' ? 'Búscalos arriba por nombre o código.' : 'Este proveedor no tiene recepciones con unidades por facturar.'}</Text>
        </div>
      )}

      {rows.length > 0 && supplierVatResponsible === false && (
        <p className={styles.infoNote}>
          <Icon color='currentColor' icon='IconInfo' size={14} />
          <span>Este proveedor no es responsable de IVA: sus facturas no cobran IVA, por eso esas tarifas no se pueden elegir.{supplierHref && <> Si cambió, <a className={styles.inlineLink} href={supplierHref} rel='noopener noreferrer' target='_blank'>actualízalo en su ficha<span className={styles.srOnly}> (se abre en otra pestaña)</span></a>.</>}</span>
        </p>
      )}

      {rows.length > 0 && (
        <UnitCardsProvider units={rows}>
          <div className={styles.linesTable}>
            <Table
              className={styles.linesGrid}
              data={[...rows]}
              enableColumnDrag={false}
              enableColumnFormatting={false}
              renderBody={(data: DraftRow[], titles: TableTitleColumn[]) => data.map((row, rowIndex) => (
                <LineRow
                  actions={actions}
                  disabled={disabled}
                  editingTax={editingTax.has(row.key)}
                  errors={row.include ? visibleErrors[row.key] : undefined}
                  flow={flow}
                  key={row.key}
                  line={previewLines.get(row.key)}
                  row={row}
                  rowIndex={rowIndex}
                  supplierHref={supplierHref}
                  supplierVatResponsible={supplierVatResponsible}
                  titles={titles}
                  taxCalculation={taxCalculation}
                  onRetryTax={retryTax}
                  tolerance={tolerance}
                />
              ))}
              titles={COLUMNS}
            />
            <div className={styles.tableFoot}>
              <span className={styles.muted}><span aria-hidden='true'>*</span> Obligatorio · Enter pasa a la fila siguiente</span>
              {flow === 'RECEIVED' && rows.length > 1 && (
                <button className={styles.linkButton} disabled={disabled} onClick={() => rows.forEach(row => onRow(row.key, { include: !allIncluded }))} type='button'>
                  {allIncluded ? 'Quitar todas' : 'Incluir todas'}
                </button>
              )}
            </div>
          </div>
        </UnitCardsProvider>
      )}

      <MerchandiseSummary calculation={taxCalculation} loading={previewLoading} pendingReasons={pendingReasons} preview={preview} rows={rows} />
    </div>
  )
}
