'use client'

import { Button, ContextualEmptyState, Icon, Section, Skeleton, StatusTag, Table, TableCell, type TableTitleColumn } from 'pkg-components'
import { useEffect, useMemo, useRef, useState, type FC, type ReactNode } from 'react'

import { formatDateTime, formatDuration, formatShortDateTime, formatReportPeriod, isDownloadable, nextExpiry, reportStatus, statusVisual } from './helpers'
import type { ReportJob } from './reports.types'
import styles from './styles.module.css'

interface RecentReportRequestsProps {
  requests: ReportJob[]
  isLoading: boolean
  error?: Error | null
  onRefresh?: () => void
  onDownload: (job: ReportJob) => void
  onRetry: (jobId: string) => void
  /** Mientras se genera otro reporte, reintentar reemplazaría su seguimiento. */
  retryDisabled?: boolean
  onCancel: (jobId: string) => void
}

const desktopColumns: TableTitleColumn[] = [
  { id: 'reports', name: 'Reportes', width: '1.05fr', minWidth: 110 },
  { id: 'format', name: 'Formato', width: '0.75fr', minWidth: 86 },
  { id: 'period', name: 'Periodo', width: '1.6fr', minWidth: 170 },
  { id: 'date', name: 'Solicitado', width: '1.65fr', minWidth: 170 },
  { id: 'duration', name: 'Duración', width: '0.65fr', minWidth: 76 },
  { id: 'status', name: 'Estado', width: '1.25fr', minWidth: 120 },
  { id: 'actions', name: 'Acciones', width: '1fr', minWidth: 110 }
]
const tabletColumns: TableTitleColumn[] = [
  { id: 'reportFormat', name: 'Reportes / formato', width: '1fr', minWidth: 118 },
  { id: 'period', name: 'Periodo', width: '1.4fr', minWidth: 145 },
  { id: 'dateDuration', name: 'Solicitado', width: '1.4fr', minWidth: 145 },
  { id: 'status', name: 'Estado', width: '1fr', minWidth: 112 },
  { id: 'actions', name: 'Acciones', width: '1fr', minWidth: 108 }
]
const mobileColumns: TableTitleColumn[] = [
  { id: 'detail', name: 'Solicitud', width: '1.6fr', minWidth: 145 },
  { id: 'statusActions', name: 'Estado y acciones', width: '1fr', minWidth: 116 }
]

export const RecentReportRequests: FC<RecentReportRequestsProps> = ({ requests, isLoading, error, onRefresh, onDownload, onRetry, retryDisabled = false, onCancel }) => {
  const container = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const node = container.current
    if (!node) return
    const measure = () => setWidth(node.clientWidth)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  // Re-render exactly when the next downloadable file expires, so an open screen never offers a stale download.
  const [now, setNow] = useState(() => Date.now())
  const upcoming = useMemo(() => nextExpiry(requests, now), [requests, now])
  useEffect(() => {
    if (upcoming === null) return
    const timer = setTimeout(() => setNow(Date.now()), Math.min(Math.max(upcoming - Date.now(), 0) + 250, 2 ** 31 - 1))
    return () => clearTimeout(timer)
  }, [upcoming])
  const columns = useMemo(() => width >= 960 ? desktopColumns : width >= 650 ? tabletColumns : mobileColumns, [width])

  const renderCell = (job: ReportJob, column: string): ReactNode => {
    const status = reportStatus(job, now)
    const visual = statusVisual(status)
    const count = new Set(job.reportIds).size
    const reportCount = `${count} ${count === 1 ? 'reporte' : 'reportes'}`
    const format = job.format === 'CSV' && count > 1 ? 'CSV · ZIP' : job.format
    const fileIcon = job.format === 'XLSX' ? 'IconExcel' : 'IconInvoice'
    const period = formatReportPeriod(job.startDate, job.endDate)
    const date = formatDateTime(job.createdAt)
    const duration = formatDuration(job.durationMs)
    const statusContent = (
      <div className={styles.historyStack}>
        <StatusTag label={visual.name} tone={visual.tone} size='sm' />
        {status === 'PROCESSING' && <progress className={styles.historyProgress} aria-label={`Progreso del reporte ${job.id}`} value={Math.min(100, Math.max(0, job.progress || 0))} max={100} />}
        {status === 'FAILED' && <small>No se pudo generar el archivo.</small>}
        {status === 'EXPIRED' && <small>Archivo vencido.</small>}
        {status === 'COMPLETED' && job.recordsProcessed === 0 && <small>0 filas de datos</small>}
        {status === 'COMPLETED' && !job.fileName && <small>Archivo no disponible.</small>}
        {isDownloadable(job, now) && job.expiresAt && <small>Disponible hasta {formatShortDateTime(job.expiresAt)}</small>}
      </div>
    )
    const actions = (
      <div className={styles.historyActions}>
        {isDownloadable(job, now) && <Button aria-label={`Descargar reporte solicitado el ${date}`} className={styles.downloadButton} size='small' iconName='IconDownload' iconSize={14} type='button' styles={{ color: undefined, outline: undefined }} onClick={() => onDownload(job)}>Descargar</Button>}
        {status === 'FAILED' && <button type='button' className={styles.historyAction} aria-label={`Reintentar generación del reporte ${job.id}`} disabled={retryDisabled} title={retryDisabled ? 'Espera a que termine el reporte en curso' : undefined} onClick={() => onRetry(job.id)}>Reintentar</button>}
        {(status === 'PENDING' || status === 'PROCESSING') && <button type='button' className={styles.historyAction} aria-label={`Cancelar reporte ${job.id}`} onClick={() => onCancel(job.id)}>Cancelar</button>}
        {(status === 'EXPIRED' || (status === 'COMPLETED' && !job.fileName)) && <a className={styles.historyAction} href='#report-catalog-title'>Ir al catálogo</a>}
      </div>
    )
    const formatContent = <span className={styles.fileFormat}><Icon icon={fileIcon} color={job.format === 'XLSX' ? undefined : 'currentColor'} size={18} /><span>{format}</span></span>
    switch (column) {
      case 'reports': return <strong>{reportCount}</strong>
      case 'format': return formatContent
      case 'period': return <span className={styles.historyStack}><span>{period}</span><small>{job.timezone}</small></span>
      case 'date': return <span>{date}</span>
      case 'duration': return <span>{duration}</span>
      case 'status': return statusContent
      case 'actions': return actions
      case 'reportFormat': return <span className={styles.historyStack}><strong>{reportCount}</strong>{formatContent}</span>
      case 'dateDuration': return <span className={styles.historyStack}><span>{date}</span><small>{duration}</small></span>
      case 'detail': return <span className={styles.historyStack}><strong>{reportCount}</strong>{formatContent}<span>{period}</span><small>{job.timezone}</small><small>{date} · {duration}</small></span>
      case 'statusActions': return <div className={styles.historyStack}>{statusContent}{actions}</div>
    }
  }

  return (
    <section className={styles.history} aria-labelledby='recent-reports-title'>
      <div className={styles.sectionHead}><h2 id='recent-reports-title'>Solicitudes recientes</h2>{isLoading && <span className={styles.loadingHint} role='status'>Actualizando…</span>}</div>
      <div ref={container} className={styles.historyFrame}>
        {error && <ContextualEmptyState tone='error' appearance='plain' icon='IconWarning' title='No se pudo consultar el historial' description='Revisa la conexión e inténtalo de nuevo.' actions={onRefresh ? [{ id: 'retry', label: 'Reintentar', onClick: onRefresh }] : []} />}
        {!error && isLoading && requests.length === 0 && <div className={styles.historySkeleton} role='status' aria-label='Cargando solicitudes recientes'><Skeleton height={48} numberObject={3} margin='0 0 8px' /></div>}
        {!error && !isLoading && requests.length === 0 && <ContextualEmptyState appearance='plain' icon='IconHistory' title='Aún no has generado reportes' description='Tus últimas solicitudes aparecerán aquí, junto con su estado y las descargas disponibles.' layout='stacked' />}
        {requests.length > 0 && (
          <Table bordered={false} className={styles.historyTable} autoDetectColumnTypes={false} enableColumnDrag={false} enableColumnFormatting={false} enableColumnResize={false} titles={columns} data={requests} key={columns.length} renderBody={(data: ReportJob[], runtimeTitles, firstIndex) => data.map((job, index) => <Section className={styles.historyRow} key={job.id} columnWidth={runtimeTitles}>{columns.map((column, col) => <TableCell className={styles.historyCell} key={column.id} col={col} row={firstIndex + index}>{renderCell(job, column.id ?? '')}</TableCell>)}</Section>)} />
        )}
      </div>
    </section>
  )
}

export default RecentReportRequests
