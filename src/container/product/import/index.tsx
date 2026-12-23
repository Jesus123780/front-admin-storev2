'use client'

import {
  buildImportRows, invalidQuantityRows, type ParsedProductImportFile, parseProductImportFile, PRODUCT_IMPORT_DRAFT_STATUSES, PRODUCT_IMPORT_FINAL_STATUSES, type ProductImportFieldKey,
  type ProductImportJob, productImportKey, type ProductImportRowFilter, suggestColumnMapping, useProductImport, useProductImportDraft,
  useProductImportMutations, useProductImportRowCount, useProductImports, useUser
} from 'npm-pkg-hook'
import {
 Button, formatNumber, Text
} from 'pkg-components'
import {
  type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { Context } from '../../../context/Context'
import { CatalogStep } from './CatalogStep'
import { ImportHistory, ProcessStep } from './ProcessStep'
import { ProfitStep } from './ProfitStep'
import { ReviewStep } from './ReviewStep'
import { percentText, productsText } from './shared'
import { StepList } from './StepList'
import {
  CATALOG_STEP, catalogReady, EMPTY_SNAPSHOT, PROCESS_STEP, PROFIT_STEP, readSnapshot, REVIEW_STEP, STOCK_STEP, WIZARD_STEPS, type WizardSnapshot,
  type WizardStepProps, writeSnapshot
} from './steps'
import { StockStep } from './StockStep'
import styles from './styles.module.css'
import { UploadStep } from './UploadStep'

const BLOCKED_FILTER: ProductImportRowFilter = { state: 'BLOCKED' }
const DECISION_FILTER: ProductImportRowFilter = { state: 'NEEDS_DECISION' }
/** Lo que se decide en el paso 2: a qué producto corresponde una coincidencia dudosa y qué cambia en los que ya existen. */
const MATCH_FILTER: ProductImportRowFilter = { kind: 'AMBIGUOUS', state: 'NEEDS_DECISION' }
const EXISTING_FILTER: ProductImportRowFilter = { existingDecision: 'ANY' }

/** Asistente de importación masiva. El borrador vive en el servidor; aquí solo se guarda cómo reanudarlo. */
export const ProductImportWizard = ({ onClose }: { onClose?: () => void }) => {
  const { canOperation, storeId } = useAccess()
  const { sendNotification } = useContext(Context)
  const [sessionUser] = useUser('')
  const sessionUserId = (sessionUser as { id?: string | null } | null | undefined)?.id
  const scope = storeId && sessionUserId ? `${storeId}:${sessionUserId}` : null
  const [snapshot, setSnapshot] = useState<WizardSnapshot>(() => readSnapshot(scope))
  const [parsed, setParsed] = useState<ParsedProductImportFile | null>(null)
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [confirmRestart, setConfirmRestart] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const scopeRef = useRef(scope)
  /** Último estado guardado en la sesión. */
  const saved = useRef(snapshot)
  const draft = useProductImportDraft()
  const { discardProductImport } = useProductImportMutations()

  const { jobId } = snapshot
  const step = jobId ? snapshot.step : 0
  const current = useProductImport(jobId)
  const blocked = useProductImportRowCount(jobId, BLOCKED_FILTER)
  const decisions = useProductImportRowCount(jobId, DECISION_FILTER)
  const matches = useProductImportRowCount(jobId, MATCH_FILTER)
  const existing = useProductImportRowCount(jobId, EXISTING_FILTER)
  const job = current.job ?? (draft.job?.id === jobId ? draft.job : null)
  const summary = job?.summary ?? null
  // El servidor no compara contenidos entre importaciones: el nombre del archivo es el dato que hay.
  const history = useProductImports({ limit: 20, offset: 0 })
  const imported = parsed ? history.items.find(item => item.id !== jobId && item.fileName === parsed.fileName && item.processedRows > 0) ?? null : null
  const canUpload = canOperation('createProductImport', 'MUTATION')
  const canEdit = canOperation('updateProductImportRows', 'MUTATION')
  const reviewReady = Boolean(jobId) && blocked.total === 0 && matches.total === 0 && existing.total === 0
  const resolved = catalogReady(summary)
  const stockReady = blocked.total === 0 && decisions.total === 0

  /** Guarda en la sesión en el mismo paso en que cambia el estado: una recarga nunca ve un estado intermedio. */
  const update = useCallback((patch: Partial<WizardSnapshot>) => {
    setSnapshot(previous => {
      const next = { ...previous, ...patch }
      saved.current = next
      writeSnapshot(scopeRef.current, next)
      return next
    })
  }, [])
  // Un archivo elegido y aún sin cargar solo vive en memoria: lo guardado sigue describiendo el borrador del servidor.
  const updateUnsaved = useCallback((patch: Partial<WizardSnapshot>) => setSnapshot(previous => ({ ...previous, ...patch })), [])
  const moveTo = useCallback((index: number) => {
    setSnapshot(previous => ({ ...previous, step: index }))
    saved.current = { ...saved.current, step: index }
    writeSnapshot(scopeRef.current, saved.current)
  }, [])

  useEffect(() => {
    if (scopeRef.current === scope) {return}
    // Otra sesión en la misma pestaña no hereda el archivo ni el borrador.
    scopeRef.current = scope
    saved.current = readSnapshot(scope)
    setSnapshot(saved.current)
    setParsed(null)
    setFileError(null)
  }, [scope])

  const { reset: resetDraft } = draft
  const clear = useCallback((message = '') => {
    resetDraft()
    setParsed(null)
    setFileError(null)
    setConfirmRestart(false)
    setNotice(message)
    saved.current = EMPTY_SNAPSHOT
    setSnapshot(EMPTY_SNAPSHOT)
    writeSnapshot(scopeRef.current, EMPTY_SNAPSHOT)
  }, [resetDraft])

  // El borrador guardado ya no existe (descartado o vencido): se empieza de nuevo sin dejar un paso inservible.
  useEffect(() => {
    if (current.missing) {clear('La importación que tenías en curso ya no está disponible. Carga el archivo de nuevo.')}
  }, [clear, current.missing])

  // Un trabajo ya confirmado solo puede mostrarse en el último paso.
  const confirmed = job !== null && job.id === jobId && !PRODUCT_IMPORT_DRAFT_STATUSES.includes(job.status)
  useEffect(() => {
    if (confirmed && step !== PROCESS_STEP) {moveTo(PROCESS_STEP)}
  }, [confirmed, moveTo, step])

  const selectFile = async (file: File) => {
    setReading(true)
    setFileError(null)
    setNotice('')
    try {
      const result = await parseProductImportFile(file)
      resetDraft()
      setParsed(result)
      updateUnsaved({ fileName: result.fileName, rowCount: result.rows.length, headers: result.headers, preview: result.rows.slice(0, 3), mapping: suggestColumnMapping(result.headers).mapping, step: 0 })
    } catch (error) {
      setFileError(error instanceof Error && error.message ? error.message : 'No se pudo leer el archivo.')
    } finally {
      setReading(false)
    }
  }

  const removeFile = () => {
    if (jobId && !confirmed) {
      // Mejor esfuerzo: el borrador no escribe nada en el catálogo aunque quede sin descartar.
      void discardProductImport(jobId)
    }
    clear()
  }

  const changeMapping = (column: number, field: ProductImportFieldKey | null) => {
    // Un campo del sistema recibe una sola columna: la anterior queda en «No importar».
    updateUnsaved({ mapping: snapshot.headers.map((_, index) => index === column ? field : snapshot.mapping[index] === field ? null : snapshot.mapping[index] ?? null) })
  }

  const key = useMemo(() => parsed ? productImportKey(parsed, snapshot.mapping) : null, [parsed, snapshot.mapping])
  const invalidQuantities = useMemo(() => parsed ? invalidQuantityRows(parsed, snapshot.mapping).length : 0, [parsed, snapshot.mapping])
  const alreadyUploaded = Boolean(jobId) && (!parsed || snapshot.idempotencyKey === key)

  const submitFile = async () => {
    setNotice('')
    if (alreadyUploaded) { moveTo(REVIEW_STEP); return }
    if (!parsed || !key) {return}
    const rows = buildImportRows(parsed, snapshot.mapping)
    if (rows.length === 0) { setFileError('Las columnas asociadas no tienen datos. Revisa la asociación de columnas.'); return }
    const created = await draft.start({ idempotencyKey: key, fileName: parsed.fileName, rows, replaceJobId: jobId })
    if (!created) {return}
    update({ jobId: created.id, idempotencyKey: key, step: REVIEW_STEP, rowCount: rows.length })
    sendNotification({ title: 'Importar productos', description: `Se cargaron ${rows.length} productos para revisar. Todavía no se guardan en tu catálogo.`, backgroundColor: 'success' })
  }

  /** Abre una importación del historial: en curso muestra su avance; terminada, su reporte. */
  const openJob = (target: ProductImportJob) => {
    resetDraft()
    setParsed(null)
    setFileError(null)
    setNotice('')
    setShowHistory(false)
    update({ ...EMPTY_SNAPSHOT, jobId: target.id, fileName: target.fileName, rowCount: target.totalRows, step: PRODUCT_IMPORT_DRAFT_STATUSES.includes(target.status) ? REVIEW_STEP : PROCESS_STEP })
  }

  /** Motivo por el que aún no se puede abrir un paso; cadena vacía si se puede. */
  const lockReason = (index: number): string => {
    if (confirmed) {return index === PROCESS_STEP ? '' : 'Esta importación ya se confirmó.'}
    if (index === 0) {return ''}
    if (!jobId) {return 'Primero carga un archivo.'}
    // Solo lo que se resuelve en la revisión: errores y coincidencias dudosas. Lo de pasos posteriores no bloquea aquí.
    if (index > REVIEW_STEP && !reviewReady) {return 'Antes de continuar corrige u omite los productos con errores y responde lo que falta decidir en el paso 2.'}
    if (index > CATALOG_STEP && !resolved) {return 'Antes de continuar resuelve las categorías y los proveedores pendientes.'}
    if (index > STOCK_STEP && !stockReady) {return 'Antes de continuar completa la información que falta en inventario e impuestos.'}
    return ''
  }
  const goTo = (index: number) => {
    if (draft.uploading) {return}
    setShowHistory(false)
    if (index === step) {return}
    const reason = lockReason(index)
    setNotice(reason)
    if (!reason) {moveTo(index)}
  }

  const pendingCatalog = summary ? [
    summary.unresolvedCategories.length > 0 ? `${summary.unresolvedCategories.length} ${summary.unresolvedCategories.length === 1 ? 'categoría' : 'categorías'} por resolver` : '',
    summary.unresolvedSuppliers.length > 0 ? `${summary.unresolvedSuppliers.length} ${summary.unresolvedSuppliers.length === 1 ? 'proveedor' : 'proveedores'} por resolver` : ''
  ].filter(Boolean).join(' · ') : ''
  const processedPercent = job && job.totalRows > 0 ? Math.min(100, Math.round((job.processedRows / job.totalRows) * 100)) : 0
  const reached = (index: number) => step > index || confirmed
  const summaries: ReactNode[] = [
    jobId && snapshot.fileName ? `${snapshot.fileName} · ${productsText(snapshot.rowCount)}` : null,
    reached(REVIEW_STEP) && summary ? `Nuevos ${formatNumber(summary.newRows)} · Existentes ${formatNumber(summary.existingRows)} · Con errores ${formatNumber(summary.errorRows)}` : null,
    reached(CATALOG_STEP) && summary ? pendingCatalog || 'Todo resuelto' : null,
    reached(STOCK_STEP) && summary ? `${formatNumber(summary.unitsIn)} unidades entran · ${formatNumber(summary.purchases)} ${summary.purchases === 1 ? 'compra' : 'compras'}` : null,
    reached(PROFIT_STEP) && summary ? `Ganancia promedio ${summary.weightedMarginPercent === null ? 'sin calcular' : percentText(summary.weightedMarginPercent)}` : null,
    confirmed && job
      ? (
        <>
          {formatNumber(job.processedRows)} de {formatNumber(job.totalRows)} registros procesados
          <span className={`${styles.progressTrack} ${styles.miniTrack}`}><span className={styles.progressBar} style={{ width: `${processedPercent}%` }} /></span>
        </>
      )
      : null
  ]

  const savedNote = !confirmed
    ? 'Nada se guarda en tu catálogo hasta que confirmes en el último paso.'
    : job && PRODUCT_IMPORT_FINAL_STATUSES.includes(job.status)
      ? 'Esta importación terminó. El reporte muestra lo que quedó guardado en tu catálogo.'
      : 'Ya confirmaste: los productos se están guardando en tu catálogo.'

  // Al cambiar de paso el botón que se pulsó desaparece: el foco pasa al título del paso nuevo.
  const titleRef = useRef<HTMLElement>(null)
  const shownStep = useRef(step)
  useEffect(() => {
    if (shownStep.current === step) {return}
    shownStep.current = step
    titleRef.current?.focus()
  }, [step])

  const active = WIZARD_STEPS[step] ?? WIZARD_STEPS[0]
  const stepProps: WizardStepProps = {
    jobId, job, summary, canEdit, blockedRows: blocked.total, decisionRows: decisions.total, onBack: () => goTo(step - 1), onNext: () => goTo(step + 1), onRestart: () => clear()
  }
  const panels: Record<typeof active.id, ReactNode> = {
    file: (
      <UploadStep
        alreadyUploaded={alreadyUploaded}
        canUpload={canUpload}
        fileError={fileError}
        importedAt={imported?.finishedAt ?? imported?.createdAt ?? null}
        invalidQuantities={invalidQuantities}
        parsed={parsed}
        phase={draft.phase}
        progress={draft.progress}
        reading={reading}
        snapshot={snapshot}
        uploadError={draft.error}
        onCancelUpload={draft.cancel}
        onFile={file => { void selectFile(file) }}
        onMappingChange={changeMapping}
        onRemove={removeFile}
        onSubmit={() => { void submitFile() }}
      />
    ),
    review: <ReviewStep {...stepProps} decisionRows={matches.total} existingRows={existing.total} />,
    catalog: <CatalogStep {...stepProps} />,
    stock: <StockStep {...stepProps} />,
    profit: <ProfitStep {...stepProps} />,
    process: <ProcessStep {...stepProps} />
  }

  return (
    <section aria-label='Importar productos' className={styles.wizard}>
      <div className={styles.header}>
        <Text color='gray-dark' size='sm'>{savedNote}</Text>
        <div className={styles.inline}>
          {jobId && !confirmed && !confirmRestart && <Button disabled={draft.uploading} type='button' onClick={() => setConfirmRestart(true)}>Empezar de nuevo</Button>}
          {confirmRestart && <>
            <Text size='sm'>Se descartará lo cargado. ¿Continuar?</Text>
            <Button primary type='button' onClick={removeFile}>Sí, descartar</Button>
            <Button type='button' onClick={() => setConfirmRestart(false)}>No</Button>
          </>}
          <Button aria-pressed={showHistory} disabled={draft.uploading} type='button' onClick={() => setShowHistory(value => !value)}>
            {showHistory ? 'Volver a la importación' : 'Importaciones anteriores'}
          </Button>
          {onClose && <Button disabled={draft.uploading} type='button' onClick={onClose}>Cerrar</Button>}
        </div>
      </div>

      <div className={styles.layout}>
        <StepList active={showHistory ? -1 : step} disabled={draft.uploading} reachable={index => lockReason(index) === ''} summaries={summaries} onSelect={goTo} />
        <div className={styles.content}>
          {showHistory
            ? <ImportHistory onOpen={openJob} />
            : <>
              <div className={styles.panelHeading}>
                <span aria-hidden='true' className={styles.panelNumber}>{active.number}</span>
                <div className={styles.stack}>
                  <Text as='h3' className={styles.panelTitle} ref={titleRef} tabIndex={-1} weight='bold'><span className={styles.visuallyHidden}>Paso {step + 1} de {WIZARD_STEPS.length}: </span>{active.title}</Text>
                  <Text color='gray-dark' size='sm'>{active.description}</Text>
                </div>
              </div>
              <div aria-live='polite' role='status'>{notice && <div className={styles.notice}><Text size='sm'>{notice}</Text></div>}</div>
              {panels[active.id]}
            </>}
        </div>
      </div>
    </section>
  )
}
