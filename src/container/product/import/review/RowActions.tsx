'use client'

import type {
  ProductImportField, ProductImportIssue, ProductImportRow, ProductImportRowPatch
} from 'npm-pkg-hook'
import {
  Button, Checkbox, formatNumber, Icon, Text
} from 'pkg-components'

import {
 AdjustReasonField, CompactSelect, type Option 
} from '../shared'
import { cellId } from './EditableCell'
import styles from './review.module.css'
import {
  EXISTING_PRICE, EXISTING_STOCK, isExistingRow, laterStepOf, laterText, needsMatch, type RowStatus
} from './rowStatus'

type ExistingChoice = 'set' | 'add' | 'data' | 'purchase' | 'skip'
type Save = (patch: ProductImportRowPatch) => Promise<boolean>

const NEW_PRODUCT = 'new-product'
const MATCH_CODES = new Set(['MATCH_REQUIRED', 'MATCH_NOT_FOUND', 'MATCH_CONFLICT'])
export const EXISTING_OPTIONS: Option[] = [
  { value: 'set', label: 'Dejar en esta cantidad' },
  { value: 'add', label: 'Sumar a lo que hay' },
  { value: 'data', label: 'No cambiar existencias' },
  { value: 'purchase', label: 'Registrar compra' },
  { value: 'skip', label: 'Omitir' }
]
const PRICE_OPTIONS: Option[] = [
  { value: 'file', label: 'Usar el precio del archivo' },
  { value: 'current', label: 'Conservar el precio actual' }
]
const UPDATE_FIELDS: ReadonlyArray<{ value: ProductImportField, label: string }> = [
  { value: 'NAME', label: 'Nombre' },
  { value: 'SALE_PRICE', label: 'Precio' },
  { value: 'CATEGORY', label: 'Categoría' },
  { value: 'TAX', label: 'Impuesto' },
  { value: 'BARCODE', label: 'Código' }
]
const EXISTING_PATCH: Readonly<Record<ExistingChoice, Omit<ProductImportRowPatch, 'id'>>> = {
  set: { action: 'UPDATE', quantityMode: 'SET' },
  add: { action: 'UPDATE', quantityMode: 'ADD' },
  data: { action: 'UPDATE', stockMode: 'NONE' },
  purchase: { action: 'UPDATE', stockMode: 'PURCHASE' },
  skip: { action: 'SKIP' }
}

const hasCode = (row: ProductImportRow, code: string) => row.issues.some(issue => issue.code === code)
/** Lo elegido para las existencias; null si falta elegir. */
const existingChoice = (row: ProductImportRow): ExistingChoice | null => {
  if (row.action === 'SKIP') {return 'skip'}
  if (hasCode(row, EXISTING_STOCK)) {return null}
  if (row.stockMode === 'PURCHASE') {return 'purchase'}
  if (row.quantityMode === 'SET' && row.quantity !== null && (row.stockMode !== 'NONE' || row.resultingStock === row.quantity)) {return 'set'}
  return row.stockMode === 'NONE' && !hasCode(row, 'COST_REQUIRED') ? 'data' : 'add'
}
/** El servidor devuelve `action: 'SKIP'` mientras la coincidencia está por decidir: no significa que el usuario la omitió. */
const showsMatch = (row: ProductImportRow) => needsMatch(row) || row.issues.some(issue => MATCH_CODES.has(issue.code))
const matchOptions = (row: ProductImportRow): Option[] => row.matches.map(match => ({
  value: match.productId,
  label: [match.name, match.barcode ?? match.sku, `${formatNumber(match.stock)} en existencia`].filter(Boolean).join(' · ')
}))
/** Lleva el foco a la celda que hay que corregir; las de importe pasan a edición al recibirlo. */
export const focusCell = (rowId: string, field: Parameters<typeof cellId>[1]) => {
  const element = document.getElementById(cellId(rowId, field))
  element?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  element?.focus()
}

interface RowProps {
  row: ProductImportRow
  status: RowStatus
  disabled: boolean
  onSave: Save
}

/** Decisión principal de la fila, visible sin abrir el detalle: coincidencia dudosa o qué hacer con un existente. */
export const RowDecision = ({ row, disabled, onSave }: Omit<RowProps, 'status'>) => {
  const save = (patch: Omit<ProductImportRowPatch, 'id'>) => { void onSave({ id: row.id, ...patch }) }
  if (showsMatch(row)) {
    const options: Option[] = [...matchOptions(row), { value: NEW_PRODUCT, label: 'Es un producto nuevo' }]
    const value = row.matchProductId ?? (row.action === 'CREATE' && row.state !== 'NEEDS_DECISION' ? NEW_PRODUCT : '')
    return (
      <div className={styles.decisionSelect}>
        <CompactSelect disabled={disabled} floatingList label={`¿Cuál producto es?, fila ${row.rowNumber}`} options={options} placeholder='¿Cuál producto es?' value={value}
          onChange={next => save(next === NEW_PRODUCT ? { action: 'CREATE' } : { action: 'UPDATE', matchProductId: next })} />
      </div>
    )
  }
  if (isExistingRow(row)) {
    const choice = existingChoice(row)
    if (choice !== null && hasCode(row, EXISTING_PRICE)) {
      return (
        <div className={styles.decisionSelect}>
          <CompactSelect disabled={disabled} floatingList label={`Qué precio usar, fila ${row.rowNumber}`} options={PRICE_OPTIONS} placeholder='¿Qué precio usar?' value=''
            onChange={value => save({ updateFields: value === 'file' ? ['SALE_PRICE'] : [] })} />
        </div>
      )
    }
    return (
      <div className={styles.decisionSelect}>
        <CompactSelect disabled={disabled} floatingList label={`Qué hacer, fila ${row.rowNumber}`} options={EXISTING_OPTIONS} placeholder='¿Qué hacer?' value={choice ?? ''}
          onChange={value => {
            if (EXISTING_OPTIONS.some(option => option.value === value)) {save(EXISTING_PATCH[value as ExistingChoice])}
          }} />
      </div>
    )
  }
  return null
}

/** Acción contextual principal según el problema: corregir la celda, resolver el duplicado o restaurar lo omitido. */
export const RowPrimaryAction = ({ row, status, disabled, onSave, onDetail }: RowProps & { onDetail: () => void }) => {
  if (status.validation === 'skipped' && !isExistingRow(row) && !showsMatch(row)) {
    return (
      <Button size='small' disabled={disabled} type='button' onClick={() => { void onSave({ id: row.id, action: row.matchProductId ? 'UPDATE' : 'CREATE' }) }}>
        <span className={styles.buttonContent}><Icon color='currentColor' icon='IconRestore' size={14} />Restaurar</span>
      </Button>
    )
  }
  if (status.validation !== 'fix' || showsMatch(row)) {return null}
  if (hasCode(row, 'DUPLICATE_IN_FILE')) {
    return <Button size='small' disabled={disabled} type='button' onClick={onDetail}>Resolver duplicado</Button>
  }
  if (hasCode(row, 'CODE_TAKEN')) {
    return <Button size='small' disabled={disabled} type='button' onClick={onDetail}>Elegir producto</Button>
  }
  const field = status.field
  if (field) {return <Button size='small' disabled={disabled} type='button' onClick={() => focusCell(row.id, field)}>Corregir</Button>}
  return <Button size='small' type='button' onClick={onDetail}>Ver qué falta</Button>
}

const IssueItem = ({ issue, row, tone }: { issue: ProductImportIssue, row: ProductImportRow, tone: 'error' | 'later' | 'warning' }) => {
  const icon = tone === 'error' ? 'IconError' : tone === 'later' ? 'IconInfo' : 'IconWarning'
  const field = issue.field
  const editable = field === 'name' || field === 'barcode' || field === 'category' || field === 'salePrice' || field === 'unitCost' || field === 'quantity'
  return (
    <li className={`${styles.issueItem} ${styles[`issue_${tone}`]}`}>
      <span aria-hidden='true' className={styles.issueIcon}><Icon color='currentColor' icon={icon} size={16} /></span>
      <span className={styles.issueText}>
        {tone === 'later' && <strong>{laterText(issue)}. </strong>}
        {issue.message}
      </span>
      {tone === 'error' && editable && field && (
        <button className={styles.linkButton} type='button' onClick={() => focusCell(row.id, field)}>Ir al campo</button>
      )}
    </li>
  )
}

/** Detalle de la fila: qué pasa, por qué y cómo se resuelve; y las opciones avanzadas de un producto existente. */
export const RowDetail = ({ row, disabled, onSave }: Omit<RowProps, 'status'>) => {
  const save = (patch: Omit<ProductImportRowPatch, 'id'>) => { void onSave({ id: row.id, ...patch }) }
  const errors = row.issues.filter(issue => issue.level === 'ERROR')
  const later = row.issues.filter(issue => laterStepOf(issue) !== null)
  const warnings = row.issues.filter(issue => issue.level === 'WARNING' && laterStepOf(issue) === null)
  const existing = isExistingRow(row) && row.action !== 'SKIP'
  const duplicate = row.issues.find(issue => issue.code === 'DUPLICATE_IN_FILE')
  const codeTaken = hasCode(row, 'CODE_TAKEN') && row.matchProductId

  return (
    <div className={styles.detail}>
      {errors.length > 0 && (
        <section aria-label='Corrige aquí' className={styles.detailGroup}>
          <Text size='sm' weight='bold'>Corrige aquí para continuar</Text>
          <ul className={styles.issueList}>{errors.map(issue => <IssueItem issue={issue} key={`${issue.code}-${issue.field ?? ''}`} row={row} tone='error' />)}</ul>
          {(duplicate ?? codeTaken) && (
            <div className={styles.detailActions}>
              {duplicate && <Button size='small' disabled={disabled} type='button' onClick={() => focusCell(row.id, 'barcode')}>Corregir el código</Button>}
              {codeTaken && <Button size='small' disabled={disabled} primary type='button' onClick={() => save({ action: 'UPDATE', matchProductId: row.matchProductId ?? undefined })}>Actualizar el producto existente</Button>}
              <Button size='small' disabled={disabled} type='button' onClick={() => save({ action: 'SKIP' })}>Omitir esta fila</Button>
            </div>
          )}
        </section>
      )}
      {later.length > 0 && (
        <section aria-label='Se completa después' className={styles.detailGroup}>
          <Text size='sm' weight='bold'>Se completa en los pasos siguientes</Text>
          <ul className={styles.issueList}>{later.map(issue => <IssueItem issue={issue} key={`${issue.code}-${issue.field ?? ''}`} row={row} tone='later' />)}</ul>
        </section>
      )}
      {warnings.length > 0 && (
        <section aria-label='Advertencias' className={styles.detailGroup}>
          <Text size='sm' weight='bold'>Para revisar</Text>
          <ul className={styles.issueList}>{warnings.map(issue => <IssueItem issue={issue} key={`${issue.code}-${issue.field ?? ''}`} row={row} tone='warning' />)}</ul>
        </section>
      )}
      {existing && (
        <section aria-label='Producto existente' className={styles.detailGroup}>
          <Text size='sm' weight='bold'>Producto existente</Text>
          {row.currentStock !== null && (
            <Text color='gray-dark' size='sm'>
              Hay {formatNumber(row.currentStock)} en existencia{row.resultingStock !== null && row.resultingStock !== row.currentStock ? ` · quedarán ${formatNumber(row.resultingStock)}` : ''}
            </Text>
          )}
          {row.matches.length > 1 && (
            <div className={styles.decisionSelect}>
              <CompactSelect disabled={disabled} label={`Producto del catálogo, fila ${row.rowNumber}`} options={matchOptions(row)} value={row.matchProductId ?? ''}
                onChange={value => save({ action: 'UPDATE', matchProductId: value })} />
            </div>
          )}
          <fieldset className={styles.fields}>
            <legend className={styles.legend}>Datos que se actualizan</legend>
            {UPDATE_FIELDS.map(item => {
              const checked = row.updateFields.includes(item.value)
              return (
                <Checkbox checked={checked} disabled={disabled} id={`update-${row.id}-${item.value}`} key={item.value} label={item.label}
                  onChange={() => save({ updateFields: checked ? row.updateFields.filter(field => field !== item.value) : [...row.updateFields, item.value] })} />
              )
            })}
          </fieldset>
        </section>
      )}
      {(row.stockMode === 'ADJUST' || Boolean(row.adjustReason)) && row.action !== 'SKIP' && <AdjustReasonField disabled={disabled} row={row} onSave={onSave} />}
      {errors.length === 0 && later.length === 0 && warnings.length === 0 && !existing && (
        <Text color='gray-dark' size='sm'>Sin observaciones: este producto está listo para importarse.</Text>
      )}
    </div>
  )
}
