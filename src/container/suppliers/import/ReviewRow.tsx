'use client'

import type { SupplierImportRow, SupplierImportRowChange } from 'npm-pkg-hook'
import {
 Button, Section, StatusTag, TableCell, type TableTitleColumn
} from 'pkg-components'
import {
 memo, type ReactNode, useState
} from 'react'

import styles from './import.module.css'
import {
 fieldLabel, howToFix, ORIGIN, outcomeOf, validationOf
} from './reviewStatus'

/** Texto del botón que incluye la fila, según lo que ya existe. */
const INCLUDE_LABEL: Readonly<Record<SupplierImportRow['kind'], string>> = { NEW: 'Incluir', EXISTING: 'Actualizar', ARCHIVED: 'Restaurar', CUSTOMER_ONLY: 'Es mi proveedor', DUPLICATE_IN_FILE: 'Usar esta fila' }
/** Cambios a la vista; el resto se despliega. */
const MAX_CHANGES = 2

export interface ReviewRowProps {
  row: SupplierImportRow
  disabled: boolean
  /** Puede cambiar proveedores que ya existen. */
  canUpdate: boolean
  editing: boolean
  /** Con columnas es una fila de la tabla; sin ellas, una tarjeta para pantallas estrechas. */
  columns?: TableTitleColumn[]
  /** Formulario de corrección, abierto bajo la fila. */
  editor?: ReactNode
  onChange: (row: SupplierImportRow, change: SupplierImportRowChange) => void
  onEdit: (id: string) => void
}

const nameOf = (row: SupplierImportRow) => row.cells.tradeName ?? row.cells.name ?? row.match?.name ?? 'Sin nombre'

const Identity = ({ row }: { row: SupplierImportRow }) => {
  const origin = ORIGIN[row.kind]
  const legal = row.cells.tradeName && row.cells.name && row.cells.name !== row.cells.tradeName ? row.cells.name : null
  return (
    <div className={styles.identity}>
      <strong title={nameOf(row)}>{nameOf(row)}</strong>
      {legal && <span title={legal}>{legal}</span>}
      <span>{row.document ?? row.cells.docNumber ?? 'Sin documento'}{row.personKind ? ` · ${row.personKind === 'JURIDICA' ? 'Persona jurídica' : 'Persona natural'}` : ''}</span>
      {origin && <StatusTag hideIcon className={styles.origin} label={origin.label} size='sm' tone={origin.tone} />}
    </div>
  )
}

const Contact = ({ row }: { row: SupplierImportRow }) => {
  const { contactName, phone, email, municipality } = row.cells
  const values = [...new Set([contactName, phone, email, row.municipalityLabel ?? municipality])].filter((value): value is string => Boolean(value))
  return <div className={styles.contact}>{values.length > 0 ? values.map(value => <span key={value} title={value}>{value}</span>) : <span>Sin datos de contacto</span>}</div>
}

const ValidationState = ({ row }: { row: SupplierImportRow }) => {
  const { label, tone, errors, warnings, note } = validationOf(row)
  return (
    <div className={styles.block}>
      <StatusTag label={label} size='sm' tone={tone} />
      {errors.length + warnings.length > 0 && (
        <ul className={styles.issues}>
          {[...errors, ...warnings].map(issue => (
            <li data-level={issue.level} key={issue.code + String(issue.field)}>
              {issue.field && <strong>{fieldLabel(issue.field)}: </strong>}{issue.message}
              {howToFix(issue) && row.state !== 'SKIPPED' && <span className={styles.fix}>{howToFix(issue)}</span>}
            </li>
          ))}
        </ul>
      )}
      {note && <span>{note}</span>}
    </div>
  )
}

const Outcome = ({ row }: { row: SupplierImportRow }) => {
  const [all, setAll] = useState(false)
  const { label, details } = outcomeOf(row)
  const changes = row.state === 'READY' ? row.changes : []
  const hidden = changes.length - MAX_CHANGES
  return (
    <div className={styles.block}>
      <strong>{label}</strong>
      {details.map(detail => <span key={detail}>{detail}</span>)}
      {changes.length > 0 && (
        <ul className={styles.issues}>
          {(all ? changes : changes.slice(0, MAX_CHANGES)).map(({ field, from, to }) => (
            <li key={field}>{fieldLabel(field)}: {from ? <><s>{from}</s> → </> : ''}{field === 'municipalityCode' ? row.municipalityLabel ?? to : to}</li>
          ))}
        </ul>
      )}
      {hidden > 0 && <button aria-expanded={all} className={styles.more} type='button' onClick={() => setAll(value => !value)}>{all ? 'Ver menos' : `Ver ${hidden} ${hidden === 1 ? 'cambio' : 'cambios'} más`}</button>}
    </div>
  )
}

const RowActions = ({ row, disabled, canUpdate, editing, onChange, onEdit }: ReviewRowProps) => {
  const creates = row.kind === 'NEW' || row.kind === 'DUPLICATE_IN_FILE'
  const skipped = row.state === 'SKIPPED'
  // Sin nada distinto que guardar, «Actualizar» la dejaría igual.
  const unchanged = row.issues.some(({ code }) => code === 'NO_CHANGES')
  const named = (action: string) => `${action} la fila ${row.rowNumber}, ${nameOf(row)}`
  return (
    <div className={styles.rowActions} data-actions={row.id}>
      {row.action === 'SKIP' && !unchanged && (creates || canUpdate) && <Button neutral aria-label={named(INCLUDE_LABEL[row.kind])} disabled={disabled} size='small' type='button' onClick={() => onChange(row, { action: creates ? 'CREATE' : 'UPDATE' })}>{INCLUDE_LABEL[row.kind]}</Button>}
      {!skipped && <Button neutral aria-expanded={editing} aria-label={named(row.state === 'BLOCKED' ? 'Corregir' : 'Editar')} data-edit={row.id} disabled={disabled} size='small' type='button' onClick={() => onEdit(row.id)}>{row.state === 'BLOCKED' ? 'Corregir' : 'Editar'}</Button>}
      {!skipped && <Button neutral aria-label={named('Omitir')} disabled={disabled} size='small' type='button' onClick={() => onChange(row, { action: 'SKIP' })}>Omitir</Button>}
    </div>
  )
}

/** Una fila del archivo: quién es, si sus datos son válidos y qué pasará al guardar, cada cosa por separado. */
export const ReviewRow = memo(function ReviewRow (props: ReviewRowProps) {
  const { row, columns, editor } = props
  if (!columns) {
    return (
      <li className={styles.card} data-state={row.state}>
        <div className={styles.cardHead}><Identity row={row} /><span className={styles.rowNumber}>Fila {row.rowNumber}</span></div>
        <ValidationState row={row} />
        <Outcome row={row} />
        <Contact row={row} />
        <RowActions {...props} />
        {editor}
      </li>
    )
  }
  const cells = [<span className={styles.rowNumber} key='row'>{row.rowNumber}</span>, <Identity key='supplier' row={row} />, <Contact key='contact' row={row} />, <ValidationState key='validation' row={row} />, <Outcome key='outcome' row={row} />, <RowActions key='actions' {...props} />]
  return (
    <>
      <Section className={styles.row} columnWidth={columns} data-state={row.state}>
        {cells.map((cell, col) => <TableCell className={styles.cell} col={col} focusable={false} key={cell.key} row={row.rowNumber}>{cell}</TableCell>)}
      </Section>
      {editor && <div className={styles.editorRow} role='row'><div aria-colspan={cells.length} role='gridcell'>{editor}</div></div>}
    </>
  )
})
