'use client'

import {
 useReportCatalog, useReportsExport, useThirdParties
} from 'npm-pkg-hook'
import {
  Button,
  ContextualEmptyState,
  StatusTag,
  Icon,
  NewSelect,
  ReportDateRangePicker,
  type ReportDateRangeValue
} from 'pkg-components'
import {
  type FC,
  type KeyboardEvent,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'

import { Context } from '@/context/Context'

import { useAccess } from '../../../context/AccessContext'
import { DEFAULT_TIME_ZONE, useStoreSettings } from '../../../hooks/useAppSettings'
import { formatReportPeriod, statusVisual, toYMD } from './helpers'
import { RecentReportRequests } from './RecentReportRequests'
import { ReportCatalog } from './ReportCatalog'
import type {
  ReportDefinition,
  ReportFormat,
  UseReportCatalogResult,
  UseReportsExportResult
} from './reports.types'
import styles from './styles.module.css'

/**
 * Checks whether a value is a valid JavaScript Date instance.
 *
 * @param value - Date value to validate.
 * @returns `true` when the date contains a valid timestamp.
 */
const isValidDate = (value: Date): boolean =>
  value instanceof Date && Number.isFinite(value.getTime())

/**
 * Clamps an arbitrary progress value to the supported 0-100 range.
 *
 * @param value - Progress value received from the export hook.
 * @returns A finite progress percentage.
 */
const normalizeProgress = (value: number): number =>
  Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0

/**
 * Builds the default period using the current local calendar date.
 *
 * @returns The inclusive last-30-days range.
 */
const FORMATS = ['XLSX', 'CSV'] as const
const FISCAL_REPORTS = new Set(['financial.taxes', 'financial.taxesDetail', 'financial.profit'])

const createDefaultRange = (timezone: string): ReportDateRangeValue => {
  // The picker represents a civil date in the browser calendar, while the request carries the store timezone.
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const part = (type: string) => Number(parts.find(value => value.type === type)?.value)
  const endDate = new Date(part('year'), part('month') - 1, part('day'))
  const startDate = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() - 29)
  return { startDate, endDate, preset: 'last30' }
}

/**
 * Integrated report-export experience for the POS.
 *
 * The component coordinates the catalog, date range, export format, request
 * summary, generation progress and recent history. Data fetching and export
 * business rules remain inside the hooks from `npm-pkg-hook`.
 *
 * @returns The rendered report-export panel.
 */
export const ReportDownloadsPanel: FC = () => {
  const { sendNotification } = useContext(Context)
  // D8: zona de la configuración regional del comercio; Bogotá si no viene.
  const { settings: storeSettings } = useStoreSettings()
  const timeZone = storeSettings.timezone || DEFAULT_TIME_ZONE

  const {
    categories = [],
    isLoading: isCatalogLoading,
    error: catalogError,
    refetch: refetchCatalog
  } = useReportCatalog() as UseReportCatalogResult

  const {
    activeJob,
    isSubmitting,
    isProcessing,
    progress,
    error: exportError,
    recentRequests,
    isLoadingRecent,
    recentError,
    refetchRecent,
    submit,
    downloadReport,
    cancel,
    retry
  } = useReportsExport({
    sendNotification,
    recentLimit: 5,
    autoDownload: true
  }) as UseReportsExportResult

  const [range, setRange] = useState<ReportDateRangeValue>(() => createDefaultRange(timeZone))
  const [exportFormat, setExportFormat] = useState<ReportFormat>('XLSX')
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [supplierId, setSupplierId] = useState('')
  const { canOperation } = useAccess()
  const suppliers = useThirdParties({ role: 'SUPPLIER', status: null, limit: 200, skip: !canOperation('thirdParties', 'QUERY') })

  const allReports = useMemo<ReportDefinition[]>(
    () => [...new Map(categories.flatMap(category => category.reports).map(report => [report.id, report])).values()],
    [categories]
  )

  const reportsById = useMemo(
    () => new Map(allReports.map((report) => [report.id, report])),
    [allReports]
  )

  /**
   * Keeps only reports that still exist and support the active format.
   * The original selection is preserved when changing formats, so users can
   * switch back without losing their previous choices.
   */
  const effectiveSelected = useMemo(() => {
    const eligibleIds = new Set<string>()

    for (const reportId of selected) {
      const report = reportsById.get(reportId)
      if (
        report?.enabled === true &&
        report.supportedFormats.includes(exportFormat)
      ) {
        eligibleIds.add(reportId)
      }
    }

    return eligibleIds
  }, [exportFormat, reportsById, selected])

  const rangeError = useMemo(() => {
    if (!isValidDate(range.startDate) || !isValidDate(range.endDate)) {
      return 'Selecciona un periodo con fechas válidas.'
    }

    if (range.endDate.getTime() < range.startDate.getTime()) {
      return 'La fecha final no puede ser anterior a la inicial.'
    }

    const from = Date.parse(toYMD(range.startDate))
    const to = Date.parse(toYMD(range.endDate))
    if ((to - from) / 86400000 + 1 > 400) return 'El periodo no puede superar 400 días.'
    return undefined
  }, [range.endDate, range.startDate])

  const canGenerate =
    effectiveSelected.size > 0 &&
    rangeError === undefined &&
    !isSubmitting &&
    !isProcessing &&
    !catalogError

  const handleToggleReport = useCallback((reportId: string): void => {
    const report = reportsById.get(reportId)
    if (
      report === null || report === undefined ||
      !report.enabled ||
      !report.supportedFormats.includes(exportFormat)
    ) {
      return
    }

    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(reportId)) {
        next.delete(reportId)
      } else {
        next.add(reportId)
      }
      return next
    })
  }, [exportFormat, reportsById])

  const handleToggleCategory = useCallback((
    reports: ReportDefinition[],
    selectAll: boolean
  ): void => {
    const eligibleIds = reports
      .filter((report) => (
        report.enabled && report.supportedFormats.includes(exportFormat)
      ))
      .map((report) => report.id)

    if (eligibleIds.length === 0) {return}

    setSelected((previous) => {
      const next = new Set(previous)
      for (const reportId of eligibleIds) {
        if (selectAll) {
          next.add(reportId)
        } else {
          next.delete(reportId)
        }
      }
      return next
    })
  }, [exportFormat])

  const submittingRef = useRef(false)
  const fiscal = Array.from(effectiveSelected).some(id => FISCAL_REPORTS.has(id))
  const exportTimezone = fiscal ? DEFAULT_TIME_ZONE : timeZone

  const handleGenerate = useCallback(async (): Promise<void> => {
    if (!canGenerate || submittingRef.current) return
    submittingRef.current = true
    try {
      await submit({
      reportIds: Array.from(effectiveSelected),
      format: exportFormat,
      startDate: toYMD(range.startDate),
      endDate: toYMD(range.endDate),
      timezone: exportTimezone,
      filters: supplierId ? Object.fromEntries(Array.from(effectiveSelected).filter(id => id.startsWith('purchases.')).map(id => [id, { thirdPartyId: [supplierId] }])) : {}
      })
    } finally {
      submittingRef.current = false
    }
  }, [canGenerate, effectiveSelected, exportFormat, range.endDate, range.startDate, submit, exportTimezone, supplierId])

  const selectableIds = useMemo(
    () => allReports.filter(report => report.enabled && report.supportedFormats.includes(exportFormat)).map(report => report.id),
    [allReports, exportFormat]
  )
  const allSelected = selectableIds.length > 0 && selectableIds.every(id => effectiveSelected.has(id))

  // Ambos botones se desmontan al usarse: el foco pasa al complementario o, si no existe, al título del catálogo.
  const selectAllRef = useRef<HTMLButtonElement>(null)
  const clearSelectionRef = useRef<HTMLButtonElement>(null)
  const catalogTitleRef = useRef<HTMLHeadingElement>(null)
  const pendingFocus = useRef<'selectAll' | 'clear' | null>(null)
  useEffect(() => {
    const target = pendingFocus.current
    if (!target) {return}
    pendingFocus.current = null
    const complementary = target === 'clear' ? clearSelectionRef.current : selectAllRef.current
    const focusTarget = complementary ?? catalogTitleRef.current
    focusTarget?.focus()
  }, [selected])

  const handleSelectAll = useCallback((): void => {
    // Solo agrega lo elegible en el formato actual: lo elegido en otro formato se conserva.
    pendingFocus.current = 'clear'
    setSelected(previous => new Set([...previous, ...selectableIds]))
  }, [selectableIds])
  const handleClearSelection = useCallback((): void => {
    pendingFocus.current = 'selectAll'
    setSelected(new Set())
  }, [])

  /** Nombres de lo que se va a exportar (sin consultas extra: el catálogo ya está en memoria). */
  const selectedNames = useMemo(
    () => allReports.filter(report => effectiveSelected.has(report.id)).map(report => report.name),
    [allReports, effectiveSelected]
  )
  const hasPurchases = Array.from(effectiveSelected).some(id => id.startsWith('purchases.'))
  // Se limpia solo cuando el usuario ya no tiene compras elegidas. Se deriva de `selected`, no de
  // effectiveSelected: un catálogo vacío por error de red no debe borrar el filtro de proveedor.
  const hasChosenPurchases = Array.from(selected).some(id => id.startsWith('purchases.'))
  useEffect(() => {
    if (!hasChosenPurchases) {setSupplierId('')}
  }, [hasChosenPurchases])

  const formatRefs = useRef<Partial<Record<ReportFormat, HTMLButtonElement | null>>>({})
  /** Radiogroup con tabindex itinerante: las flechas mueven la selección y el foco. */
  const handleFormatKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>): void => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown'
      ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (step === 0) {return}
    event.preventDefault()
    const current = FORMATS.indexOf(exportFormat as typeof FORMATS[number])
    const next = FORMATS[(current + step + FORMATS.length) % FORMATS.length]
    setExportFormat(next)
    formatRefs.current[next]?.focus()
  }, [exportFormat])
  const supplierOptions = useMemo(
    () => suppliers.items.map(supplier => ({ id: String(supplier.id), name: String(supplier.name) })),
    [suppliers.items]
  )
  const supplierName = supplierOptions.find(option => option.id === supplierId)?.name

  const showProgress = Boolean(
    activeJob && (
      activeJob.status === 'PENDING' || activeJob.status === 'PROCESSING'
    )
  )
  const progressValue = normalizeProgress(progress)
  const unavailableCount = allReports.length - selectableIds.length
  // Only reports known to the loaded catalog count: an empty catalog (network error) must not claim a format mismatch.
  const unsupportedCount = Array.from(selected).filter(id => reportsById.has(id) && !effectiveSelected.has(id)).length
  const completed = activeJob?.status === 'COMPLETED'
  const generateLabel = isSubmitting ? 'Solicitando…' : isProcessing ? 'Generando…' : effectiveSelected.size > 0
    ? `Generar ${effectiveSelected.size} ${effectiveSelected.size === 1 ? 'reporte' : 'reportes'}` : 'Generar reporte'

  return (
    <div className={styles.panel}>
      <header className={styles.pageHeader}>
        <span className={styles.pageIcon} aria-hidden='true'><Icon icon='IconChart' size={24} color='currentColor' /></span>
        <div className={styles.pageTitle}>
          <h1>Centro de reportes</h1>
          <p>Selecciona, genera y descarga la información de tu comercio.</p>
        </div>
        <div className={styles.headerActions}>
          {selectableIds.length > 0 && <span className={styles.selectionCount} aria-live='polite'>{effectiveSelected.size} de {selectableIds.length} seleccionados</span>}
          {!allSelected && selectableIds.length > 0 && <button ref={selectAllRef} type='button' className={styles.utilityButton} onClick={handleSelectAll}>Seleccionar todos</button>}
          {selected.size > 0 && <button ref={clearSelectionRef} type='button' className={styles.utilityButton} onClick={handleClearSelection}>Limpiar selección</button>}
        </div>
      </header>
      <div className={styles.layout}>
        <section className={styles.main} aria-labelledby='report-catalog-title'>
          <div className={styles.sectionHead}>
            <div><h2 ref={catalogTitleRef} id='report-catalog-title' tabIndex={-1}>Catálogo de reportes</h2>{allReports.length > 0 && <p>{allReports.length} reportes en el catálogo{unavailableCount > 0 ? ` · ${unavailableCount} no disponibles` : ''}</p>}</div>
          </div>
          {catalogError ? <ContextualEmptyState appearance='plain' icon='IconWarning' tone='error' title='No se pudo cargar la lista de reportes' description='Revisa la conexión con el servidor e inténtalo de nuevo.' actions={[{ id: 'retry', label: 'Reintentar', onClick: () => { void refetchCatalog() } }]} /> : (
            <ReportCatalog categories={categories} isLoading={isCatalogLoading} selected={selected} format={exportFormat} onToggle={handleToggleReport} onToggleCategory={handleToggleCategory} />
          )}
        </section>
        <aside className={styles.side} aria-label='Resumen de la exportación'>
          <section className={styles.sideCard}>
            <h2>Configurar exportación</h2>
            <div className={styles.configField}>
              <ReportDateRangePicker label='Periodo' value={range} onChange={setRange} error={rangeError} />
              <span className={styles.muted}>{exportTimezone}{fiscal && timeZone !== exportTimezone ? ' · Hora fiscal de Colombia' : ''}</span>
            </div>
            <div className={styles.configField}>
              <h3 id='report-format-title'>Formato de archivo</h3>
              <div className={styles.formatRow} role='radiogroup' aria-labelledby='report-format-title' onKeyDown={handleFormatKeyDown}>
                {FORMATS.map(format => (
                  <button key={format} ref={node => { formatRefs.current[format] = node }} type='button' role='radio' aria-label={format === 'XLSX' ? 'Excel' : 'CSV'} aria-checked={exportFormat === format} tabIndex={exportFormat === format ? 0 : -1} className={styles.formatOption} onClick={() => setExportFormat(format)}>
                    <span className={styles.formatHeading}><Icon color={format === 'XLSX' ? undefined : 'currentColor'} icon={format === 'XLSX' ? 'IconExcel' : 'IconInvoice'} size={22} /><strong>{format === 'XLSX' ? 'Excel (XLSX)' : 'CSV'}</strong>{exportFormat === format && <Icon color='currentColor' icon='IconMiniCheck' size={15} />}</span>
                    <span className={styles.formatDescription}>{format === 'XLSX' ? 'Una hoja por reporte.' : 'Un CSV o un ZIP con varios archivos.'}</span>
                  </button>
                ))}
              </div>
              {unsupportedCount > 0 && <p className={styles.hintText}>{unsupportedCount} {unsupportedCount === 1 ? 'reporte elegido no está disponible' : 'reportes elegidos no están disponibles'} en {exportFormat === 'XLSX' ? 'Excel' : 'CSV'}.</p>}
            </div>
            {hasPurchases && canOperation('thirdParties', 'QUERY') && (
              <div className={styles.configField}>
                <NewSelect<{ id: string, name: string }> ariaLabel='Proveedor para los reportes de compras' autoSelectDefault={false} clearable density='compact' emptyMessage='No hay proveedores con ese nombre.' getOptionLabel={option => option.name} getOptionValue={option => option.id} loading={suppliers.loading} name='report-supplier' onValueChange={value => setSupplierId(value ? String(value) : '')} options={supplierOptions} placeholder='Todos los proveedores' title='Proveedor (reportes de compras)' value={supplierId || null} />
                {suppliers.errorMessage && <p className={styles.errorText} role='alert'>No se pudieron consultar los proveedores.</p>}
              </div>
            )}
            <div className={styles.summary}>
              <div className={styles.summaryHeading}><h3>Resumen de selección</h3><strong className={styles.summaryCount}>{effectiveSelected.size}</strong></div>
              {selectedNames.length === 0 ? <p className={styles.muted}>Aún no has seleccionado reportes.</p> : <ul className={styles.selectedList}>{selectedNames.slice(0, 3).map((name, index) => <li key={index}>{name}</li>)}{selectedNames.length > 3 && <li className={styles.muted}>Y {selectedNames.length - 3} más</li>}</ul>}
              {exportFormat === 'CSV' && effectiveSelected.size > 1 && <p className={styles.muted}>Se descargará un archivo ZIP con {effectiveSelected.size} CSV.</p>}
              {supplierName && hasPurchases && <p className={styles.muted}>Proveedor: {supplierName}</p>}
            </div>
            <div className={styles.generateWrap}>
              <Button primary size='medium' type='button' className={styles.generateButton} styles={{ color: undefined, outline: undefined, cursor: undefined }} disabled={!canGenerate} loading={isSubmitting} iconSize={18} onClick={() => { void handleGenerate() }}>{generateLabel}</Button>
              {effectiveSelected.size === 0 && <p className={styles.hintText}>Selecciona al menos un reporte.</p>}
              {rangeError && <p className={styles.hintText}>Corrige el periodo para continuar.</p>}
            </div>
          </section>
          {showProgress && activeJob && (
            <section className={styles.progressCard} aria-live='polite' aria-label='Progreso de generación'>
              <div className={styles.progressHead}><StatusTag label={activeJob.status === 'PENDING' ? 'En cola' : 'Generando reporte'} tone={statusVisual(activeJob.status).tone} /><strong>{progressValue}%</strong></div>
              {activeJob.stage && <p className={styles.muted}>{activeJob.stage}</p>}
              <progress className={styles.progressBar} aria-label='Porcentaje de generación' max={100} value={progressValue} />
              <button className={styles.historyAction} type='button' onClick={() => { void cancel(activeJob.id) }}>Cancelar generación</button>
            </section>
          )}
          {completed && <div className={styles.progressCard} role='status'><StatusTag tone='success' label='Reporte generado' /><p className={styles.muted}>{formatReportPeriod(activeJob.startDate, activeJob.endDate)} · Disponible en solicitudes recientes.{activeJob.recordsProcessed === 0 ? ' El archivo contiene 0 filas de datos.' : ''}</p></div>}
          {(exportError || activeJob?.status === 'FAILED') && <div className={styles.progressCard} role='alert'><StatusTag tone='failed' label='No se pudo generar' /><p className={styles.muted}>{exportError || 'Puedes reintentar la solicitud desde el historial.'}</p></div>}
        </aside>
      </div>
      <RecentReportRequests requests={recentRequests} isLoading={isLoadingRecent} error={recentError} onRefresh={refetchRecent} onDownload={downloadReport} onRetry={retry} retryDisabled={isProcessing || isSubmitting} onCancel={cancel} />
    </div>
  )
}

export default ReportDownloadsPanel
