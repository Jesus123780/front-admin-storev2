'use client'

import {
  type ProductImportBulkPatch, type ProductImportField, type ProductImportRow, type ProductImportRowFilter, type ProductImportRowKind,
  type ProductImportRowPatch, type ProductImportRowState, type ProductImportSummary, useProductImportMutations, useProductImportRows
} from 'npm-pkg-hook'
import {
  Button, Checkbox, formatNumber, NewSelect as SelectInput, StatusTag, Text
} from 'pkg-components'
import {
  type ComponentProps, type KeyboardEvent, useEffect, useMemo, useState
} from 'react'

import { AdjustReasonField } from './shared'
import type { WizardStepProps } from './steps'
import styles from './styles.module.css'

type FilterKey = 'all' | 'new' | 'existing' | 'duplicates' | 'errors' | 'warnings' | 'decisions'
type EditableField = 'name' | 'barcode' | 'category' | 'salePrice' | 'unitCost' | 'quantity'
type ExistingChoice = 'stock' | 'data' | 'purchase' | 'skip'
type Tone = ComponentProps<typeof StatusTag>['tone']
interface Option { [key: string]: unknown, value: string, label: string }
interface PendingBulk { label: string, rows: number, patch: ProductImportBulkPatch }

const PAGE_SIZE = 50
const NEW_PRODUCT = 'new-product'
const BLOCKED_FILTER: ProductImportRowFilter = { state: 'BLOCKED' }

const CARDS: ReadonlyArray<{ key: FilterKey, label: string, filter: ProductImportRowFilter, count: (summary: ProductImportSummary) => number }> = [
  { key: 'all', label: 'Todos', filter: {}, count: summary => summary.totalRows },
  { key: 'new', label: 'Nuevos', filter: { kind: 'NEW' }, count: summary => summary.newRows },
  { key: 'existing', label: 'Existentes', filter: { kind: 'EXISTING' }, count: summary => summary.existingRows },
  { key: 'duplicates', label: 'Duplicados', filter: { kind: 'DUPLICATE_IN_FILE' }, count: summary => summary.duplicateRows },
  { key: 'errors', label: 'Con errores', filter: { issueLevel: 'ERROR' }, count: summary => summary.errorRows },
  { key: 'warnings', label: 'Con advertencias', filter: { issueLevel: 'WARNING' }, count: summary => summary.warningRows },
  { key: 'decisions', label: 'Por decidir', filter: { state: 'NEEDS_DECISION' }, count: summary => summary.decisionRows }
]
const STATE_TAG: Readonly<Record<ProductImportRowState, { label: string, tone: Tone }>> = {
  READY: { label: 'Lista', tone: 'success' },
  BLOCKED: { label: 'Con errores', tone: 'failed' },
  NEEDS_DECISION: { label: 'Por decidir', tone: 'pending' },
  SKIPPED: { label: 'Omitida', tone: 'expired' },
  PROCESSING: { label: 'En proceso', tone: 'progress' },
  DONE: { label: 'Importada', tone: 'success' },
  FAILED: { label: 'Falló', tone: 'failed' }
}
const KIND_LABEL: Readonly<Record<ProductImportRowKind, string>> = {
  NEW: 'Producto nuevo',
  EXISTING: 'Ya existe en tu catálogo',
  DUPLICATE_IN_FILE: 'Repetido en el archivo',
  AMBIGUOUS: 'Se parece a otro producto'
}
const COLUMNS: ReadonlyArray<{ field: EditableField, label: string, numeric?: boolean }> = [
  { field: 'name', label: 'Nombre' },
  { field: 'barcode', label: 'Código' },
  { field: 'category', label: 'Categoría' },
  { field: 'salePrice', label: 'Precio', numeric: true },
  { field: 'unitCost', label: 'Costo', numeric: true },
  { field: 'quantity', label: 'Cantidad', numeric: true }
]
const EXISTING_OPTIONS: Option[] = [
  { value: 'stock', label: 'Actualizar existencias' },
  { value: 'data', label: 'Actualizar datos' },
  { value: 'purchase', label: 'Registrar compra' },
  { value: 'skip', label: 'Omitir' }
]
const QUANTITY_OPTIONS: Option[] = [
  { value: 'ADD', label: 'Sumar a lo que hay' },
  { value: 'SET', label: 'Dejar en esta cantidad' }
]
const UPDATE_FIELDS: ReadonlyArray<{ value: ProductImportField, label: string }> = [
  { value: 'NAME', label: 'Nombre' },
  { value: 'SALE_PRICE', label: 'Precio' },
  { value: 'CATEGORY', label: 'Categoría' },
  { value: 'TAX', label: 'Impuesto' },
  { value: 'BARCODE', label: 'Código' }
]
const EXISTING_PATCH: Readonly<Record<ExistingChoice, Omit<ProductImportRowPatch, 'id'>>> = {
  stock: { action: 'UPDATE', stockMode: 'OPENING', updateFields: [] },
  data: { action: 'UPDATE', stockMode: 'NONE' },
  purchase: { action: 'UPDATE', stockMode: 'PURCHASE' },
  skip: { action: 'SKIP' }
}

const rowsText = (rows: number) => `${formatNumber(rows)} ${rows === 1 ? 'fila' : 'filas'}`
const isExisting = (row: ProductImportRow) => row.kind === 'EXISTING' || (row.action === 'UPDATE' && Boolean(row.matchProductId))
const needsMatch = (row: ProductImportRow) => row.kind === 'AMBIGUOUS' || row.matches.length > 1
const existingChoice = (row: ProductImportRow): ExistingChoice => {
  if (row.action === 'SKIP') {return 'skip'}
  if (row.stockMode === 'PURCHASE') {return 'purchase'}
  return row.stockMode === 'NONE' ? 'data' : 'stock'
}
const cellText = (row: ProductImportRow, field: EditableField): string => {
  const value = row[field]
  return value === null || value === undefined ? '' : String(value)
}

const EditableCell = ({ row, field, label, numeric = false, disabled, onSave }: {
  row: ProductImportRow, field: EditableField, label: string, numeric?: boolean, disabled: boolean, onSave: (patch: ProductImportRowPatch) => Promise<boolean>
}) => {
  const stored = cellText(row, field)
  const [value, setValue] = useState(stored)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // El servidor devuelve el valor normalizado: lo que se ve es siempre lo que quedó guardado.
  useEffect(() => { setValue(stored); setError('') }, [stored])
  const issue = row.issues.find(item => item.field === field && item.level === 'ERROR')

  const commit = async () => {
    const next = value.trim()
    if (next === stored || saving) { setValue(stored); return }
    let patch: ProductImportRowPatch
    if (field === 'quantity') {
      if (next !== '' && !/^\d{1,9}$/.test(next)) { setError('Escribe un número entero.'); return }
      patch = next === '' ? { id: row.id, clearFields: ['quantity'] } : { id: row.id, quantity: Number.parseInt(next, 10) }
    } else {
      // Vaciar una celda deja el campo sin valor en el servidor; no se envía texto vacío.
      patch = next === '' ? { id: row.id, clearFields: [field] } : { id: row.id, [field]: next }
    }
    setError('')
    setSaving(true)
    const saved = await onSave(patch)
    setSaving(false)
    if (!saved) {setError('No se guardó.')}
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') { event.preventDefault(); void commit() }
    if (event.key === 'Escape') { setValue(stored); setError('') }
  }

  return (
    <>
      <input
        aria-busy={saving}
        aria-invalid={Boolean(issue) || Boolean(error)}
        aria-label={`${label}, fila ${row.rowNumber}`}
        autoComplete='off'
        className={`${styles.cellInput} ${field === 'name' ? styles.cellName : ''} ${numeric ? styles.numeric : ''}`}
        disabled={disabled}
        inputMode={field === 'quantity' ? 'numeric' : numeric ? 'decimal' : 'text'}
        maxLength={field === 'name' ? 180 : 60}
        title={issue?.message}
        value={value}
        onBlur={() => { void commit() }}
        onChange={event => setValue(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {error && <span className={styles.cellError} role='alert'>{error}</span>}
    </>
  )
}

const RowDecision = ({ row, disabled, onSave }: { row: ProductImportRow, disabled: boolean, onSave: (patch: ProductImportRowPatch) => Promise<boolean> }) => {
  const save = (patch: Omit<ProductImportRowPatch, 'id'>) => { void onSave({ id: row.id, ...patch }) }
  const existing = isExisting(row)
  const choice = existingChoice(row)
  const matchOptions: Option[] = [
    ...row.matches.map(match => ({
      value: match.productId,
      label: [match.name, match.barcode ?? match.sku, `${formatNumber(match.stock)} en existencia`].filter(Boolean).join(' · ')
    })),
    { value: NEW_PRODUCT, label: 'Es un producto nuevo' }
  ]
  const matchValue = row.matchProductId ?? (row.action === 'CREATE' && row.state !== 'NEEDS_DECISION' ? NEW_PRODUCT : '')
  const select = (label: string, options: Option[], value: string, onChange: (value: string) => void) => (
    <SelectInput<Option>
      ariaLabel={`${label}, fila ${row.rowNumber}`}
      autoSelectDefault={false}
      disabled={disabled}
      getOptionLabel={option => option.label}
      getOptionValue={option => option.value}
      name={`${label}-${row.id}`}
      options={options}
      placeholder={label}
      value={value}
      onValueChange={next => { if (next !== null && next !== undefined && String(next) !== value) {onChange(String(next))} }}
    />
  )

  if (row.action === 'SKIP' && !existing) {
    return (
      <div className={styles.decision}>
        <Text color='gray-dark' size='sm'>No se importará.</Text>
        <Button disabled={disabled} type='button' onClick={() => save({ action: row.matchProductId ? 'UPDATE' : 'CREATE' })}>Incluir</Button>
      </div>
    )
  }
  return (
    <div className={styles.decision}>
      {needsMatch(row) && select('¿Cuál producto es?', matchOptions, matchValue, value => save(value === NEW_PRODUCT ? { action: 'CREATE' } : { action: 'UPDATE', matchProductId: value }))}
      {existing && select('Qué hacer', EXISTING_OPTIONS, choice, value => {
        const next = EXISTING_OPTIONS.some(option => option.value === value) ? value as ExistingChoice : choice
        save(next === 'data' ? { ...EXISTING_PATCH.data, updateFields: row.updateFields.length ? row.updateFields : ['SALE_PRICE'] } : EXISTING_PATCH[next])
      })}
      {existing && choice === 'stock' && select('Cómo contar la cantidad', QUANTITY_OPTIONS, row.quantityMode, value => save({ quantityMode: value === 'SET' ? 'SET' : 'ADD' }))}
      {existing && choice === 'data' && (
        <fieldset className={styles.fields}>
          <legend className={styles.visuallyHidden}>Datos que se actualizan en la fila {row.rowNumber}</legend>
          {UPDATE_FIELDS.map(item => {
            const checked = row.updateFields.includes(item.value)
            return (
              <Checkbox
                checked={checked}
                disabled={disabled}
                id={`update-${row.id}-${item.value}`}
                key={item.value}
                label={item.label}
                onChange={() => save({ updateFields: checked ? row.updateFields.filter(field => field !== item.value) : [...row.updateFields, item.value] })}
              />
            )
          })}
        </fieldset>
      )}
      {(row.stockMode === 'ADJUST' || Boolean(row.adjustReason)) && choice !== 'skip' && <AdjustReasonField disabled={disabled} row={row} onSave={onSave} />}
      {existing && row.currentStock !== null && choice !== 'skip' && (
        <Text color='gray-dark' size='sm'>
          Hay {formatNumber(row.currentStock)}{row.resultingStock !== null && row.resultingStock !== row.currentStock ? ` · quedarán ${formatNumber(row.resultingStock)}` : ''}
        </Text>
      )}
      {!existing && <Button disabled={disabled} type='button' onClick={() => save({ action: 'SKIP' })}>Omitir</Button>}
    </div>
  )
}

/** Paso 2: revisar, corregir y decidir sobre las filas del borrador. Nada se escribe aún en el catálogo. */
export const ReviewStep = ({ jobId, summary, canEdit, blockedRows, decisionRows, onBack, onNext }: WizardStepProps) => {
  const [filterKey, setFilterKey] = useState<FilterKey>('all')
  const [searchText, setSearchText] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [pendingBulk, setPendingBulk] = useState<PendingBulk | null>(null)
  const [feedback, setFeedback] = useState('')
  const [failure, setFailure] = useState('')
  const mutations = useProductImportMutations()

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchText.trim()
      if (next === search) {return}
      setSearch(next)
      setPage(0)
    }, 300)
    return () => clearTimeout(timer)
  }, [search, searchText])

  const card = CARDS.find(item => item.key === filterKey) ?? CARDS[0]
  const filter = useMemo<ProductImportRowFilter>(() => search ? { ...card.filter, search } : card.filter, [card, search])
  const list = useProductImportRows(jobId, filter, { limit: PAGE_SIZE, offset: page * PAGE_SIZE })
  const totalPages = Math.max(1, Math.ceil(list.total / PAGE_SIZE))
  useEffect(() => {
    if (!list.loading && !list.errorMessage && page > totalPages - 1) {setPage(totalPages - 1)}
  }, [list.loading, list.errorMessage, page, totalPages])

  const report = (ok: boolean, message: string | null, done: string): boolean => {
    setFeedback(ok ? done : '')
    setFailure(ok ? '' : message || 'No se pudo guardar el cambio. Inténtalo de nuevo.')
    return ok
  }
  const saveRow = async (patch: ProductImportRowPatch): Promise<boolean> => {
    if (!jobId) {return false}
    const result = await mutations.updateProductImportRows(jobId, [patch])
    return report(result.success, result.message, 'Cambio guardado.')
  }
  const applyBulk = async () => {
    if (!jobId || !pendingBulk) {return}
    const bulk = pendingBulk
    setPendingBulk(null)
    const result = await mutations.bulkUpdateProductImportRows(jobId, bulk.patch)
    report(result.success, result.message, `«${bulk.label}» se aplicó a ${rowsText(bulk.rows)}.`)
  }
  const askBulk = (label: string, patch: Omit<ProductImportBulkPatch, 'filter'>, target: ProductImportRowFilter = filter, rows: number = list.total) => {
    setFeedback('')
    setFailure('')
    setPendingBulk({ label, rows, patch: { ...patch, filter: target } })
  }
  const selectFilter = (key: FilterKey) => {
    setFilterKey(key)
    setPage(0)
    setPendingBulk(null)
  }

  const blocked = blockedRows ?? 0
  const decisions = decisionRows ?? 0
  const counting = blockedRows === null || decisionRows === null
  const canContinue = Boolean(jobId) && !counting && blocked === 0 && decisions === 0
  const editable = canEdit && !mutations.saving
  const narrowed = filterKey !== 'all' || search !== ''

  const bulkBarVisible = canEdit && narrowed && list.total > 0
  const bulkConfirm = pendingBulk && (
    <>
      <Text size='sm'>¿Aplicar «{pendingBulk.label}» a {rowsText(pendingBulk.rows)}?</Text>
      <Button disabled={mutations.saving} primary type='button' onClick={() => { void applyBulk() }}>Aplicar</Button>
      <Button type='button' onClick={() => setPendingBulk(null)}>Cancelar</Button>
    </>
  )

  if (!jobId) {
    return (
      <div className={styles.panel}>
        <div className={styles.placeholder}>
          <Text weight='bold'>Aún no hay productos para revisar</Text>
          <Text color='gray-dark' size='sm'>Carga un archivo en el paso 1 para ver aquí tus productos.</Text>
        </div>
        <div className={styles.footer}><Button type='button' onClick={onBack}>Atrás</Button></div>
      </div>
    )
  }

  return (
    <div className={styles.panel}>
      <div aria-label='Filtrar productos' className={styles.cards} role='group'>
        {CARDS.map(item => (
          <button aria-pressed={item.key === filterKey} className={styles.card} key={item.key} type='button' onClick={() => selectFilter(item.key)}>
            <span className={styles.cardCount}>{summary ? formatNumber(item.count(summary)) : '–'}</span>
            <span className={styles.cardLabel}>{item.label}</span>
          </button>
        ))}
      </div>

      <div className={styles.toolbar}>
        <input
          aria-label='Buscar por nombre o código'
          className={styles.search}
          placeholder='Buscar por nombre o código'
          type='search'
          value={searchText}
          onChange={event => setSearchText(event.target.value)}
        />
        <Text aria-live='polite' color='gray-dark' role='status' size='sm'>
          {list.loading ? 'Cargando…' : `${rowsText(list.total)}${narrowed ? ` en «${card.label}»${search ? ` con “${search}”` : ''}` : ''}`}
        </Text>
      </div>

      {bulkBarVisible && (
        <div aria-label='Acciones para las filas del filtro' className={styles.bulk} role='group'>
          {pendingBulk
            ? bulkConfirm
            : <>
              <Text size='sm'>Para {list.total === 1 ? 'la fila' : `las ${rowsText(list.total)}`} de este filtro:</Text>
              <Button disabled={!editable} type='button' onClick={() => askBulk('Omitir', { action: 'SKIP' })}>Omitir</Button>
              {filterKey === 'existing' && <>
                <Button disabled={!editable} type='button' onClick={() => askBulk('Actualizar existencias', { action: 'UPDATE', stockMode: 'OPENING' })}>Actualizar existencias</Button>
                <Button disabled={!editable} type='button' onClick={() => askBulk('Registrar compra', { action: 'UPDATE', stockMode: 'PURCHASE' })}>Registrar compra</Button>
                <Button disabled={!editable} type='button' onClick={() => askBulk('Sumar a lo que hay', { quantityMode: 'ADD' })}>Sumar a lo que hay</Button>
                <Button disabled={!editable} type='button' onClick={() => askBulk('Dejar en esta cantidad', { quantityMode: 'SET' })}>Dejar en esta cantidad</Button>
              </>}
            </>}
        </div>
      )}

      <div aria-live='polite' role='status'>{feedback && <Text color='gray-dark' size='sm'>{feedback}</Text>}</div>
      {(failure || list.errorMessage) && <div className={styles.alert} role='alert'><Text>{failure || list.errorMessage}</Text></div>}

      <div aria-busy={list.loading} className={styles.tableWrap}>
        <table className={styles.table}>
          <caption className={styles.visuallyHidden}>Productos del archivo. Puedes corregir cada celda; se guarda al salir de ella o con Enter.</caption>
          <thead>
            <tr>
              <th scope='col'>Fila</th>
              <th scope='col'>Estado</th>
              {COLUMNS.map(column => <th className={column.numeric ? styles.numeric : undefined} key={column.field} scope='col'>{column.label}</th>)}
              <th scope='col'>Qué hacer</th>
            </tr>
          </thead>
          <tbody>
            {list.items.map(row => {
              const tag = STATE_TAG[row.state]
              return (
                <tr className={row.state === 'SKIPPED' ? styles.rowSkipped : undefined} key={row.id}>
                  <td className={styles.numeric}>{row.rowNumber}</td>
                  <td>
                    <StatusTag label={tag.label} size='sm' tone={tag.tone} />
                    <ul className={styles.issues}>
                      <li className={styles.issue}>{KIND_LABEL[row.kind]}</li>
                      {row.issues.map(issue => (
                        <li className={`${styles.issue} ${issue.level === 'ERROR' ? styles.issueError : ''}`} key={`${issue.code}-${issue.field ?? ''}`}>{issue.message}</li>
                      ))}
                    </ul>
                  </td>
                  {COLUMNS.map(column => (
                    <td key={column.field}>
                      <EditableCell disabled={!editable} field={column.field} label={column.label} numeric={column.numeric} row={row} onSave={saveRow} />
                    </td>
                  ))}
                  <td><RowDecision disabled={!editable} row={row} onSave={saveRow} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!list.loading && !list.errorMessage && list.items.length === 0 && (
          <div className={styles.empty}>{narrowed ? 'Ningún producto coincide con este filtro.' : 'Este archivo no tiene productos para revisar.'}</div>
        )}
      </div>

      {list.total > PAGE_SIZE && (
        <div className={styles.pager}>
          <Text color='gray-dark' role='status' size='sm'>Página {Math.min(page, totalPages - 1) + 1} de {totalPages}</Text>
          <div className={styles.inline}>
            <Button disabled={page === 0 || list.loading} type='button' onClick={() => setPage(current => Math.max(0, current - 1))}>Anterior</Button>
            <Button disabled={page >= totalPages - 1 || list.loading} type='button' onClick={() => setPage(current => current + 1)}>Siguiente</Button>
          </div>
        </div>
      )}

      {!counting && !canContinue && (
        <div className={styles.blocker}>
          <Text>
            Para continuar, corrige u omite {[blocked > 0 ? `${rowsText(blocked)} con errores` : '', decisions > 0 ? `${rowsText(decisions)} por decidir` : ''].filter(Boolean).join(' y ')}.
          </Text>
          <div className={styles.inline}>
            {blocked > 0 && <Button type='button' onClick={() => selectFilter('errors')}>Ver las que tienen errores</Button>}
            {decisions > 0 && <Button type='button' onClick={() => selectFilter('decisions')}>Ver las que faltan por decidir</Button>}
            {blocked > 0 && canEdit && !pendingBulk && (
              <Button disabled={!editable} type='button' onClick={() => askBulk('Omitir las filas con errores', { action: 'SKIP' }, BLOCKED_FILTER, blocked)}>Omitir las filas con errores</Button>
            )}
            {!bulkBarVisible && bulkConfirm}
          </div>
        </div>
      )}

      <div className={styles.footer}>
        <Button type='button' onClick={onBack}>Atrás</Button>
        <Button disabled={!canContinue} primary type='button' onClick={onNext}>Continuar</Button>
      </div>
    </div>
  )
}
