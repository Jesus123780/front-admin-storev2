'use client'

import {
 SUPPLIER_IMPORT_FIELDS, type SupplierImportFieldKey, type SupplierImportRow, type SupplierImportRowChange
} from 'npm-pkg-hook'
import { Button } from 'pkg-components'
import {
 type FormEvent, useEffect, useId, useRef, useState
} from 'react'

import styles from './import.module.css'

const PLACEHOLDERS: Partial<Record<SupplierImportFieldKey, string>> = {
  docType: 'NIT, CC, CE…', kind: 'Natural o Jurídica', paymentTermDays: '30', vatResponsible: 'Sí o No', incResponsible: 'Sí o No', largeTaxpayer: 'Sí o No', selfWithholder: 'Sí o No', simpleRegime: 'Sí o No', invoicingObligation: 'Sí o No'
}

/** Corrige las celdas de una fila. Solo envía lo que cambió; el foco empieza en el primer error. */
export const RowEditor = ({ row, saving, onCancel, onSave }: {
  row: SupplierImportRow, saving: boolean, onCancel: () => void, onSave: (change: SupplierImportRowChange) => void
}) => {
  const id = useId()
  const [values, setValues] = useState<Partial<Record<SupplierImportFieldKey, string>>>({})
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => { (form.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]') ?? form.current?.querySelector('input'))?.focus() }, [])

  const cells = SUPPLIER_IMPORT_FIELDS.flatMap(({ key }) => {
    const value = values[key]
    return value === undefined || value.trim() === (row.cells[key] ?? '') ? [] : [{ field: key, value: value.trim() }]
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (cells.length > 0) {onSave({ cells })} else {onCancel()}
  }
  return (
    <form aria-label={`Corregir la fila ${row.rowNumber}`} className={styles.editor} ref={form} onSubmit={submit}>
      <div className={styles.editorGrid}>
        {SUPPLIER_IMPORT_FIELDS.map(({ key, label }) => {
          const problem = row.issues.find(issue => issue.field === key && issue.level === 'ERROR')
          return (
            <label className={styles.editorField} key={key}>
              <span>{label}</span>
              <input
                aria-describedby={problem ? `${id}-${key}` : undefined}
                aria-invalid={Boolean(problem) && values[key] === undefined}
                autoComplete='off'
                disabled={saving}
                maxLength={600}
                placeholder={PLACEHOLDERS[key]}
                value={values[key] ?? row.cells[key] ?? ''}
                onChange={event => { const { value } = event.target; setValues(current => ({ ...current, [key]: value })) }}
              />
              {problem && <span className={styles.error} id={`${id}-${key}`}>{problem.message}</span>}
            </label>
          )
        })}
      </div>
      <div className={styles.actions}>
        <Button disabled={saving} primary type='submit'>{saving ? 'Guardando…' : 'Guardar cambios'}</Button>
        <Button disabled={saving} type='button' onClick={onCancel}>Cancelar</Button>
      </div>
    </form>
  )
}
