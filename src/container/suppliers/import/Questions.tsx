'use client'

import {
  type SupplierImportRowChange, type SupplierImportRowFilter, type SupplierImportSummary, useSupplierImportRows
} from 'npm-pkg-hook'
import {
 AlertInfo, Button, formatNumber
} from 'pkg-components'
import type { ReactNode } from 'react'

import { MunicipalityField } from '../components/MunicipalityField'
import styles from './import.module.css'
import { suppliersText } from './reviewStatus'

/** Municipios por responder a la vez: un archivo grande no convierte la pantalla en una lista de preguntas. */
const MAX_MUNICIPALITIES = 5
const ONE_ROW = { limit: 1 }
const EXISTING: SupplierImportRowFilter = { kind: 'EXISTING' }
const EXISTING_SKIPPED: SupplierImportRowFilter = { kind: 'EXISTING', state: 'SKIPPED' }
const EXISTING_BLOCKED: SupplierImportRowFilter = { kind: 'EXISTING', state: 'BLOCKED' }
const EXISTING_PENDING: SupplierImportRowFilter = { kind: 'EXISTING', state: 'NEEDS_DECISION' }

/** `skipped`: cuántas de esas filas estaban omitidas, si se sabe con certeza. */
export type BulkAnswer = (target: SupplierImportRowFilter, change: SupplierImportRowChange, skipped?: number) => void
interface QuestionsProps { jobId: string, summary: SupplierImportSummary, disabled: boolean, /** Puede cambiar proveedores que ya existen. */ canUpdate: boolean, onAnswer: BulkAnswer }

const Question = ({ title, message, tone = 'warning', children }: { title: string, message: string, tone?: 'warning' | 'info', children?: ReactNode }) => (
  <li><AlertInfo actions={children} className={styles.question} message={message} role='group' size='sm' title={title} type={tone} /></li>
)

/** Cuántas filas cumplen el filtro. Si el resumen ya dice que no puede haber ninguna, no se consulta. */
const useCount = (jobId: string, filter: SupplierImportRowFilter, possible: boolean) => {
  const { total, loading, errorMessage } = useSupplierImportRows(possible ? jobId : null, filter, ONE_ROW)
  // Al dejar de consultar, el hook conserva el total anterior: no se usa.
  return possible ? { total, known: !errorMessage && !(loading && total === 0), settled: !errorMessage && !loading } : { total: 0, known: true, settled: true }
}

/** Los que ya existen: cuántos se omiten, cuántos se actualizan y cuántos esperan una corrección o su municipio. */
const ExistingQuestion = ({ jobId, summary: { existingRows: total, skippedRows, errorRows, decisionRows }, disabled, canUpdate, onAnswer }: QuestionsProps) => {
  const skippedCount = useCount(jobId, EXISTING_SKIPPED, skippedRows > 0)
  const blockedCount = useCount(jobId, EXISTING_BLOCKED, errorRows > 0)
  const pendingCount = useCount(jobId, EXISTING_PENDING, decisionRows > 0)
  const known = skippedCount.known && blockedCount.known && pendingCount.known
  const skipped = Math.min(total, skippedCount.total)
  const blocked = Math.min(total - skipped, blockedCount.total)
  const pending = Math.min(total - skipped - blocked, pendingCount.total)
  const updated = total - skipped - blocked - pending
  const one = total === 1
  const now = !known ? '' : [
    skipped > 0 && (one ? 'Se omite.' : `${formatNumber(skipped)} se ${skipped === 1 ? 'omite' : 'omiten'}.`),
    updated > 0 && (one ? 'Se actualizará.' : `${formatNumber(updated)} se ${updated === 1 ? 'actualizará' : 'actualizarán'}.`),
    blocked > 0 && (one ? 'Se actualizará cuando corrijas sus errores.' : `${formatNumber(blocked)} se ${blocked === 1 ? 'actualizará' : 'actualizarán'} cuando corrijas sus errores.`),
    pending > 0 && (one ? 'Se actualizará cuando elijas su municipio.' : `${formatNumber(pending)} se ${pending === 1 ? 'actualizará' : 'actualizarán'} cuando elijas su municipio.`)
  ].filter(Boolean).join(' ')
  return (
    <Question message={`${now} Al actualizar, una celda vacía no borra lo guardado.`.trim()} title={`${suppliersText(total)} ya ${one ? 'está' : 'están'} en tu directorio`} tone='info'>
      {canUpdate && (!known || skipped > 0) && <Button neutral disabled={disabled} size='small' type='button' onClick={() => onAnswer(EXISTING, { action: 'UPDATE' }, skippedCount.settled ? skipped : undefined)}>{one ? 'Actualizarlo' : 'Actualizarlos'}</Button>}
      {(!known || skipped < total) && <Button neutral disabled={disabled} size='small' type='button' onClick={() => onAnswer(EXISTING, { action: 'SKIP' })}>{one ? 'Omitirlo' : 'Omitirlos'}</Button>}
    </Question>
  )
}

/** Cuántas preguntas hay sobre el archivo. */
export const questionCount = (summary: SupplierImportSummary): number =>
  [summary.vatPendingRows, summary.existingRows, summary.archivedRows, summary.customerRows].filter(count => count > 0).length + Math.min(summary.unresolvedMunicipalities.length, MAX_MUNICIPALITIES)

/** Respuestas que se aplican a todas las filas del mismo caso. */
export const Questions = (props: QuestionsProps) => {
  const { summary, disabled, canUpdate, onAnswer } = props
  const answer = (label: string, target: SupplierImportRowFilter, change: SupplierImportRowChange) => <Button neutral disabled={disabled} size='small' type='button' onClick={() => onAnswer(target, change)}>{label}</Button>
  const vat = (value: string): SupplierImportRowChange => ({ cells: [{ field: 'vatResponsible', value }] })
  const { vatPendingRows, archivedRows, customerRows, unresolvedMunicipalities } = summary
  const moreMunicipalities = unresolvedMunicipalities.length - MAX_MUNICIPALITIES
  return (
    <ul aria-label='Preguntas sobre el archivo' className={styles.questions}>
      {unresolvedMunicipalities.slice(0, MAX_MUNICIPALITIES).map(({ name, rows }, index) => (
        <Question key={name} message={`${rows === 1 ? 'Lo tiene' : 'Lo tienen'} ${suppliersText(rows)}.${index === MAX_MUNICIPALITIES - 1 && moreMunicipalities > 0 ? ` Quedan ${formatNumber(moreMunicipalities)} municipios más: aparecen a medida que respondes.` : ''}`} title={`No supimos qué municipio es «${name}»`}>
          <div className={styles.municipality}>
            <MunicipalityField density='compact' id={`import-municipality-${index}`} style={{}} title='Elige el municipio' value='' onBlur={() => undefined} onChange={code => { if (code && !disabled) {onAnswer({ municipality: name }, { municipalityCode: code })} }} />
          </div>
          {answer('Dejarlo vacío', { municipality: name }, { cells: [{ field: 'municipality', value: '' }] })}
        </Question>
      ))}
      {archivedRows > 0 && (
        <Question message={!canUpdate ? 'No tienes permiso para restaurar.' : archivedRows === 1 ? 'Al restaurarlo vuelve a estar disponible para comprar.' : 'Al restaurarlos vuelven a estar disponibles para comprar.'} title={`${suppliersText(archivedRows)} ${archivedRows === 1 ? 'está archivado' : 'están archivados'}`}>
          {canUpdate && answer(archivedRows === 1 ? 'Restaurarlo' : 'Restaurarlos', { kind: 'ARCHIVED' }, { action: 'UPDATE' })}{answer(archivedRows === 1 ? 'Omitirlo' : 'Omitirlos', { kind: 'ARCHIVED' }, { action: 'SKIP' })}
        </Question>
      )}
      {customerRows > 0 && (
        <Question message={customerRows === 1 ? 'Seguirá siendo tu cliente.' : 'Seguirán siendo tus clientes.'} title={`${formatNumber(customerRows)} ${customerRows === 1 ? 'ya es tu cliente' : 'ya son tus clientes'}`}>
          {canUpdate && answer(customerRows === 1 ? 'También es proveedor' : 'También son proveedores', { kind: 'CUSTOMER_ONLY' }, { action: 'UPDATE' })}{answer(customerRows === 1 ? 'Omitirlo' : 'Omitirlos', { kind: 'CUSTOMER_ONLY' }, { action: 'SKIP' })}
        </Question>
      )}
      {vatPendingRows > 0 && (
        <Question message='Si lo dejas así, no podrás registrar IVA en sus facturas de compra.' title={`${suppliersText(vatPendingRows)} con NIT no ${vatPendingRows === 1 ? 'dice si responde' : 'dicen si responden'} por IVA`}>
          {answer(vatPendingRows === 1 ? 'Sí, es responsable' : 'Sí, son responsables', { vatPending: true }, vat('Sí'))}{answer(vatPendingRows === 1 ? 'No es responsable' : 'No son responsables', { vatPending: true }, vat('No'))}
        </Question>
      )}
      {summary.existingRows > 0 && <ExistingQuestion {...props} />}
    </ul>
  )
}
