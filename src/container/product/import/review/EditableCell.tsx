'use client'

import type { ProductImportRow, ProductImportRowPatch } from 'npm-pkg-hook'
import { formatExactMoney, formatNumber, NumberFormat } from 'pkg-components'
import {
  type KeyboardEvent, useEffect, useState
} from 'react'

import styles from './review.module.css'
import type { EditableField } from './rowStatus'

export type CellKind = 'text' | 'money' | 'integer'

/** Id estable de una celda: «Corregir» lleva el foco a ella. */
export const cellId = (rowId: string, field: EditableField): string => `import-review-${rowId}-${field}`

const stored = (row: ProductImportRow, field: EditableField): string => {
  const value = row[field]
  return value === null || value === undefined ? '' : String(value)
}

interface EditableCellProps {
  row: ProductImportRow
  field: EditableField
  label: string
  kind?: CellKind
  /** El servidor marcó un problema en esta celda. */
  invalid: boolean
  /** Mensaje del servidor para el problema de la celda. */
  hint?: string
  disabled: boolean
  className?: string
  placeholder?: string
  onSave: (patch: ProductImportRowPatch) => Promise<boolean>
}

/**
 * Celda corregible. Texto: campo sin borde hasta pasar el cursor. Importes y cantidades: se muestran con el formato del
 * comercio (NumberFormat) y pasan a edición al recibir el foco o un clic. Se guarda al salir o con Enter; Escape descarta.
 */
export const EditableCell = ({
  row, field, label, kind = 'text', invalid, hint, disabled, className, placeholder, onSave
}: EditableCellProps) => {
  const saved = stored(row, field)
  const [value, setValue] = useState(saved)
  const [editing, setEditing] = useState(kind === 'text')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  // El servidor devuelve el valor normalizado: lo que se ve es siempre lo que quedó guardado.
  useEffect(() => { setValue(saved); setError('') }, [saved])

  const id = cellId(row.id, field)
  const accessibleLabel = `${label}, fila ${row.rowNumber}`
  const numeric = kind !== 'text'

  const commit = async () => {
    const next = value.trim()
    if (next === saved || saving) { setValue(saved); if (kind !== 'text') {setEditing(false)} return }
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
    const ok = await onSave(patch)
    setSaving(false)
    if (!ok) {setError('No se guardó.'); return}
    if (kind !== 'text') {setEditing(false)}
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') { event.preventDefault(); void commit() }
    if (event.key === 'Escape') { setValue(saved); setError(''); if (kind !== 'text') {setEditing(false)} }
  }
  const describedBy = error ? `${id}-error` : undefined

  if (!editing && !error) {
    // El nombre accesible incluye el valor visible: si no, el lector anuncia el campo sin decir cuánto vale.
    const shown = saved === '' ? placeholder ?? 'sin valor' : kind === 'money' ? formatExactMoney(saved, { hideZeroCents: true }) : formatNumber(Number(saved))
    return (
      <button
        aria-label={`${accessibleLabel}: ${shown}${invalid && hint ? `. ${hint}` : ''}`}
        className={[styles.cellDisplay, numeric ? styles.numeric : '', invalid ? styles.cellInvalid : ''].filter(Boolean).join(' ')}
        disabled={disabled}
        id={id}
        title={invalid ? hint : undefined}
        type='button'
        onClick={() => setEditing(true)}
        onFocus={() => setEditing(true)}
      >
        {saved === ''
          ? <span className={styles.cellEmpty}>{placeholder ?? '—'}</span>
          : kind === 'money' ? <NumberFormat value={saved} /> : formatNumber(Number(saved))}
      </button>
    )
  }
  return (
    <>
      <input
        aria-busy={saving}
        aria-describedby={describedBy}
        aria-invalid={invalid || Boolean(error)}
        aria-label={accessibleLabel}
        autoComplete='off'
        autoFocus={kind !== 'text'}
        className={[styles.cellInput, numeric ? styles.numeric : '', className ?? ''].filter(Boolean).join(' ')}
        disabled={disabled}
        id={id}
        inputMode={field === 'quantity' ? 'numeric' : numeric ? 'decimal' : 'text'}
        maxLength={field === 'name' ? 180 : 60}
        placeholder={placeholder}
        title={invalid ? hint : undefined}
        value={value}
        onBlur={() => { void commit() }}
        onChange={event => setValue(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {error && <span className={styles.cellError} id={`${id}-error`} role='alert'>{error}</span>}
    </>
  )
}
