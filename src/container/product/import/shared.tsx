'use client'

import type {
  ProductImportProfitStatus, ProductImportRow, ProductImportRowPatch, ProductImportStatus
} from 'npm-pkg-hook'
import {
  Button, formatNumber, NewSelect as SelectInput, NumberFormat, StatusTag, Text
} from 'pkg-components'
import {
  type ComponentProps, type ReactNode, useEffect, useState
} from 'react'

import styles from './styles.module.css'

export interface Option { [key: string]: unknown, value: string, label: string }
export type Tone = ComponentProps<typeof StatusTag>['tone']
export type SaveRow = (patch: ProductImportRowPatch) => Promise<boolean>
/** Acción masiva a la espera de confirmación. */
export interface PendingAction { label: string, rows: number, run: () => Promise<void> }

export const PAGE_SIZE = 50
export const NOT_COMPUTABLE = 'No se puede calcular'

export const rowsText = (rows: number) => `${formatNumber(rows)} ${rows === 1 ? 'fila' : 'filas'}`
export const productsText = (rows: number) => `${formatNumber(rows)} ${rows === 1 ? 'producto' : 'productos'}`
export const isExistingRow = (row: ProductImportRow) => row.kind === 'EXISTING' || (row.action === 'UPDATE' && Boolean(row.matchProductId))
/** Porcentaje que entrega el servidor, con el formato numérico del comercio. No es un cálculo. */
export const percentText = (value: string | null | undefined): string =>
  value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? '—' : `${formatNumber(Number(value), { maximumFractionDigits: 2 })} %`

export const JOB_STATUS: Readonly<Record<ProductImportStatus, { label: string, tone: Tone }>> = {
  PENDING: { label: 'Borrador', tone: 'pending' },
  VALIDATING: { label: 'Revisando', tone: 'progress' },
  QUEUED: { label: 'En cola', tone: 'pending' },
  PROCESSING: { label: 'Procesando', tone: 'progress' },
  COMPLETED: { label: 'Completada', tone: 'success' },
  COMPLETED_WITH_ERRORS: { label: 'Completada con errores', tone: 'review' },
  CANCELLED: { label: 'Cancelada', tone: 'expired' },
  FAILED: { label: 'Falló', tone: 'failed' }
}
export const PROFIT_STATUS: Readonly<Record<ProductImportProfitStatus, { label: string, tone: Tone }>> = {
  LOSS: { label: 'Pérdida', tone: 'failed' },
  ZERO: { label: 'Sin utilidad', tone: 'review' },
  BELOW_TARGET: { label: 'Bajo el objetivo', tone: 'pending' },
  OK: { label: 'Rentable', tone: 'success' },
  UNKNOWN: { label: NOT_COMPUTABLE, tone: 'expired' }
}

/** Monto del servidor. Sin dato se muestra una raya, nunca cero. */
export const Money = ({ value }: { value: string | null | undefined }) =>
  value === null || value === undefined || value === '' ? <span aria-label='Sin dato'>—</span> : <NumberFormat value={value} />

export const CompactSelect = ({ label, options, value, disabled = false, placeholder, floatingList = false, density, onChange, onSearch }: {
  label: string, options: Option[], value: string, disabled?: boolean, placeholder?: string, floatingList?: boolean, density?: 'default' | 'compact', onChange: (value: string) => void, onSearch?: (query: string) => void
}) => (
  <SelectInput<Option>
    ariaLabel={label}
    autoSelectDefault={false}
    density={density}
    disabled={disabled}
    floatingList={floatingList}
    getOptionLabel={option => option.label}
    getOptionValue={option => option.value}
    name={label}
    options={options}
    placeholder={placeholder ?? label}
    value={value}
    onSearch={onSearch}
    onValueChange={next => { if (next !== null && next !== undefined && String(next) !== value) {onChange(String(next))} }}
  />
)

export const Pager = ({ page, total, loading, neutral = false, onPage }: { page: number, total: number, loading: boolean, neutral?: boolean, onPage: (page: number) => void }) => {
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  if (total <= PAGE_SIZE) {return null}
  return (
    <div className={styles.pager}>
      <Text color='gray-dark' role='status' size='sm'>Página {Math.min(page, totalPages - 1) + 1} de {totalPages}</Text>
      <div className={styles.inline}>
        <Button disabled={page === 0 || loading} neutral={neutral} type='button' onClick={() => onPage(Math.max(0, page - 1))}>Anterior</Button>
        <Button disabled={page >= totalPages - 1 || loading} neutral={neutral} type='button' onClick={() => onPage(page + 1)}>Siguiente</Button>
      </div>
    </div>
  )
}

/** Confirmación en línea de una acción sobre varias filas. */
export const ConfirmAction = ({ pending, saving, onDone }: { pending: PendingAction, saving: boolean, onDone: () => void }) => (
  <>
    <Text size='sm'>¿Aplicar «{pending.label}» a {rowsText(pending.rows)}?</Text>
    <Button disabled={saving} primary type='button' onClick={() => { onDone(); void pending.run() }}>Aplicar</Button>
    <Button type='button' onClick={onDone}>Cancelar</Button>
  </>
)

export const StepFooter = ({ hint = '', nextLabel = 'Continuar', nextDisabled = false, neutralBack = false, className = '', onBack, onNext }: {
  hint?: string, nextLabel?: string, nextDisabled?: boolean, neutralBack?: boolean, className?: string, onBack: () => void, onNext?: () => void
}) => (
  <div className={`${styles.footer} ${className}`.trim()}>
    <Button neutral={neutralBack} type='button' onClick={onBack}>Atrás</Button>
    <div className={styles.inline}>
      <Text aria-live='polite' className={styles.hint} role='status'>{hint}</Text>
      {onNext && <Button disabled={nextDisabled} primary type='button' onClick={onNext}>{nextLabel}</Button>}
    </div>
  </div>
)

export const EmptyState = ({ title, children }: { title: string, children?: ReactNode }) => (
  <div className={styles.placeholder}>
    <Text weight='bold'>{title}</Text>
    {children && <Text color='gray-dark' size='sm'>{children}</Text>}
  </div>
)

/** Motivo de la baja: obligatorio cuando la cantidad indicada deja menos existencias de las que hay. */
export const AdjustReasonField = ({ row, disabled, onSave }: { row: ProductImportRow, disabled: boolean, onSave: SaveRow }) => {
  const stored = row.adjustReason ?? ''
  const [value, setValue] = useState(stored)
  useEffect(() => { setValue(stored) }, [stored])
  const commit = () => {
    const next = value.trim()
    if (next === stored) {return}
    void onSave(next === '' ? { id: row.id, clearFields: ['adjustReason'] } : { id: row.id, adjustReason: next })
  }
  return (
    <label className={styles.stack}>
      <span className={styles.hint}>Motivo de la baja</span>
      <input
        aria-invalid={row.stockMode === 'ADJUST' && stored === ''}
        aria-label={`Motivo de la baja, fila ${row.rowNumber}`}
        className={styles.textInput}
        disabled={disabled}
        maxLength={500}
        placeholder='Ej.: producto vencido, conteo físico'
        value={value}
        onBlur={commit}
        onChange={event => setValue(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commit() } }}
      />
    </label>
  )
}
