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
  isExistingRow, laterStepOf, laterText, needsMatch, type RowStatus
} from './rowStatus'

type ExistingChoice = 'stock' | 'data' | 'purchase' | 'skip'
type Save = (patch: ProductImportRowPatch) => Promise<boolean>

const NEW_PRODUCT = 'new-product'
const MATCH_CODES = new Set(['MATCH_REQUIRED', 'MATCH_NOT_FOUND', 'MATCH_CONFLICT'])
export const EXISTING_OPTIONS: Option[] = [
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

const existingChoice = (row: ProductImportRow): ExistingChoice => {
  if (row.action === 'SKIP') {return 'skip'}
  if (row.stockMode === 'PURCHASE') {return 'purchase'}
  return row.stockMode === 'NONE' ? 'data' : 'stock'
}
const hasCode = (row: ProductImportRow, code: string) => row.issues.some(issue => issue.code === code)
const showsMatch = (row: ProductImportRow) => row.action !== 'SKIP' && (needsMatch(row) || row.issues.some(issue => MATCH_CODES.has(issue.code)))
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
    const options: Option[] = [
      ...row.matches.map(match => ({
        value: match.productId,
        label: [match.name, match.barcode ?? match.sku, `${formatNumber(match.stock)} en existencia`].filter(Boolean).join(' · ')
      })),
      { value: NEW_PRODUCT, label: 'Es un producto nuevo' }
    ]
    const value = row.matchProductId ?? (row.action === 'CREATE' && row.state !== 'NEEDS_DECISION' ? NEW_PRODUCT : '')
    return (
      <div className={styles.decisionSelect}>
        <CompactSelect disabled={disabled} label={`¿Cuál producto es?, fila ${row.rowNumber}`} options={options} placeholder='¿Cuál producto es?' value={value}
          onChange={next => save(next === NEW_PRODUCT ? { action: 'CREATE' } : { action: 'UPDATE', matchProductId: next })} />
      </div>
    )
  }
  if (isExistingRow(row)) {
    const choice = existingChoice(row)
    return (
      <div className={styles.decisionSelect}>
        <CompactSelect disabled={disabled} label={`Qué hacer, fila ${row.rowNumber}`} options={EXISTING_OPTIONS} placeholder='Qué hacer' value={choice}
          onChange={value => {
            const next = EXISTING_OPTIONS.some(option => option.value === value) ? value as ExistingChoice : choice
            save(next === 'data' ? { ...EXISTING_PATCH.data, updateFields: row.updateFields.length ? row.updateFields : ['SALE_PRICE'] } : EXISTING_PATCH[next])
          }} />
      </div>
    )
  }
  return null
}

/** Acción contextual principal según el problema: corregir la celda, resolver el duplicado o restaurar lo omitido. */
export const RowPrimaryAction = ({ row, status, disabled, onSave, onDetail }: RowProps & { onDetail: () => void }) => {
  if (status.validation === 'skipped' && !isExistingRow(row)) {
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
    return <Button size='small' disabled={disabled} type='button' onClick={onDetail}>Revisar coincidencia</Button>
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
  const choice = existingChoice(row)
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
          {choice === 'stock' && (
            <div className={styles.decisionSelect}>
              <CompactSelect disabled={disabled} label={`Cómo contar la cantidad, fila ${row.rowNumber}`} options={QUANTITY_OPTIONS} value={row.quantityMode}
                onChange={value => save({ quantityMode: value === 'SET' ? 'SET' : 'ADD' })} />
            </div>
          )}
          {choice === 'data' && (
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
          )}
        </section>
      )}
      {(row.stockMode === 'ADJUST' || Boolean(row.adjustReason)) && row.action !== 'SKIP' && <AdjustReasonField disabled={disabled} row={row} onSave={onSave} />}
      {errors.length === 0 && later.length === 0 && warnings.length === 0 && !existing && (
        <Text color='gray-dark' size='sm'>Sin observaciones: este producto está listo para importarse.</Text>
      )}
    </div>
  )
}
