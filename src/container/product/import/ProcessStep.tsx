'use client'

import {
  getDateFormatter,
  PRODUCT_IMPORT_DRAFT_STATUSES,
  PRODUCT_IMPORT_FINAL_STATUSES,
  type ProductImportJob,
  type ProductImportRowFilter,
  type ProductImportStatus,
  useProductImportFiles,
  useProductImportMutations,
  useProductImportProgress,
  useProductImportRows,
  useProductImports
} from 'npm-pkg-hook'
import {
  AlertInfo, Button, CheckboxCube, formatNumber, StatusTag, Text
} from 'pkg-components'
import Link from 'next/link'
import {
  type ReactNode, useContext, useEffect, useId, useRef, useState
} from 'react'

import { Context } from '../../../context/Context'
import { productPagesFreshness } from '../list/pageCache'
import {
  EmptyState, JOB_STATUS, Money, NOT_COMPUTABLE, PAGE_SIZE, Pager, percentText, productsText, rowsText, StepFooter
} from './shared'
import type { WizardStepProps } from './steps'
import styles from './styles.module.css'

/** Catálogo completo de productos. */
const PRODUCTS_HREF = '/products/view?all=true'
const FAILED_FILTER: ProductImportRowFilter = { state: 'FAILED' }
const STATUS_TEXT: Readonly<Record<ProductImportStatus, string>> = {
  PENDING: 'Sin confirmar',
  VALIDATING: 'Revisando los productos…',
  QUEUED: 'En cola: empezará en un momento.',
  PROCESSING: 'Procesando…',
  COMPLETED: 'Importación terminada.',
  COMPLETED_WITH_ERRORS: 'Importación terminada con productos que no se pudieron importar.',
  CANCELLED: 'Importación cancelada. Lo que ya se importó se conserva.',
  FAILED: 'La importación no se pudo completar.'
}
const durationText = (ms: number | null): string => {
  if (ms === null) {return '—'}
  const seconds = Math.round(ms / 1000)
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}
const dateText = (value: string | null): string => {
  if (!value) {return '—'}
  return getDateFormatter().formatDateTime(value, { fallback: value })
}

const Metric = ({ label, children }: { label: string, children: ReactNode }) => <div className={styles.metric}><dt>{label}</dt><dd>{children}</dd></div>

/** Importaciones anteriores del comercio, con acceso a su reporte. */
export const ImportHistory = ({ onOpen }: { onOpen: (job: ProductImportJob) => void }) => {
  const [page, setPage] = useState(0)
  const history = useProductImports({ limit: PAGE_SIZE, offset: page * PAGE_SIZE })
  const files = useProductImportFiles()
  return (
    <section aria-label='Importaciones anteriores' className={styles.panel}>
      <Text as='h3' weight='bold'>Importaciones anteriores</Text>
      {(history.errorMessage || files.error) && <div className={styles.alert} role='alert'><Text>{history.errorMessage || files.error}</Text></div>}
      {!history.loading && history.items.length === 0
        ? <EmptyState title='Aún no has importado productos'>Cuando termines una importación aparecerá aquí con su reporte.</EmptyState>
        : (
          <div aria-busy={history.loading} className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope='col'>Fecha</th>
                  <th scope='col'>Usuario</th>
                  <th scope='col'>Archivo</th>
                  <th scope='col'>Estado</th>
                  <th className={styles.numeric} scope='col'>Productos</th>
                  <th scope='col'>Reporte</th>
                </tr>
              </thead>
              <tbody>
                {history.items.map(job => {
                  const finished = PRODUCT_IMPORT_FINAL_STATUSES.includes(job.status)
                  return (
                    <tr key={job.id}>
                      <td className={styles.nowrap}>{dateText(job.createdAt)}</td>
                      <td>{job.createdByName ?? '—'}</td>
                      <td>{job.fileName}</td>
                      <td><StatusTag label={JOB_STATUS[job.status].label} size='sm' tone={JOB_STATUS[job.status].tone} /></td>
                      <td className={`${styles.numeric} ${styles.nowrap}`}>
                        {formatNumber(job.processedRows)} de {formatNumber(job.totalRows)}{job.failedRows > 0 ? ` · ${formatNumber(job.failedRows)} con error` : ''}
                      </td>
                      <td>
                        <div className={styles.inline}>
                          <Button title={`${finished ? 'Ver reporte' : 'Abrir'}: ${job.fileName}`} type='button' onClick={() => onOpen(job)}>{finished ? 'Ver reporte' : 'Abrir'}</Button>
                          {finished && job.status !== 'CANCELLED' && (
                            <Button disabled={files.downloading !== null} title={`Descargar el reporte de ${job.fileName}`} type='button' onClick={() => { void files.downloadReport(job.id) }}>Descargar</Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      <Pager loading={history.loading} page={page} total={history.total} onPage={setPage} />
    </section>
  )
}

/** Paso 6: confirmar, seguir el avance y consultar el reporte final. */
export const ProcessStep = ({ jobId, job, summary, canEdit, blockedRows, onBack, onRestart }: WizardStepProps) => {
  const { sendNotification, isElectron } = useContext(Context)
  const mutations = useProductImportMutations()
  const files = useProductImportFiles()
  const checkId = useId()
  const [reviewed, setReviewed] = useState(false)
  const [onlyValid, setOnlyValid] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [failure, setFailure] = useState('')
  const [failedPage, setFailedPage] = useState(0)

  const draft = !job || PRODUCT_IMPORT_DRAFT_STATUSES.includes(job.status)
  const tracking = useProductImportProgress(jobId, { enabled: !draft })
  const status: ProductImportStatus = tracking.progress?.status ?? job?.status ?? 'PENDING'
  const finished = PRODUCT_IMPORT_FINAL_STATUSES.includes(status)
  const running = !draft && !finished
  const current = tracking.job ?? job
  const processed = tracking.progress?.processedRows ?? job?.processedRows ?? 0
  const total = tracking.progress?.totalRows ?? job?.totalRows ?? 0
  const failedCount = tracking.progress?.failedRows ?? job?.failedRows ?? 0
  const report = current?.report ?? null
  const failed = useProductImportRows(finished && failedCount > 0 ? jobId : null, FAILED_FILTER, { limit: PAGE_SIZE, offset: failedPage * PAGE_SIZE })

  // Solo avisa si el final ocurre con el paso abierto: reabrir un reporte antiguo no notifica.
  const wasRunning = useRef(false)
  useEffect(() => {
    if (running) { wasRunning.current = true; return }
    if (!finished || !wasRunning.current) {return}
    wasRunning.current = false
    // Las páginas del catálogo en caché son anteriores a la importación.
    productPagesFreshness.invalidateAll()
    sendNotification({
      title: 'Importar productos',
      description: `${STATUS_TEXT[status]} ${formatNumber(processed)} de ${formatNumber(total)} registros procesados${failedCount > 0 ? `, ${formatNumber(failedCount)} con error` : ''}.`,
      backgroundColor: status === 'COMPLETED' ? 'success' : status === 'FAILED' ? 'error' : 'warning'
    })
  }, [failedCount, finished, processed, running, sendNotification, status, total])

  const blocked = blockedRows ?? 0
  const importable = summary ? summary.toCreate + summary.toUpdate : 0
  const canConfirm = canEdit && Boolean(jobId) && reviewed && importable > 0 && blockedRows !== null && (blocked === 0 || onlyValid) && !mutations.saving
  const run = async (action: 'confirm' | 'cancel' | 'retry') => {
    if (!jobId) {return}
    setFailure('')
    const result = action === 'confirm'
      ? await mutations.confirmProductImport(jobId, blocked > 0)
      : action === 'cancel' ? await mutations.cancelProductImport(jobId) : await mutations.retryProductImport(jobId)
    setConfirmCancel(false)
    if (!result.success) {setFailure(result.message || 'No se pudo completar la acción. Inténtalo de nuevo.')}
  }
  const alert = (failure || files.error) && <div className={styles.alert} role='alert'><Text>{failure || files.error}</Text></div>

  if (!jobId) {
    return (
      <div className={styles.panel}>
        <EmptyState title='Aún no hay nada para importar'>Carga un archivo en el paso 1 para empezar.</EmptyState>
        <StepFooter onBack={onBack} />
      </div>
    )
  }

  if (draft) {
    return (
      <div className={styles.panel}>
        <Text as='h4' weight='bold'>Esto es lo que va a pasar</Text>
        {summary
          ? (
            <dl className={styles.metrics}>
              <Metric label='Productos a crear'>{formatNumber(summary.toCreate)}</Metric>
              <Metric label='Productos a actualizar'>{formatNumber(summary.toUpdate)}</Metric>
              <Metric label='Omitidos'>{formatNumber(summary.skippedRows)}</Metric>
              <Metric label='Unidades que entran'>{formatNumber(summary.unitsIn)}</Metric>
              <Metric label='Compras a registrar'>{formatNumber(summary.purchases)}</Metric>
              <Metric label='Inversión total'><Money value={summary.investment} /></Metric>
              <Metric label='Con avisos'>{formatNumber(summary.warningRows)}</Metric>
              <Metric label='Con errores pendientes'>{blockedRows === null ? '…' : formatNumber(blocked)}</Metric>
            </dl>
          )
          : <Text color='gray-dark' role='status'>Cargando el resumen…</Text>}
        {blocked > 0 && (
          <div className={styles.blocker}>
            <Text>Quedan {rowsText(blocked)} con errores. Puedes volver a corregirlas o importar solo lo que está completo.</Text>
            <CheckboxCube checked={onlyValid} disabled={!canEdit} size='sm' id={`${checkId}-valid`} label='Importar solo los productos válidos' onChange={() => setOnlyValid(value => !value)} />
          </div>
        )}
        <CheckboxCube checked={reviewed} disabled={!canEdit} size='sm' id={`${checkId}-reviewed`} label='Confirmo que revisé la información' onChange={() => setReviewed(value => !value)} />
        <Text color='gray-dark' size='sm'>Al importar, los productos se guardan en tu catálogo y se registran las existencias y compras indicadas. Hasta ese momento puedes volver a cualquier paso.</Text>
        {alert}
        <StepFooter
          hint={!canEdit ? 'No tienes permiso para confirmar la importación.' : importable === 0 ? 'No hay productos listos para importar.' : !reviewed ? 'Marca la casilla para poder importar.' : ''}
          nextDisabled={!canConfirm}
          nextLabel={`Importar ${productsText(importable)}`}
          onBack={onBack}
          onNext={() => { void run('confirm') }}
        />
      </div>
    )
  }

  return (
    <div className={styles.panel}>
      <div className={styles.progress}>
        <div aria-label='Avance de la importación' aria-valuemax={100} aria-valuemin={0} aria-valuenow={tracking.percent} className={styles.progressTrack} role='progressbar'>
          <div className={styles.progressBar} style={{ width: `${tracking.percent}%` }} />
        </div>
        <div className={styles.inline}>
          <StatusTag label={JOB_STATUS[status].label} size='sm' tone={JOB_STATUS[status].tone} />
          <Text aria-live='polite' role='status'>{formatNumber(processed)} de {formatNumber(total)} registros procesados</Text>
        </div>
        <Text aria-live='polite' color='gray-dark' role='status' size='sm'>{running && tracking.disconnected ? 'En pausa: sin conexión.' : STATUS_TEXT[status]}{current?.error ? ` ${current.error}` : ''}</Text>
      </div>

      {running && tracking.disconnected && (
        <AlertInfo message='La importación continuará al volver la conexión. Lo que ya se guardó no se pierde ni se repite.' role='alert' size='sm' title='Sin conexión con el servidor' type='warning' />
      )}
      {running && (
        <>
          {!tracking.disconnected && (
            <div className={styles.notice}>
              <Text size='sm'>
                Puedes seguir usando el sistema mientras termina; te avisaremos al finalizar.
                {isElectron ? ' Si cierras la aplicación, la importación se pausa y continúa cuando la abras de nuevo.' : ''}
              </Text>
            </div>
          )}
          {canEdit && (
            <div className={styles.inline}>
              {confirmCancel
                ? <>
                  <Text size='sm'>Lo que ya se importó no se revierte. ¿Cancelar lo que falta?</Text>
                  <Button disabled={mutations.saving} primary type='button' onClick={() => { void run('cancel') }}>Sí, cancelar</Button>
                  <Button type='button' onClick={() => setConfirmCancel(false)}>Seguir importando</Button>
                </>
                : <Button type='button' onClick={() => setConfirmCancel(true)}>Cancelar lo que falta</Button>}
            </div>
          )}
        </>
      )}
      {alert}

      {finished && (
        <>
          <section aria-label='Reporte de la importación' className={styles.panel}>
            <Text as='h4' weight='bold'>Reporte de la importación</Text>
            {report
              ? (
                <dl className={styles.metrics}>
                  <Metric label='Creados'>{formatNumber(report.created)}</Metric>
                  <Metric label='Actualizados'>{formatNumber(report.updated)}</Metric>
                  <Metric label='Omitidos'>{formatNumber(report.skipped)}</Metric>
                  <Metric label='Fallidos'>{formatNumber(report.failed)}</Metric>
                  <Metric label='Categorías creadas'>{formatNumber(report.categoriesCreated)}</Metric>
                  <Metric label='Productos vinculados a proveedores'>{formatNumber(report.supplierLinks)}</Metric>
                  <Metric label='Unidades ingresadas'>{formatNumber(report.unitsIn)}</Metric>
                  <Metric label='Valor del inventario'><Money value={report.inventoryValue} /></Metric>
                  <Metric label='Valor potencial de venta'><Money value={report.potentialSale} /></Metric>
                  <Metric label='Utilidad bruta potencial'>{report.potentialProfit === null ? NOT_COMPUTABLE : <Money value={report.potentialProfit} />}</Metric>
                  <Metric label='Ganancia promedio'>{report.weightedMarginPercent === null ? NOT_COMPUTABLE : percentText(report.weightedMarginPercent)}</Metric>
                  <Metric label='Productos con pérdida'>{formatNumber(report.lossRows)}</Metric>
                  <Metric label='Movimientos de inventario'>{formatNumber(report.stockMovements)}</Metric>
                  <Metric label='Compras registradas'>{formatNumber(report.purchasesRegistered)}</Metric>
                  <Metric label='Asientos contables'>{formatNumber(report.journalEntries)}</Metric>
                  <Metric label='Duración'>{durationText(report.durationMs)}</Metric>
                </dl>
              )
              : <Text color='gray-dark' role='status'>El reporte todavía no está disponible.</Text>}
            {report && report.taxDistribution.length > 0 && (
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <caption className={styles.visuallyHidden}>Distribución de impuestos de lo importado</caption>
                  <thead>
                    <tr><th scope='col'>Impuesto</th><th className={styles.numeric} scope='col'>Productos</th><th className={styles.numeric} scope='col'>Base de venta</th><th className={styles.numeric} scope='col'>Impuesto</th></tr>
                  </thead>
                  <tbody>
                    {report.taxDistribution.map(bucket => (
                      <tr key={bucket.taxCode ?? bucket.label}>
                        <td>{bucket.label}</td>
                        <td className={styles.numeric}>{formatNumber(bucket.rows)}</td>
                        <td className={styles.numeric}><Money value={bucket.saleBase} /></td>
                        <td className={styles.numeric}><Money value={bucket.taxAmount} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {failedCount > 0 && (
            <section aria-label='Productos que no se importaron' className={styles.panel}>
              <Text as='h4' weight='bold'>{productsText(failedCount)} no se {failedCount === 1 ? 'importó' : 'importaron'}</Text>
              <div aria-busy={failed.loading} className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead><tr><th scope='col'>Fila</th><th scope='col'>Producto</th><th scope='col'>Motivo</th></tr></thead>
                  <tbody>
                    {failed.items.map(row => (
                      <tr key={row.id}>
                        <td className={styles.numeric}>{row.rowNumber}</td>
                        <td>{row.name ?? 'Sin nombre'}</td>
                        <td className={styles.issueError}>{row.error ?? 'Sin detalle del error.'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager loading={failed.loading} page={failedPage} total={failed.total} onPage={setFailedPage} />
            </section>
          )}

          <div className={styles.footer}>
            <div className={styles.inline}>
              <Button disabled={files.downloading !== null} type='button' onClick={() => { void files.downloadReport(jobId) }}>Descargar reporte</Button>
              {failedCount > 0 && <Button disabled={files.downloading !== null} type='button' onClick={() => { void files.downloadFailedRows(jobId) }}>Descargar productos fallidos</Button>}
              {failedCount > 0 && canEdit && status !== 'CANCELLED' && <Button disabled={mutations.saving} type='button' onClick={() => { void run('retry') }}>Reintentar fallidos</Button>}
            </div>
            <div className={styles.inline}>
              <Button type='button' onClick={onRestart}>Nueva importación</Button>
              <Link className={styles.primaryLink} href={PRODUCTS_HREF}>Ver mis productos</Link>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
