'use client'

import {
  buildSupplierImportRows, type ParsedProductImportFile, parseSupplierImportFile, suggestSupplierColumns, SUPPLIER_IMPORT_DRAFT_STATUSES, SUPPLIER_IMPORT_FINAL_STATUSES, SUPPLIER_IMPORT_SHARED_FIELDS, type SupplierImportColumnMapping, type SupplierImportFieldKey, type SupplierImportJob,
  supplierImportKey, useSupplierImport, useSupplierImportDraft, useSupplierImportMutations
} from 'npm-pkg-hook'
import {
 Button, Icon, ProcessStepper, type ProcessStepperProps, Text 
} from 'pkg-components'
import {
 useCallback, useEffect, useMemo, useRef, useState
} from 'react'

import { useAccess } from '../../../context/AccessContext'
import styles from '../../product/import/styles.module.css'
import importStyles from './import.module.css'
import { ImportHistory, ProcessStep } from './ProcessStep'
import { suppliersText } from './reviewStatus'
import { ReviewStep } from './ReviewStep'
import type { RowDrafts } from './rowForm'
import {
 EMPTY_SESSION, type ImportSession, readSession, writeSession 
} from './session'
import { UploadStep } from './UploadStep'

const STEPS = [
  { id: 'file', title: 'Importar archivo', description: 'Carga tu Excel o CSV y revisa sus columnas' },
  { id: 'review', title: 'Revisar proveedores', description: 'Corrige errores y decide qué hacer con los que ya existen' },
  { id: 'process', title: 'Guardar', description: 'Confirma y sigue el avance' }
] as const
const [REVIEW, PROCESS] = [1, 2]

const UNSAVED_MAX = 5
/** Aviso de correcciones escritas y sin guardar. */
const unsavedNotice = (drafts: RowDrafts): string => {
  const rows = [...drafts.values()].map(({ rowNumber }) => rowNumber).sort((a, b) => a - b)
  if (rows.length === 1) {return `Tienes cambios sin guardar en la fila ${rows[0]}. Guárdalos o pulsa Continuar otra vez para seguir sin ellos.`}
  const list = rows.length > UNSAVED_MAX ? `${rows.slice(0, UNSAVED_MAX).join(', ')} y ${rows.length - UNSAVED_MAX} más` : `${rows.slice(0, -1).join(', ')} y ${rows.at(-1)}`
  return `Tienes cambios sin guardar en las filas ${list}. Guárdalos o pulsa Continuar otra vez para seguir sin ellos.`
}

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
  const drafts = useRef<RowDrafts>(new Map())
  const busy = useRef(0)
  /** Correcciones por las que ya se avisó: si cambian, se avisa de nuevo. */
  const warned = useRef('')
  useEffect(() => { drafts.current.clear(); warned.current = '' }, [session.jobId])
  const clearNotice = useCallback(() => setNotice(''), [])
  const goTo = (index: number) => {
    if (draft.uploading) {return}
    if (index === PROCESS) {
      if (busy.current > 0) { setNotice('Espera a que termine el último cambio.'); return }
      const unsaved = JSON.stringify([...drafts.current])
      if (drafts.current.size > 0 && warned.current !== unsaved) { warned.current = unsaved; setNotice(unsavedNotice(drafts.current)); return }
      drafts.current.clear()
    }
    setShowHistory(false)
    setNotice('')
    save({ ...session, step: index })
  }
  const lockReason = (index: number): string => {
    if (confirmed) {return index === PROCESS ? '' : 'Esta importación ya se confirmó.'}
    if (index === 0) {return ''}
    if (!job) {return 'Primero carga un archivo.'}
    // Con otro archivo u otras columnas a la vista, el borrador anterior ya no es lo que la persona quiere guardar.
    if (parsed && !alreadyUploaded) {return 'Cargaste otro archivo o cambiaste las columnas: pulsa «Cargar y revisar» primero.'}
    if (index === PROCESS && !job.summary) {return 'Primero revisa los proveedores.'}
    return index === PROCESS && job.summary && job.summary.toCreate + job.summary.toUpdate === 0 ? 'Aún no hay proveedores listos.' : ''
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
  // En la revisión el aviso va junto a «Continuar», que siempre está a la vista.
  const reviewing = step === REVIEW && Boolean(job?.summary)
  // Pendiente: aún no llega. Bloqueado: ya hay borrador y algo concreto impide abrirlo; ese motivo se muestra.
  const finished = confirmed && SUPPLIER_IMPORT_FINAL_STATUSES.includes(job.status)
  const steps: ProcessStepperProps['steps'] = STEPS.map(({ id, title: label }, index) => {
    const reason = lockReason(index)
    if (index === step) {return { id, label, status: finished ? 'done' : 'current', selectable: false }}
    if (index < step) {return { id, label, status: 'done', selectable: reason === '' }}
    return job && reason ? { id, label, status: 'blocked', reason } : { id, label, status: 'pending', selectable: reason === '' }
  })
  const savedNote = !confirmed
    ? 'Nada se guarda en tu directorio hasta que confirmes en el último paso.'
    : SUPPLIER_IMPORT_FINAL_STATUSES.includes(job.status) ? suppliersText(job.totalRows) : 'Ya confirmaste: los proveedores se están guardando.'

  return (
    <section aria-label='Importar proveedores' className={`${styles.wizard} ${importStyles.wizard}`}>
      <div className={`${styles.header} ${importStyles.header}`}>
        {!showHistory && <ProcessStepper ariaLabel='Pasos de la importación' className={importStyles.stepper} compactBelow={620} density='compact' steps={steps} onSelect={draft.uploading ? undefined : id => goTo(STEPS.findIndex(item => item.id === id))} />}
        <Button aria-pressed={showHistory} className={importStyles.history} disabled={draft.uploading} neutral size='small' type='button' onClick={() => setShowHistory(value => !value)}>{showHistory ? 'Volver a la importación' : 'Importaciones anteriores'}</Button>
        {!showHistory && (
          <div className={importStyles.context}>
            {step > 0 && session.fileName && <span className={importStyles.file} title={session.fileName}><Icon color='currentColor' icon='IconExcel' size={16} /><span>{session.fileName}</span></span>}
            <span>{savedNote}</span>
          </div>
        )}
      </div>
        <div className={`${styles.content} ${importStyles.content}`}>
          {showHistory
            ? <ImportHistory onOpen={openJob} />
            : <>
              <div className={`${styles.panelHeading} ${importStyles.heading}`}>
                <div className={styles.stack}>
                  <Text as='h3' className={styles.panelTitle} ref={title} tabIndex={-1} weight='bold'><span className={styles.visuallyHidden}>Paso {step + 1} de {STEPS.length}: </span>{active.title}</Text>
                  <Text className={importStyles.panelDescription} color='gray-dark' size='sm'>{active.description}</Text>
                </div>
              </div>
              <div aria-live='polite' role='status'>{notice && !reviewing && <div className={styles.notice}><Text size='sm'>{notice}</Text></div>}</div>
              {step === 0 && (
                <UploadStep
                  alreadyUploaded={alreadyUploaded} canUpload={canEdit} fileError={fileError} mapping={mapping} parsed={parsed} phase={draft.phase} progress={draft.progress} reading={reading} uploadError={draft.error} uploadedName={session.fileName}
                  onCancelUpload={draft.cancel} onFile={file => { void selectFile(file) }} onMappingChange={changeMapping} onRemove={removeFile} onSubmit={() => { void submitFile() }}
                />
              )}
              {step > 0 && !job && (errorMessage
                ? <div className={styles.alert} role='alert'><Text>{errorMessage}</Text> <Button neutral type='button' onClick={() => { void refetch().catch(() => undefined) }}>Reintentar</Button></div>
                : <Text role='status'>Cargando la importación…</Text>)}
              {step === REVIEW && job && !job.summary && (
                <div className={styles.blocker}>
                  <Text role='status'>{validating ? 'Revisando los proveedores…' : 'La carga de este archivo quedó incompleta. Vuelve a cargarlo para revisarlo.'}</Text>
                  <div className={styles.inline}><Button neutral type='button' onClick={removeFile}>Volver a cargar</Button></div>
                </div>
              )}
              {step === REVIEW && job?.summary && <ReviewStep canEdit={canEdit} busy={busy} canUpdate={canOperation('updateThirdParty')} drafts={drafts} job={job} notice={notice} onBack={() => goTo(0)} onNext={() => goTo(PROCESS)} onSettled={clearNotice} />}
              {step === PROCESS && job && <ProcessStep canEdit={canEdit} job={job} key={job.id} onBack={() => goTo(REVIEW)} onClose={onClose} onRestart={() => clear()} />}
            </>}
      </div>
    </section>
  )
}
