'use client'

import {
 type FiscalResult, useFiscalActions, useFiscalDocument 
} from 'npm-pkg-hook'
import {
 AlertInfo, Button, CollapsibleSection, CopyToClipboard, Skeleton, StatusTag, useDateFormatter 
} from 'pkg-components'
import {
 useContext, useRef, useState 
} from 'react'

import { useAccess } from '@/context/AccessContext'
import { Context } from '@/context/Context'

import { DOCUMENT_TYPE_LABEL } from './catalog'
import styles from './fiscal.module.css'
import { FiscalDeliverySection } from './FiscalDeliverySection'
import { FiscalDialog } from './FiscalDialog'
import { FiscalRepresentationView } from './FiscalRepresentationView'
import {
 documentStatus, operationLabel, outcomeStatus 
} from './presentation'
import { downloadFile, printNode } from './printNode'

interface FiscalDocumentDialogProps {
  id: string
  onClose: () => void
  /** El documento se sustituyó: la obligación vuelve a expedir con otro número. */
  onReissued?: () => void
}

/** Documento expedido: representación para entregar, envíos a la DIAN y sustitución de uno rechazado. */
export const FiscalDocumentDialog = ({ id, onClose, onReissued }: FiscalDocumentDialogProps) => {
  const { canOperation } = useAccess()
  const { sendNotification } = useContext(Context)
  const { formatDateTime } = useDateFormatter()
  const { document: current, representation, loading, error, refetch, loadXml, loadPackage } = useFiscalDocument(id)
  const actions = useFiscalActions()
  const [confirming, setConfirming] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)
  const sheet = useRef<HTMLElement>(null)

  const status = current ? documentStatus(current) : null
  const download = async () => {
    if (!current || downloading) {return}
    setDownloading(true)
    setFailure(null)
    try {
      const xml = await loadXml()
      if (xml) {downloadFile(xml, `${current.number}.xml`, 'application/xml')} else {setFailure('El documento no tiene XML guardado.')}
    } catch {
      setFailure('No se pudo descargar el XML. Revisa la conexión e intenta de nuevo.')
    } finally {
      setDownloading(false)
    }
  }
  const reissue = async () => {
    const result: FiscalResult = await actions.reissueDocument(id)
    if (!result.success) { setFailure(result.message); return }
    sendNotification({ title: 'Facturación electrónica', description: result.message, backgroundColor: 'success' })
    setConfirming(false)
    onReissued?.()
    onClose()
  }

  if (confirming && current) {
    return (
      <FiscalDialog busy={actions.busy} cancelLabel='Volver' confirmDisabled={!current.reissuable} confirmLabel='Expedir otro' error={failure} onClose={() => { setConfirming(false); setFailure(null) }} onConfirm={() => { void reissue() }} show title={`Reemplazar ${current.number}`}>
        <p>Se expedirá otro documento de la misma venta con <strong>un número nuevo</strong>. {current.number} queda registrado como no válido y su número no se reutiliza.</p>
        <p>Corrige antes la causa del rechazo: de lo contrario el nuevo documento también se rechazará.</p>
        {current.messages.length > 0 && <ul className={styles.reasons}>{current.messages.map((message, index) => <li key={`${index}-${message}`}>{message}</li>)}</ul>}
      </FiscalDialog>
    )
  }

  return (
    <FiscalDialog error={current ? failure : null} onClose={onClose} show title={current ? `${DOCUMENT_TYPE_LABEL[current.docType]} ${current.number}` : 'Documento electrónico'} wide>
      {!current && (error && !loading
        ? <AlertInfo actions={<Button onClick={() => { refetch().catch(() => undefined) }} type='button'>Reintentar</Button>} message='Revisa la conexión con el servidor.' role='alert' title='No se pudo cargar el documento' type='error' />
        : loading ? <div aria-label='Cargando el documento' role='status'><Skeleton height={80} numberObject={3} /></div> : <p role='status'>El documento no existe o no pertenece a este comercio.</p>)}
      {current && status && (
        <>
          <div className={styles.summary}>
            <StatusTag label={status.label} tone={status.tone} />
            <p className={styles.muted}>{status.help}</p>
          </div>
          {current.messages.length > 0 && (
            <div>
              <p className={styles.label}>Respuesta de la DIAN</p>
              <ul className={styles.reasons}>{current.messages.map((message, index) => <li key={`${index}-${message}`}>{message}</li>)}</ul>
            </div>
          )}
          <div className={styles.toolbar}>
            <Button disabled={!representation} onClick={() => { if (sheet.current) {printNode(sheet.current, current.number)} }} type='button'>Imprimir o guardar PDF</Button>
            {canOperation('fiscalDocumentXml', 'QUERY') && <Button disabled={downloading} onClick={() => { void download() }} type='button'>{downloading ? 'Descargando…' : 'Descargar XML'}</Button>}
            {current.reissuable && canOperation('reissueFiscalDocument') && <Button onClick={() => { setFailure(null); setConfirming(true) }} primary type='button'>Expedir otro documento</Button>}
          </div>
          {!representation && !loading && (
            <AlertInfo actions={<Button onClick={() => { refetch().catch(() => undefined) }} type='button'>Reintentar</Button>} message='Los demás datos del documento sí están disponibles.' role='alert' size='sm' title='No se pudo cargar la representación para imprimir' type='error' />
          )}
          {representation && <div className={styles.paper}><FiscalRepresentationView document={representation} innerRef={sheet} /></div>}
          {current.deliverable && (
            <FiscalDeliverySection
              busy={actions.busy} canDownload={canOperation('fiscalDocumentPackage', 'QUERY')} canSend={canOperation('sendFiscalDocument')} customerEmail={representation?.customer.email ?? null}
              document={current} key={current.id} loadPackage={loadPackage} onSend={email => actions.sendDocument(current.id, email)}
            />
          )}
          <CollapsibleSection density='compact' headingLevel={3} summary={String(current.transmissions.length)} title='Envíos a la DIAN'>
            <div className={styles.fields}>
              <div className={styles.muted}>
                Código único: <span className={styles.mono}>{current.code}</span> <CopyToClipboard compact copiedMessage='Copiado' label='Copiar código único' showText={false} text={current.code} />
              </div>
              {current.nextAttemptAt && current.status !== 'ACCEPTED' && current.status !== 'REJECTED' && <p className={styles.muted}>Próximo intento: {formatDateTime(current.nextAttemptAt)}</p>}
              {current.transmissions.length === 0
                ? <p className={styles.muted}>Aún no se ha enviado.</p>
                : (
                  <ol className={styles.attempts}>
                    {current.transmissions.map(item => {
                      const outcome = outcomeStatus(item.outcome)
                      return (
                        <li key={item.id}>
                          <span>{operationLabel(item.operation)} · {formatDateTime(item.startedAt)}</span>
                          <StatusTag label={outcome.label} size='sm' tone={outcome.tone} />
                          {item.messages.length > 0 && <span className={styles.muted}>{item.messages.join(' · ')}</span>}
                        </li>
                      )
                    })}
                  </ol>
                  )}
            </div>
          </CollapsibleSection>
        </>
      )}
    </FiscalDialog>
  )
}
