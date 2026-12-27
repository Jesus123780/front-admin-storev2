'use client'

import {
  buildSupplierImportRows, type ParsedProductImportFile, parseSupplierImportFile, suggestSupplierColumns, SUPPLIER_IMPORT_DRAFT_STATUSES, SUPPLIER_IMPORT_FINAL_STATUSES, SUPPLIER_IMPORT_SHARED_FIELDS, type SupplierImportColumnMapping, type SupplierImportFieldKey, type SupplierImportJob,
  supplierImportKey, useSupplierImport, useSupplierImportDraft, useSupplierImportMutations
} from 'npm-pkg-hook'
import {
 Button, formatNumber, Text 
} from 'pkg-components'
import {
 useCallback, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import { StepList } from '../../product/import/StepList'
import styles from '../../product/import/styles.module.css'
import { ImportHistory, ProcessStep } from './ProcessStep'
import { ReviewStep } from './ReviewStep'
import {
 EMPTY_SESSION, type ImportSession, readSession, writeSession 
} from './session'
import { suppliersText, UploadStep } from './UploadStep'

const STEPS = [
  { id: 'file', number: '01', icon: 'IconExcel', title: 'Importar archivo', description: 'Carga tu Excel o CSV y revisa sus columnas' },
  { id: 'review', number: '02', icon: 'IconSearch', title: 'Revisar proveedores', description: 'Corrige errores y decide qué hacer con los que ya existen' },
  { id: 'process', number: '03', icon: 'IconSuccess', title: 'Guardar', description: 'Confirma y sigue el avance' }
] as const
const [REVIEW, PROCESS] = [1, 2]

/** Asistente de importación masiva de proveedores. El borrador vive en el servidor; aquí solo se guarda cómo reanudarlo. */
export const SupplierImportWizard = ({ userId, onClose }: { userId: string | null, onClose: () => void }) => {
  const { canOperation, storeId } = useAccess()
  const scope = storeId && userId ? `${storeId}:${userId}` : null
  const [session, setSession] = useState<ImportSession>(() => readSession(scope))
  const [parsed, setParsed] = useState<ParsedProductImportFile | null>(null)
  const [mapping, setMapping] = useState<SupplierImportColumnMapping>([])
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [showHistory, setShowHistory] = useState(false)
  const draft = useSupplierImportDraft()
  const { discard } = useSupplierImportMutations()
  const { job, missing, errorMessage, refetch } = useSupplierImport(session.jobId)
  const canEdit = canOperation('createSupplierImport')

  const save = useCallback((next: ImportSession) => { setSession(next); writeSession(scope, next) }, [scope])
  const { reset } = draft
  const clear = useCallback((message = '') => {
    reset()
    setParsed(null)
    setFileError(null)
    setNotice(message)
    save(EMPTY_SESSION)
  }, [reset, save])
  // El borrador guardado ya no existe (descartado en otra ventana): se empieza de nuevo sin dejar un paso inservible.
  useEffect(() => { if (missing) {clear('La importación que tenías en curso ya no está disponible. Carga el archivo de nuevo.')} }, [clear, missing])

  const key = useMemo(() => parsed ? supplierImportKey(parsed, mapping) : null, [mapping, parsed])
  const alreadyUploaded = Boolean(session.jobId) && (!parsed || session.idempotencyKey === key)
  const confirmed = job !== null && (job.confirmedAt !== null || !SUPPLIER_IMPORT_DRAFT_STATUSES.includes(job.status))
  // Un trabajo ya confirmado solo se ve en el último paso.
  const step = !session.jobId ? 0 : confirmed ? PROCESS : session.step
  const goTo = (index: number) => { if (!draft.uploading) { setShowHistory(false); setNotice(''); save({ ...session, step: index }) } }
  const lockReason = (index: number): string => {
    if (confirmed) {return index === PROCESS ? '' : 'Esta importación ya se confirmó.'}
    if (index === 0) {return ''}
    if (!job) {return 'Primero carga un archivo.'}
    // Con otro archivo u otras columnas a la vista, el borrador anterior ya no es lo que la persona quiere guardar.
    if (parsed && !alreadyUploaded) {return 'Cargaste otro archivo o cambiaste las columnas: pulsa «Cargar y revisar» primero.'}
    if (index === PROCESS && !job.summary) {return 'Primero revisa los proveedores.'}
    return index === PROCESS && job.summary && job.summary.toCreate + job.summary.toUpdate === 0 ? 'Todavía no hay proveedores listos para guardar.' : ''
  }

  const selectFile = async (file: File) => {
    setReading(true)
    setFileError(null)
    setNotice('')
    try {
      const result = await parseSupplierImportFile(file)
      reset()
      setParsed(result)
      setMapping(suggestSupplierColumns(result.headers))
    } catch (error) {
      setFileError(error instanceof Error && error.message ? error.message : 'No se pudo leer el archivo.')
    } finally { setReading(false) }
  }
  const removeFile = () => {
    // El archivo a la vista no es el del borrador: se quita solo ese y se conserva lo ya revisado.
    if (parsed && !alreadyUploaded && session.jobId) { reset(); setParsed(null); setFileError(null); setNotice(''); return }
    // Mejor esfuerzo: un borrador sin descartar no escribe nada en el directorio.
    if (session.jobId && !confirmed) {void discard(session.jobId)}
    clear()
  }
  const changeMapping = (column: number, field: SupplierImportFieldKey | null) => {
    // Un dato recibe una sola columna (la anterior queda en «No importar»), salvo los que suelen venir repartidos.
    const shared = field !== null && SUPPLIER_IMPORT_SHARED_FIELDS.includes(field)
    setMapping(current => current.map((value, index) => index === column ? field : value === field && !shared ? null : value))
  }

  const submitFile = async () => {
    if (alreadyUploaded) { goTo(REVIEW); return }
    if (!parsed || !key) {return}
    const rows = buildSupplierImportRows(parsed, mapping)
    if (rows.length === 0) { setFileError('Las columnas elegidas no tienen datos.'); return }
    const created = await draft.start({ idempotencyKey: key, fileName: parsed.fileName, rows, replaceJobId: session.jobId })
    if (created) {save({ jobId: created.id, idempotencyKey: key, fileName: parsed.fileName, step: REVIEW })}
  }
  const openJob = (target: SupplierImportJob) => {
    reset()
    setParsed(null)
    setNotice('')
    setShowHistory(false)
    save({ jobId: target.id, idempotencyKey: null, fileName: target.fileName, step: SUPPLIER_IMPORT_DRAFT_STATUSES.includes(target.status) ? REVIEW : PROCESS })
  }

  // Otra ventana o una carga anterior lo está validando: se consulta hasta que termine.
  const validating = job?.status === 'VALIDATING' && !confirmed
  useEffect(() => {
    if (!validating) {return undefined}
    const timer = window.setInterval(() => { void refetch().catch(() => undefined) }, 3000)
    return () => window.clearInterval(timer)
  }, [refetch, validating])

  // Al cambiar de paso el botón que se pulsó desaparece: el foco pasa al título del paso nuevo.
  const title = useRef<HTMLElement>(null)
  const shown = useRef(step)
  useEffect(() => {
    if (shown.current === step) {return}
    shown.current = step
    title.current?.focus()
  }, [step])

  const active = STEPS[step]
  const summary = job?.summary
  const summaries = [
    session.fileName && step > 0 ? session.fileName : null,
    summary && step > REVIEW ? `Se crean ${formatNumber(summary.toCreate)} · Se actualizan ${formatNumber(summary.toUpdate)}` : null,
    null
  ]
  const savedNote = !confirmed
    ? 'Nada se guarda en tu directorio hasta que confirmes en el último paso.'
    : SUPPLIER_IMPORT_FINAL_STATUSES.includes(job.status) ? `Archivo ${job.fileName} · ${suppliersText(job.totalRows)}` : 'Ya confirmaste: los proveedores se están guardando.'

  return (
    <section aria-label='Importar proveedores' className={styles.wizard}>
      <div className={styles.header}>
        <Text color='gray-dark' size='sm'>{savedNote}</Text>
        <Button aria-pressed={showHistory} disabled={draft.uploading} type='button' onClick={() => setShowHistory(value => !value)}>{showHistory ? 'Volver a la importación' : 'Importaciones anteriores'}</Button>
      </div>
      <div className={styles.layout}>
        <StepList active={showHistory ? -1 : step} disabled={draft.uploading} reachable={index => lockReason(index) === ''} steps={STEPS} summaries={summaries} onSelect={index => { const reason = lockReason(index); if (reason) {setNotice(reason)} else {goTo(index)} }} />
        <div className={styles.content}>
          {showHistory
            ? <ImportHistory onOpen={openJob} />
            : <>
              <div className={styles.panelHeading}>
                <span aria-hidden='true' className={styles.panelNumber}>{active.number}</span>
                <div className={styles.stack}>
                  <Text as='h3' className={styles.panelTitle} ref={title} tabIndex={-1} weight='bold'><span className={styles.visuallyHidden}>Paso {step + 1} de {STEPS.length}: </span>{active.title}</Text>
                  <Text color='gray-dark' size='sm'>{active.description}</Text>
                </div>
              </div>
              <div aria-live='polite' role='status'>{notice && <div className={styles.notice}><Text size='sm'>{notice}</Text></div>}</div>
              {step === 0 && (
                <UploadStep
                  alreadyUploaded={alreadyUploaded} canUpload={canEdit} fileError={fileError} mapping={mapping} parsed={parsed} phase={draft.phase} progress={draft.progress} reading={reading} uploadError={draft.error} uploadedName={session.fileName}
                  onCancelUpload={draft.cancel} onFile={file => { void selectFile(file) }} onMappingChange={changeMapping} onRemove={removeFile} onSubmit={() => { void submitFile() }}
                />
              )}
              {step > 0 && !job && (errorMessage
                ? <div className={styles.alert} role='alert'><Text>{errorMessage}</Text> <Button type='button' onClick={() => { void refetch().catch(() => undefined) }}>Reintentar</Button></div>
                : <Text role='status'>Cargando la importación…</Text>)}
              {step === REVIEW && job && !job.summary && (
                <div className={styles.blocker}>
                  <Text role='status'>{validating ? 'Revisando los proveedores…' : 'La carga de este archivo quedó incompleta. Vuelve a cargarlo para revisarlo.'}</Text>
                  <div className={styles.inline}><Button type='button' onClick={removeFile}>Volver a cargar</Button></div>
                </div>
              )}
              {step === REVIEW && job?.summary && <ReviewStep canEdit={canEdit} canUpdate={canOperation('updateThirdParty')} job={job} onBack={() => goTo(0)} onNext={() => goTo(PROCESS)} />}
              {step === PROCESS && job && <ProcessStep canEdit={canEdit} job={job} key={job.id} onBack={() => goTo(REVIEW)} onClose={onClose} onRestart={() => clear()} />}
            </>}
        </div>
      </div>
    </section>
  )
}
