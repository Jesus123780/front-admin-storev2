'use client'

import {
  getDateFormatter, SUPPLIER_IMPORT_DRAFT_STATUSES, SUPPLIER_IMPORT_FINAL_STATUSES, type SupplierImportJob, type SupplierImportStatus, useSupplierImportFiles, useSupplierImportMutations, useSupplierImportProgress, useSupplierImportRows, useSupplierImports
} from 'npm-pkg-hook'
import {
  AlertInfo, Button, CheckboxCube, formatNumber, StatusTag, Text
} from 'pkg-components'
import {
 useContext, useEffect, useId, useRef, useState
} from 'react'

import { Context } from '../../../context/Context'
import {
 EmptyState, JOB_STATUS, PAGE_SIZE, Pager, StepFooter
} from '../../product/import/shared'
import styles from '../../product/import/styles.module.css'
import importStyles from './import.module.css'
import { suppliersText } from './reviewStatus'

const FAILED_FILTER = { state: 'FAILED' } as const
const STATUS_TEXT: Readonly<Record<SupplierImportStatus, string>> = {
  PENDING: 'Sin confirmar',
  VALIDATING: 'Revisando los proveedores…',
  QUEUED: 'En cola: empezará en un momento.',
  PROCESSING: 'Guardando…',
  COMPLETED: 'Importación terminada.',
  COMPLETED_WITH_ERRORS: 'Importación terminada con proveedores que no se pudieron guardar.',
  CANCELLED: 'Importación cancelada. Lo que ya se guardó se conserva.',
  FAILED: 'La importación no se pudo completar.'
}
const Metrics = ({ values }: { values: ReadonlyArray<readonly [string, number]> }) => (
  <dl className={`${styles.metrics} ${importStyles.metrics}`}>{values.map(([label, value]) => <div className={styles.metric} key={label}><dt>{label}</dt><dd>{formatNumber(value)}</dd></div>)}</dl>
)

/** Importaciones anteriores del comercio, con acceso a su avance o su reporte. */
export const ImportHistory = ({ onOpen }: { onOpen: (job: SupplierImportJob) => void }) => {
  const [page, setPage] = useState(0)
  const history = useSupplierImports({ limit: PAGE_SIZE, offset: page * PAGE_SIZE })
  return (
    <section aria-label='Importaciones anteriores' className={styles.panel}>
      <Text as='h3' weight='bold'>Importaciones anteriores</Text>
      {history.errorMessage && <div className={styles.alert} role='alert'><Text>{history.errorMessage}</Text></div>}
      {!history.loading && history.items.length === 0
        ? <EmptyState title='Aún no has importado proveedores'>Cuando importes un archivo aparecerá aquí con su reporte.</EmptyState>
        : (
          <div aria-busy={history.loading} className={styles.tableWrap}>
            <table className={`${styles.table} ${importStyles.stackable}`}>
              <thead><tr><th scope='col'>Fecha</th><th scope='col'>Usuario</th><th scope='col'>Archivo</th><th scope='col'>Estado</th><th className={styles.numeric} scope='col'>Guardados</th></tr></thead>
              <tbody>
                {history.items.map(job => (
                  <tr key={job.id}>
                    <td className={styles.nowrap} data-label='Fecha'>{getDateFormatter().formatDateTime(job.createdAt, { fallback: job.createdAt })}</td>
                    <td data-label='Usuario'>{job.createdByName ?? '—'}</td>
                    <td data-label='Archivo'>{job.status === 'CANCELLED' && !job.confirmedAt ? job.fileName : <button className={styles.rowButton} type='button' onClick={() => onOpen(job)}>{job.fileName}</button>}</td>
                    <td data-label='Estado'><StatusTag label={JOB_STATUS[job.status].label} size='sm' tone={JOB_STATUS[job.status].tone} /></td>
                    <td className={`${styles.numeric} ${styles.nowrap}`} data-label='Guardados'>{formatNumber(job.processedRows - job.failedRows)} de {formatNumber(job.totalRows)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      <Pager neutral loading={history.loading} page={page} total={history.total} onPage={setPage} />
    </section>
  )
}

/** Paso 3: confirmar, seguir el avance en vivo y ver el resultado. */
export const ProcessStep = ({ job, canEdit, onBack, onRestart, onClose }: { job: SupplierImportJob, canEdit: boolean, onBack: () => void, onRestart: () => void, onClose: () => void }) => {
  const { sendNotification, isElectron } = useContext(Context)
  const mutations = useSupplierImportMutations()
  const files = useSupplierImportFiles()
  const checkId = useId()
  const [onlyValid, setOnlyValid] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [failure, setFailure] = useState('')
  const [failedPage, setFailedPage] = useState(0)

  const draft = !job.confirmedAt && SUPPLIER_IMPORT_DRAFT_STATUSES.includes(job.status)
  const tracking = useSupplierImportProgress(draft ? null : job.id)
  const { status, processedRows: processed, failedRows } = tracking.progress ?? job
  const finished = SUPPLIER_IMPORT_FINAL_STATUSES.includes(status)
  const running = !draft && !finished
  const report = (tracking.job ?? job).report
  // Lo que de verdad se va a guardar: las filas omitidas no cuentan en el avance.
  const planned = job.summary ? job.summary.toCreate + job.summary.toUpdate : job.totalRows
  const percent = planned > 0 ? Math.min(100, Math.round((processed / planned) * 100)) : 0
  const failed = useSupplierImportRows(finished && failedRows > 0 ? job.id : null, FAILED_FILTER, { limit: PAGE_SIZE, offset: failedPage * PAGE_SIZE })

  // Un fallo anterior no describe el estado nuevo.
  useEffect(() => { setFailure('') }, [status])

  // Solo avisa si el final ocurre con el paso abierto: reabrir un reporte antiguo no notifica.
  const wasRunning = useRef(false)
  useEffect(() => {
    if (running) { wasRunning.current = true; return }
    if (!finished || !wasRunning.current) {return}
    wasRunning.current = false
    sendNotification({
      title: 'Importar proveedores',
      description: `${STATUS_TEXT[status]} ${suppliersText(processed - failedRows)} en tu directorio${failedRows > 0 ? `, ${formatNumber(failedRows)} con error` : ''}.`,
      backgroundColor: status === 'COMPLETED' ? 'success' : status === 'FAILED' ? 'error' : 'warning'
    })
  }, [failedRows, finished, processed, running, sendNotification, status])

  // `saving` llega con el siguiente render: el ref cierra el paso a una segunda pulsación en el mismo instante.
  const inFlight = useRef(false)
  const run = async (action: 'confirm' | 'cancel' | 'retry') => {
    if (inFlight.current) {return}
    inFlight.current = true
    setFailure('')
    try {
      const result = action === 'confirm' ? await mutations.confirm(job.id, onlyValid) : action === 'cancel' ? await mutations.cancel(job.id) : await mutations.retry(job.id)
      setConfirmCancel(false)
      if (!result.success) {setFailure(result.message || 'No se pudo completar la acción. Inténtalo de nuevo.')}
    } finally { inFlight.current = false }
  }
  const alert = (failure || files.error) && <div className={styles.alert} role='alert'><Text>{failure || files.error}</Text></div>

  if (draft) {
    const { summary } = job
    const left = summary ? summary.errorRows + summary.decisionRows : 0
    return (
      <div className={styles.panel}>
        <Text as='h4' weight='bold'>Esto es lo que va a pasar</Text>
        {summary && <Metrics values={[['Se crean', summary.toCreate], ['Se actualizan', summary.toUpdate], ['Se omiten', summary.skippedRows], ['Sin resolver', left]]} />}
        {left > 0 && (
          <div className={styles.blocker}>
            <Text>{suppliersText(left)} {left === 1 ? 'tiene' : 'tienen'} errores o falta decidir algo. Vuelve al paso 2 o guarda solo los que están listos.</Text>
            <CheckboxCube checked={onlyValid} disabled={!canEdit} id={`${checkId}-valid`} label='Guardar solo los que están listos' size='sm' onChange={() => setOnlyValid(value => !value)} />
          </div>
        )}
        {alert}
        <StepFooter
          neutralBack
          className={importStyles.stepFooter}
          hint={!canEdit ? 'No tienes permiso para importar proveedores.' : planned === 0 ? 'No hay proveedores listos para guardar.' : left > 0 && !onlyValid ? 'Marca la casilla o resuelve lo que falta.' : ''}
          nextDisabled={!canEdit || planned === 0 || (left > 0 && !onlyValid) || mutations.saving}
          nextLabel={mutations.saving ? 'Un momento…' : `Guardar ${suppliersText(planned)}`}
          onBack={onBack}
          onNext={() => { void run('confirm') }}
        />
      </div>
    )
  }

  return (
    <div className={styles.panel}>
      <div className={styles.progress}>
        <div aria-label='Avance de la importación' aria-valuemax={100} aria-valuemin={0} aria-valuenow={percent} className={styles.progressTrack} role='progressbar'>
          <div className={styles.progressBar} style={{ width: `${percent}%` }} />
        </div>
        <div className={styles.inline}>
          <StatusTag label={JOB_STATUS[status].label} size='sm' tone={JOB_STATUS[status].tone} />
          <Text aria-live='polite' role='status'>{formatNumber(processed)} de {suppliersText(planned)}</Text>
        </div>
        <Text aria-live='polite' color='gray-dark' role='status' size='sm'>{running && tracking.disconnected ? 'En pausa: sin conexión.' : STATUS_TEXT[status]}{tracking.job?.error ? ` ${tracking.job.error}` : ''}</Text>
      </div>

      {running && tracking.disconnected && <AlertInfo message='La importación continuará al volver la conexión. Lo que ya se guardó no se pierde ni se repite.' role='alert' size='sm' title='Sin conexión con el servidor' type='warning' />}
      {running && !tracking.disconnected && (
        <div className={styles.notice}>
          <Text size='sm'>Puedes cerrar esta ventana y seguir trabajando.{isElectron ? ' Si cierras la aplicación, la importación se pausa y continúa cuando la abras de nuevo.' : ''}</Text>
        </div>
      )}
      {status === 'VALIDATING' && (
        <div className={styles.inline}>
          <Text size='sm'>Si se queda aquí más de dos minutos, el reintento se interrumpió: vuelve a intentarlo.</Text>
          {canEdit && <Button neutral disabled={mutations.saving} type='button' onClick={() => { void run('retry') }}>Reintentar</Button>}
          <Button neutral type='button' onClick={onRestart}>Nueva importación</Button>
        </div>
      )}
      {running && canEdit && status !== 'VALIDATING' && (
        <div className={styles.inline}>
          {confirmCancel
            ? <>
              <Text size='sm'>Lo que ya se guardó no se revierte. ¿Cancelar lo que falta?</Text>
              <Button disabled={mutations.saving} primary type='button' onClick={() => { void run('cancel') }}>Sí, cancelar</Button>
              <Button neutral type='button' onClick={() => setConfirmCancel(false)}>Seguir importando</Button>
            </>
            : <Button neutral type='button' onClick={() => setConfirmCancel(true)}>Cancelar lo que falta</Button>}
        </div>
      )}
      {alert}

      {finished && (
        <>
          {report && <Metrics values={[['Creados', report.created], ['Actualizados', report.updated], ...(report.restored > 0 ? [['Restaurados', report.restored] as const] : []), ['Omitidos', report.skipped], ['Con error', report.failed]]} />}
          {failedRows > 0 && (
            <section aria-label='Proveedores que no se guardaron' className={styles.panel}>
              <Text as='h4' weight='bold'>{suppliersText(failedRows)} no se {failedRows === 1 ? 'guardó' : 'guardaron'}</Text>
              <div aria-busy={failed.loading} className={styles.tableWrap}>
                <table className={`${styles.table} ${importStyles.stackable}`}>
                  <thead><tr><th scope='col'>Fila</th><th scope='col'>Proveedor</th><th scope='col'>Motivo</th></tr></thead>
                  <tbody>
                    {failed.items.map(row => (
                      <tr key={row.id}><td className={styles.numeric} data-label='Fila'>{row.rowNumber}</td><td data-label='Proveedor'>{row.cells.name ?? row.match?.name ?? row.document}</td><td className={styles.issueError} data-label='Motivo'>{row.error ?? 'Sin detalle del error.'}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager neutral loading={failed.loading} page={failedPage} total={failed.total} onPage={setFailedPage} />
            </section>
          )}
          <div className={styles.footer}>
            <div className={styles.inline}>
              <Button neutral disabled={files.downloading !== null} type='button' onClick={() => { void files.downloadReport(job.id) }}>Descargar reporte</Button>
              {failedRows > 0 && <Button neutral disabled={files.downloading !== null} type='button' onClick={() => { void files.downloadFailedRows(job.id) }}>Descargar los que fallaron</Button>}
              {(status === 'COMPLETED_WITH_ERRORS' || status === 'FAILED') && canEdit && <Button neutral disabled={mutations.saving} type='button' onClick={() => { void run('retry') }}>Reintentar</Button>}
            </div>
            <div className={styles.inline}>
              <Button neutral type='button' onClick={onRestart}>Nueva importación</Button>
              <Button primary type='button' onClick={onClose}>Ver mis proveedores</Button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
