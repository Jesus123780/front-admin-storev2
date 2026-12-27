'use client'

import {
 SUPPLIER_IMPORT_FIELDS, type SupplierImportFieldKey, type SupplierImportRow, type SupplierImportRowChange, useMunicipalitySearch
} from 'npm-pkg-hook'
import {
 Button, InputHooks, NewSelect, Options, Text 
} from 'pkg-components'
import {
 type FormEvent, type RefObject, useEffect, useId, useRef, useState
} from 'react'
import { flushSync } from 'react-dom'

import { MunicipalityField } from '../components/MunicipalityField'
import styles from './import.module.css'
import {
 changedCells, type Choice, CHOICES, fieldsToFix, type RowDraft, type RowDrafts, rowErrors, valueOf
} from './rowForm'

const INPUT_MODES: Partial<Record<SupplierImportFieldKey, 'numeric' | 'tel' | 'email'>> = { dv: 'numeric', phone: 'tel', email: 'email', paymentTermDays: 'numeric' }
const REQUIRED: readonly SupplierImportFieldKey[] = ['docType', 'docNumber', 'name', 'kind']

/** Corrige las celdas de una fila. Solo envía lo que cambió; el foco empieza en el primer error. */
export const RowEditor = ({ row, saving, drafts, onCancel, onSave, onSkip }: {
  row: SupplierImportRow, saving: boolean, /** Lo escrito y sin guardar, por fila: sobrevive a cerrar o volver a montar el editor. */ drafts: RefObject<RowDrafts>
  onCancel: () => void, onSave: (change: SupplierImportRowChange) => void, /** Omite el proveedor sin corregirlo. */ onSkip?: () => void
}) => {
  const id = useId()
  const [draft, setDraft] = useState<RowDraft>(() => drafts.current.get(row.id)?.draft ?? {})
  useEffect(() => {
    if (changedCells(row, draft).length > 0) {drafts.current.set(row.id, { rowNumber: row.rowNumber, draft })} else {drafts.current.delete(row.id)}
  }, [draft, drafts, row])
  // Con errores, primero lo que hay que corregir; el resto queda a un toque.
  const [toFix] = useState(() => fieldsToFix(row))
  const [showRest, setShowRest] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const focusError = () => {
    const first = form.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')
    first?.focus()
    return Boolean(first)
  }
  useEffect(() => { if (!focusError()) {form.current?.querySelector('input')?.focus()} }, [])

  // La fila trae el nombre del municipio reconocido; el selector trabaja con su código.
  const { municipalities } = useMunicipalitySearch(row.municipalityLabel ?? '')
  const known = municipalities.find(({ name, department }) => `${name}, ${department}` === row.municipalityLabel)?.code ?? ''

  const { all: errors, local } = rowErrors(row, draft)
  const set = (key: SupplierImportFieldKey, value: string) => setDraft(current => ({ ...current, [key]: value }))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (Object.keys(local).length > 0) {
      if (Object.keys(local).some(key => !toFix.includes(key as SupplierImportFieldKey))) {flushSync(() => setShowRest(true))}
      focusError()
      return
    }
    const cells = changedCells(row, draft)
    if (cells.length > 0) {onSave({ cells })} else {onCancel()}
  }

  const field = (key: SupplierImportFieldKey, label: string) => {
    const title = REQUIRED.includes(key) ? `${label}*` : label
    const error = errors[key] ?? ''
    const choices = CHOICES[key]
    if (key === 'municipality') {
      return (
        <MunicipalityField
          density='compact'
          disabled={saving}
          error={error}
          id={`${id}-${key}`}
          placeholder={(draft.municipality === undefined && (row.municipalityLabel ?? row.cells.municipality)) || undefined}
          style={{}}
          title='Municipio y departamento'
          value={draft.municipality ?? known}
          onBlur={() => undefined}
          // El código no deja dudas: el departamento escrito en el archivo ya no hace falta.
          onChange={code => setDraft(current => ({ ...current, municipality: code, department: '' }))}
        />
      )
    }
    if (choices) {
      return (
        <NewSelect<Choice>
          ariaLabel={title}
          autoSelectDefault={false}
          clearable={!REQUIRED.includes(key)}
          density='compact'
          disabled={saving}
          error={error !== ''}
          errorMessage={error}
          getOptionLabel={option => option.label}
          getOptionValue={option => option.value}
          id={`${id}-${key}`}
          name={key}
          options={choices}
          placeholder={(draft[key] === undefined && row.cells[key]) || 'Elige una opción'}
          title={title}
          value={valueOf(row, draft, key)}
          onValueChange={value => set(key, value === null || value === undefined ? '' : String(value))}
        />
      )
    }
    return (
      <InputHooks
        autoComplete='off'
        density='compact'
        disabled={saving}
        errorMessage={error}
        id={`${id}-${key}`}
        inputMode={INPUT_MODES[key] ?? 'text'}
        name={key}
        title={title}
        value={valueOf(row, draft, key)}
        onChange={event => set(key, event.target.value)}
      />
    )
  }
  // El dígito de verificación solo existe en el NIT; el departamento va con el municipio.
  const visible = SUPPLIER_IMPORT_FIELDS.filter(({ key }) => key !== 'department' && (key !== 'dv' || valueOf(row, draft, 'docType') === 'NIT'))

  const rest = visible.filter(({ key }) => !toFix.includes(key))
  const grid = (fields: typeof visible) => <div className={styles.editorGrid}>{fields.map(({ key, label }) => <div className={styles.editorField} key={key}>{field(key, label)}</div>)}</div>

  return (
    <form noValidate aria-label={`Corregir la fila ${row.rowNumber}`} className={styles.editor} ref={form} onSubmit={submit}>
      {toFix.length > 0 && <Text color='gray-dark' size='sm'>Corrige los campos marcados. Mientras tengan errores, este proveedor no se guarda{onSkip ? '; también puedes omitirlo y seguir con los demás' : ''}.</Text>}
      {toFix.length > 0 && grid(visible.filter(({ key }) => toFix.includes(key)))}
      {toFix.length > 0
        ? <Options overflowVisible active={showRest} density='compact' handleClick={() => setShowRest(value => !value)} label='Los demás datos' variant='bordered'>{grid(rest)}</Options>
        : grid(rest)}
      <div className={styles.actions}>
        <Button disabled={saving} primary type='submit'>{saving ? 'Guardando…' : 'Guardar cambios'}</Button>
        <Button disabled={saving} neutral type='button' onClick={onCancel}>Cancelar</Button>
        {onSkip && <Button disabled={saving} neutral type='button' onClick={onSkip}>Omitir este proveedor</Button>}
      </div>
    </form>
  )
}
