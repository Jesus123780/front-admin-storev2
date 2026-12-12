'use client'

import {
  type ProductImportBulkPatch, type ProductImportDocument, type ProductImportDocumentInput, type ProductImportJobPayload, type ProductImportRow,
  type ProductImportRowFilter, SUPPLIER_DOC_KIND_LABEL, useProductImportMutations, useProductImportRows, useTaxCategories
} from 'npm-pkg-hook'
import {
  Button, formatNumber, InputDate, InputHooks, StatusTag, Text
} from 'pkg-components'
import {
 useEffect, useId, useMemo, useState 
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { canManageProductTax } from '../tax/ProductTaxSection'
import {
  AdjustReasonField, CompactSelect, ConfirmAction, EmptyState, isExistingRow, Money, type Option, PAGE_SIZE, Pager, type PendingAction, percentText,
  rowsText, type SaveRow, StepFooter
} from './shared'
import type { WizardStepProps } from './steps'
import styles from './styles.module.css'

type EntryMode = 'NONE' | 'OPENING' | 'PURCHASE'
interface InvoiceGroup { key: string, supplierId: string | null, supplierName: string | null, rowIds: string[] }

const ALL = 'all'
const ENTRY_OPTIONS: Option[] = [
  { value: 'NONE', label: 'Solo agregar al catálogo' },
  { value: 'OPENING', label: 'Ya tengo estas unidades' },
  { value: 'PURCHASE', label: 'Las compré a un proveedor' }
]
const ENTRY_HELP: ReadonlyArray<{ title: string, text: string }> = [
  { title: 'Solo agregar al catálogo', text: 'El producto queda creado sin existencias. Úsalo si todavía no tienes la mercancía.' },
  { title: 'Ya tengo estas unidades', text: 'Es mercancía que ya está en tu negocio. Entra como inventario inicial con su costo, sin proveedor ni deuda.' },
  { title: 'Las compré a un proveedor', text: 'Registra la compra con su factura: entra la mercancía y queda la cuenta por pagar al proveedor.' }
]
const QUANTITY_OPTIONS: Option[] = [
  { value: 'ADD', label: 'Sumar a lo que hay' },
  { value: 'SET', label: 'Dejar en esta cantidad' }
]
const DOC_KIND_OPTIONS: Option[] = Object.entries(SUPPLIER_DOC_KIND_LABEL).map(([value, label]) => ({ value, label }))
const isEntryMode = (value: string): value is EntryMode => value === 'NONE' || value === 'OPENING' || value === 'PURCHASE'
const distinct = (values: Array<string | null>): string[] => [...new Set(values.filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b))
const toDocumentInput = (document: ProductImportDocument): ProductImportDocumentInput => ({
  key: document.key, supplierId: document.supplierId, docKind: document.docKind, docPrefix: document.docPrefix, docNumber: document.docNumber,
  issueDate: document.issueDate, dueDate: document.dueDate
})
/** Estable por proveedor y número: volver a guardar la misma factura no crea otra. */
export const invoiceKey = (supplierId: string, prefix: string, number: string): string => `${supplierId}:${`${prefix}${number}`.replace(/\s+/g, '').toUpperCase()}`
const dateOf = (value: string): Date | null => value ? new Date(`${value}T12:00:00`) : null

const InvoiceForm = ({ group, documents, disabled, onSave, onUse }: {
  group: InvoiceGroup, documents: ProductImportDocument[], disabled: boolean,
  onSave: (document: ProductImportDocumentInput) => void, onUse: (documentKey: string) => void
}) => {
  const id = useId()
  const [docKind, setDocKind] = useState(DOC_KIND_OPTIONS[0]?.value ?? '')
  const [prefix, setPrefix] = useState('')
  const [number, setNumber] = useState('')
  const [issueDate, setIssueDate] = useState('')
  const [dueDate, setDueDate] = useState('')
  const name = group.supplierName ?? 'este proveedor'
  const existing: Option[] = documents.filter(document => document.supplierId === group.supplierId).map(document => ({ value: document.key, label: `${document.docPrefix ?? ''}${document.docNumber} · ${document.issueDate}` }))
  const dueInvalid = dueDate !== '' && issueDate !== '' && dueDate < issueDate
  const ready = docKind !== '' && number.trim() !== '' && issueDate !== '' && !dueInvalid

  if (!group.supplierId) {
    return (
      <li className={styles.sectionCard}>
        <Text weight='bold'>{group.supplierName ? `«${group.supplierName}»` : 'Productos sin proveedor'}</Text>
        <Text size='sm'>Para registrar una compra estos productos necesitan un proveedor de tu comercio. Asócialo en el paso 3 o elige otra forma de entrada.</Text>
      </li>
    )
  }
  return (
    <li className={styles.sectionCard}>
      <div className={styles.stack}>
        <Text weight='bold'>Factura de {name}</Text>
        <Text color='gray-dark' size='sm'>Se pide una sola vez y se usa para todos los productos comprados a este proveedor.</Text>
      </div>
      {existing.length > 0 && (
        <div className={styles.fieldRow}>
          <CompactSelect disabled={disabled} label={`Usar una factura ya registrada de ${name}`} options={existing} value='' onChange={onUse} />
        </div>
      )}
      <div className={styles.fieldRow}>
        <CompactSelect disabled={disabled} label={`Tipo de documento, ${name}`} options={DOC_KIND_OPTIONS} value={docKind} onChange={setDocKind} />
        <InputHooks aria-label={`Prefijo, ${name}`} disabled={disabled} maxLength={10} name={`${id}-prefix`} title='Prefijo (opcional)' value={prefix} onChange={event => setPrefix(event.target.value)} />
        <InputHooks aria-label={`Número de factura, ${name}`} disabled={disabled} maxLength={30} name={`${id}-number`} required title='Número' value={number} onChange={event => setNumber(event.target.value)} />
      </div>
      <div className={styles.fieldRow}>
        <InputDate date={dateOf(issueDate)} disabled={disabled} floating id={`${id}-issue`} label='Fecha de emisión' maxDate={new Date()} onChange={value => setIssueDate(value.toLocaleDateString('sv-SE'))} />
        <InputDate date={dateOf(dueDate)} disabled={disabled} floating id={`${id}-due`} label='Vencimiento (opcional)' showClearButton onChange={value => setDueDate(value.toLocaleDateString('sv-SE'))} onCleanValue={() => setDueDate('')} />
        <div>
          <Button
            disabled={disabled || !ready}
            primary
            type='button'
            onClick={() => onSave({
              key: invoiceKey(group.supplierId ?? '', prefix.trim(), number.trim()), supplierId: group.supplierId ?? '', docKind, docPrefix: prefix.trim() || null,
              docNumber: number.trim(), issueDate, dueDate: dueDate || null
            })}
          >
            Guardar factura
          </Button>
        </div>
      </div>
      {dueInvalid && <Text className={styles.cellError} role='alert' size='sm'>El vencimiento no puede ser anterior a la fecha de emisión.</Text>}
    </li>
  )
}

const EntryCell = ({ row, documents, disabled, onSave }: { row: ProductImportRow, documents: ProductImportDocument[], disabled: boolean, onSave: SaveRow }) => {
  const existing = isExistingRow(row)
  const document = documents.find(item => item.key === row.documentKey)
  return (
    <div className={styles.decision}>
      <CompactSelect
        disabled={disabled}
        label={`Forma de entrada, fila ${row.rowNumber}`}
        options={ENTRY_OPTIONS}
        value={row.stockMode === 'ADJUST' ? '' : row.stockMode}
        onChange={value => { if (isEntryMode(value)) {void onSave({ id: row.id, stockMode: value })} }}
      />
      {existing && row.stockMode !== 'NONE' && row.stockMode !== 'PURCHASE' && (
        <CompactSelect
          disabled={disabled}
          label={`Cómo contar la cantidad, fila ${row.rowNumber}`}
          options={QUANTITY_OPTIONS}
          value={row.quantityMode}
          onChange={value => { void onSave({ id: row.id, quantityMode: value === 'SET' ? 'SET' : 'ADD' }) }}
        />
      )}
      {row.stockMode === 'ADJUST' && <Text size='sm'>Quedarán menos unidades de las que hay: es una baja de existencias.</Text>}
      {(row.stockMode === 'ADJUST' || Boolean(row.adjustReason)) && <AdjustReasonField disabled={disabled} row={row} onSave={onSave} />}
      {row.stockMode === 'PURCHASE' && (
        <Text color='gray-dark' size='sm'>{document ? `Factura ${document.docPrefix ?? ''}${document.docNumber}` : 'Falta la factura de compra.'}</Text>
      )}
      {existing && row.currentStock !== null && (
        <Text color='gray-dark' size='sm'>Hay {formatNumber(row.currentStock)}{row.resultingStock !== null ? ` · quedarán ${formatNumber(row.resultingStock)}` : ''}</Text>
      )}
    </div>
  )
}

/** Paso 4: origen de la mercancía, facturas de compra e impuestos. */
export const StockStep = ({ jobId, job, canEdit, blockedRows, decisionRows, onBack, onNext }: WizardStepProps) => {
  const access = useAccess()
  const canTax = canManageProductTax(access)
  const mutations = useProductImportMutations()
  const { categories: taxCategories = [] } = useTaxCategories({ skip: !canTax }) ?? {}
  const [onlyMissing, setOnlyMissing] = useState(false)
  const [supplier, setSupplier] = useState(ALL)
  const [category, setCategory] = useState(ALL)
  const [page, setPage] = useState(0)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [bulkTax, setBulkTax] = useState('')
  const [feedback, setFeedback] = useState('')
  const [failure, setFailure] = useState('')

  const filter = useMemo<ProductImportRowFilter>(() => ({
    ...(onlyMissing ? { state: 'NEEDS_DECISION' as const } : {}),
    ...(supplier !== ALL ? { supplier } : {}),
    ...(category !== ALL ? { category } : {})
  }), [category, onlyMissing, supplier])
  const list = useProductImportRows(jobId, filter, { limit: PAGE_SIZE, offset: page * PAGE_SIZE })
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE))
  useEffect(() => {
    if (!list.loading && !list.errorMessage && page > totalPages - 1) {setPage(totalPages - 1)}
  }, [list.loading, list.errorMessage, page, totalPages])

  const documents = job?.documents ?? []
  const rows = list.items
  const disabled = !canEdit || mutations.saving
  const narrowed = onlyMissing || supplier !== ALL || category !== ALL
  const supplierOptions: Option[] = [{ value: ALL, label: 'Todos los proveedores' }, ...distinct([...rows.map(row => row.supplier), supplier === ALL ? null : supplier]).map(value => ({ value, label: value }))]
  const categoryOptions: Option[] = [{ value: ALL, label: 'Todas las categorías' }, ...distinct([...rows.map(row => row.category), category === ALL ? null : category]).map(value => ({ value, label: value }))]
  const taxOptions: Option[] = taxCategories.map(tax => ({ value: tax.code, label: tax.label }))
  const invoiceGroups = useMemo(() => {
    const groups = new Map<string, InvoiceGroup>()
    for (const row of rows) {
      if (row.stockMode !== 'PURCHASE' || row.documentKey || row.action === 'SKIP') {continue}
      const key = row.supplierId ?? `name:${row.supplier ?? ''}`
      const group = groups.get(key) ?? { key, supplierId: row.supplierId, supplierName: row.supplier, rowIds: [] }
      group.rowIds.push(row.id)
      groups.set(key, group)
    }
    return [...groups.values()]
  }, [rows])

  const report = (result: ProductImportJobPayload, done: string): boolean => {
    setFeedback(result.success ? done : '')
    setFailure(result.success ? '' : result.message || 'No se pudo guardar el cambio. Inténtalo de nuevo.')
    return result.success
  }
  const saveRow: SaveRow = async patch => jobId ? report(await mutations.updateProductImportRows(jobId, [patch]), 'Cambio guardado.') : false
  const askBulk = (label: string, patch: Omit<ProductImportBulkPatch, 'filter'>) => {
    if (!jobId) {return}
    setPending({ label, rows: list.total, run: async () => { report(await mutations.bulkUpdateProductImportRows(jobId, { ...patch, filter }), `«${label}» se aplicó a ${rowsText(list.total)}.`) } })
  }
  const assignInvoice = async (group: InvoiceGroup, documentKey: string) => {
    if (!jobId) {return}
    // Con nombre de proveedor el cambio cubre todas sus filas, no solo las de esta página.
    const result = group.supplierName
      ? await mutations.bulkUpdateProductImportRows(jobId, { filter: { supplier: group.supplierName }, documentKey })
      : await mutations.updateProductImportRows(jobId, group.rowIds.map(id => ({ id, documentKey })))
    report(result, 'Factura guardada para los productos de este proveedor.')
  }
  const saveInvoice = async (group: InvoiceGroup, document: ProductImportDocumentInput) => {
    if (!jobId) {return}
    const saved = await mutations.setProductImportDocuments(jobId, [...documents.filter(item => item.key !== document.key).map(toDocumentInput), document])
    if (report(saved, '')) {await assignInvoice(group, document.key)}
  }
  const changeFilter = (apply: () => void) => { apply(); setPage(0); setPending(null) }

  const blocked = blockedRows ?? 0
  const missing = decisionRows ?? 0
  const counting = blockedRows === null || decisionRows === null
  const canContinue = Boolean(jobId) && !counting && blocked === 0 && missing === 0

  return (
    <div className={styles.panel}>
      <ul className={`${styles.metrics} ${styles.plainList}`}>
        {ENTRY_HELP.map(item => (
          <li className={styles.sectionCard} key={item.title}>
            <Text weight='bold'>{item.title}</Text>
            <Text color='gray-dark' size='sm'>{item.text}</Text>
          </li>
        ))}
      </ul>

      <div className={styles.toolbar}>
        <button aria-pressed={onlyMissing} className={styles.chip} type='button' onClick={() => changeFilter(() => setOnlyMissing(current => !current))}>
          Falta información ({counting ? '…' : formatNumber(missing)})
        </button>
        <div className={styles.mappingSelect}><CompactSelect label='Filtrar por proveedor' options={supplierOptions} value={supplier} onChange={value => changeFilter(() => setSupplier(value))} /></div>
        <div className={styles.mappingSelect}><CompactSelect label='Filtrar por categoría' options={categoryOptions} value={category} onChange={value => changeFilter(() => setCategory(value))} /></div>
        <Text aria-live='polite' color='gray-dark' role='status' size='sm'>{list.loading ? 'Cargando…' : rowsText(list.total)}</Text>
      </div>

      {canEdit && list.total > 0 && (
        <div aria-label='Forma de entrada para las filas del filtro' className={styles.bulk} role='group'>
          {pending
            ? <ConfirmAction pending={pending} saving={mutations.saving} onDone={() => setPending(null)} />
            : <>
              <Text size='sm'>Para {narrowed ? `las ${rowsText(list.total)} de este filtro` : `todas las ${rowsText(list.total)}`}:</Text>
              {ENTRY_OPTIONS.map(option => (
                <Button disabled={disabled} key={option.value} type='button' onClick={() => { if (isEntryMode(option.value)) {askBulk(option.label, { stockMode: option.value })} }}>{option.label}</Button>
              ))}
              {QUANTITY_OPTIONS.map(option => (
                <Button disabled={disabled} key={option.value} type='button' onClick={() => askBulk(option.label, { quantityMode: option.value === 'SET' ? 'SET' : 'ADD' })}>{option.label}</Button>
              ))}
            </>}
        </div>
      )}

      <div aria-live='polite' role='status'>{feedback && <Text color='gray-dark' size='sm'>{feedback}</Text>}</div>
      {(failure || list.errorMessage) && <div className={styles.alert} role='alert'><Text>{failure || list.errorMessage}</Text></div>}

      {invoiceGroups.length > 0 && (
        <section aria-label='Facturas de compra' className={styles.panel}>
          <Text as='h4' weight='bold'>Facturas de compra</Text>
          <ul className={styles.cardList}>
            {invoiceGroups.map(group => (
              <InvoiceForm
                disabled={disabled}
                documents={documents}
                group={group}
                key={group.key}
                onSave={document => { void saveInvoice(group, document) }}
                onUse={documentKey => { void assignInvoice(group, documentKey) }}
              />
            ))}
          </ul>
        </section>
      )}

      <section aria-label='Entrada de mercancía' className={styles.panel}>
        <Text as='h4' weight='bold'>Entrada de mercancía</Text>
        <div aria-busy={list.loading} className={`${styles.tableWrap} ${styles.stockEntryTable}`}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope='col'>Fila</th>
                <th scope='col'>Producto</th>
                <th className={styles.numeric} scope='col'>Cantidad</th>
                <th className={styles.numeric} scope='col'>Costo</th>
                <th scope='col'>Proveedor</th>
                <th scope='col'>Forma de entrada</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr className={row.state === 'SKIPPED' ? styles.rowSkipped : undefined} key={row.id}>
                  <td className={styles.numeric}>{row.rowNumber}</td>
                  <td>
                    {row.name ?? 'Sin nombre'}
                    {row.state === 'NEEDS_DECISION' && <div><StatusTag label='Falta información' size='sm' tone='pending' /></div>}
                    <ul className={styles.issues}>
                      {row.issues.map(issue => <li className={`${styles.issue} ${issue.level === 'ERROR' ? styles.issueError : ''}`} key={`${issue.code}-${issue.field ?? ''}`}>{issue.message}</li>)}
                    </ul>
                  </td>
                  <td className={styles.numeric}>{row.quantity === null ? '—' : formatNumber(row.quantity)}</td>
                  <td className={styles.numeric}><Money value={row.unitCost} /></td>
                  <td>{row.supplier ?? '—'}</td>
                  <td>{row.action === 'SKIP' ? <Text color='gray-dark' size='sm'>No se importará.</Text> : <EntryCell disabled={disabled} documents={documents} row={row} onSave={saveRow} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.loading && rows.length === 0 && <div className={styles.empty}>{narrowed ? 'Ningún producto coincide con este filtro.' : 'No hay productos en esta importación.'}</div>}
        </div>
      </section>

      <section aria-label='Impuestos' className={styles.panel}>
        <div className={styles.stack}>
          <Text as='h4' weight='bold'>Impuestos</Text>
          <Text color='gray-dark' size='sm'>
            {canTax
              ? 'Revisa el impuesto de cada producto. Cambiar el de varios a la vez es una acción aparte: una categoría puede tener productos con impuestos distintos.'
              : 'No tienes permiso para cambiar impuestos. Donde el archivo no trae un impuesto válido se usará el de la categoría o el del comercio.'}
          </Text>
        </div>
        {canTax && narrowed && list.total > 0 && !pending && (
          <div aria-label='Impuesto para las filas del filtro' className={styles.bulk} role='group'>
            <div className={styles.mappingSelect}><CompactSelect disabled={disabled} label='Impuesto para las filas del filtro' options={taxOptions} value={bulkTax} onChange={setBulkTax} /></div>
            <Button disabled={disabled || bulkTax === ''} type='button' onClick={() => askBulk(`Impuesto ${taxOptions.find(option => option.value === bulkTax)?.label ?? bulkTax}`, { taxCode: bulkTax })}>
              Aplicar a {rowsText(list.total)}
            </Button>
          </div>
        )}
        {rows.length === 0
          ? <EmptyState title='Sin productos para mostrar' />
          : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope='col'>Producto</th>
                    <th scope='col'>Impuesto del archivo</th>
                    <th scope='col'>Impuesto que se aplicará</th>
                    <th scope='col'>Precio incluye impuesto</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(row => {
                    const issue = row.issues.find(item => item.field === 'taxCode')
                    const profit = row.profit
                    return (
                      <tr key={row.id}>
                        <td>{row.name ?? 'Sin nombre'}</td>
                        <td>{row.taxCode ?? '—'}</td>
                        <td>
                          {profit?.taxLabel ? `${profit.taxLabel}${profit.taxRate ? ` (${percentText(profit.taxRate)})` : ''}` : '—'}
                          {issue && <div className={`${styles.issue} ${issue.level === 'ERROR' ? styles.issueError : ''}`}>{issue.message}</div>}
                          {issue && canTax && (
                            <div className={styles.decision}>
                              <CompactSelect disabled={disabled} label={`Impuesto, fila ${row.rowNumber}`} options={taxOptions} value='' onChange={value => { void saveRow({ id: row.id, taxCode: value }) }} />
                            </div>
                          )}
                          {issue && !canTax && <div className={styles.issue}>Se usará el impuesto de la categoría o del comercio.</div>}
                        </td>
                        <td>{profit?.priceIncludesTax === null || profit?.priceIncludesTax === undefined ? '—' : profit.priceIncludesTax ? 'Sí' : 'No'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
      </section>

      <Pager loading={list.loading} page={page} total={list.total} onPage={setPage} />

      <StepFooter
        hint={counting || canContinue ? '' : `Para continuar completa u omite ${[blocked > 0 ? `${rowsText(blocked)} con errores` : '', missing > 0 ? `${rowsText(missing)} con información pendiente` : ''].filter(Boolean).join(' y ')}.`}
        nextDisabled={!canContinue}
        onBack={onBack}
        onNext={onNext}
      />
    </div>
  )
}
