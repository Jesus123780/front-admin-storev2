'use client'

import {
 type FiscalDocumentDetail, type FiscalPackage, type FiscalResult 
} from 'npm-pkg-hook'
import {
 AlertInfo, Button, CollapsibleSection, InputHooks, StatusTag, useDateFormatter 
} from 'pkg-components'
import { useId, useState } from 'react'

import styles from './fiscal.module.css'
import { deliveryStatus, resultTone } from './presentation'
import { downloadFile } from './printNode'

interface FiscalDeliverySectionProps {
  document: Pick<FiscalDocumentDetail, 'id' | 'environment' | 'status' | 'versionUnconfirmed' | 'deliveries'>
  /** Correo con que se expidió el documento; null si el rol no puede verlo. */
  customerEmail: string | null
  busy: boolean
  canSend: boolean
  /** Consultar el archivo y los datos del cliente. Sin él solo se envía al correo registrado. */
  canDownload: boolean
  loadPackage: () => Promise<FiscalPackage | null>
  onSend: (email?: string) => Promise<FiscalResult>
}

/** Entrega al cliente del archivo legal: el documento junto con la validación de la DIAN. Existe una vez validado o, en contingencia, desde que se expide. */
export const FiscalDeliverySection = ({ document: current, customerEmail, busy, canSend, canDownload, loadPackage, onSend }: FiscalDeliverySectionProps) => {
  const id = useId()
  const { formatDateTime } = useDateFormatter()
  const [email, setEmail] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string, tone: 'error' | 'success' | 'warning' } | null>(null)
  const [downloading, setDownloading] = useState(false)
  // El correo del documento puede llegar después: solo se deja de seguir cuando alguien escribe otro.
  const recipient = (email ?? customerEmail ?? '').trim()
  const pending = current.deliveries.some(item => item.status === 'SENDING')

  const send = async () => {
    if (busy || (canDownload && !recipient)) {return}
    setNotice(null)
    const result = await (canDownload ? onSend(recipient) : onSend())
    setNotice({ text: result.message, tone: resultTone(result) })
  }
  const download = async () => {
    if (downloading) {return}
    setDownloading(true)
    setNotice(null)
    try {
      const file = await loadPackage()
      if (file) {downloadFile(Uint8Array.from(atob(file.content), character => character.charCodeAt(0)), file.fileName, 'application/zip')}
    } catch (error) {
      const reason = (error as { graphQLErrors?: Array<{ message: string }> }).graphQLErrors?.[0]?.message
      setNotice({ text: reason ?? 'No se pudo descargar el archivo. Revisa la conexión e intenta de nuevo.', tone: 'error' })
    } finally {
      setDownloading(false)
    }
  }

  return (
    <CollapsibleSection defaultOpen density='compact' headingLevel={3} summary={current.deliveries.some(item => item.status === 'SENT') ? 'Enviado' : 'Sin enviar'} title='Entrega al cliente'>
      <div className={styles.fields}>
        <p className={styles.muted}>
          {current.status === 'ACCEPTED'
            ? 'El archivo lleva el documento y la validación de la DIAN: es lo que el cliente necesita para su contabilidad.'
            : 'Factura en contingencia: el archivo lleva el documento, aún sin la validación de la DIAN.'}
        </p>
        {current.versionUnconfirmed && (
          <AlertInfo message='La DIAN lo validó, pero no se sabe si tiene la versión normal (01) o la de contingencia (04). Confírmala con el código único en el portal de la DIAN antes de enviarlo o descargarlo.' role='status' size='sm' title='Versión sin confirmar' type='warning' />
        )}
        {canSend && canDownload && (
          <form className={styles.delivery} noValidate onSubmit={event => { event.preventDefault(); void send() }}>
            <InputHooks density='compact' disabled={busy} email id={`${id}-email`} name={`${id}-email`} onChange={event => { setEmail(event.target.value) }} title='Correo del cliente' value={email ?? customerEmail ?? ''} />
            <Button disabled={busy || !recipient} primary type='submit'>{busy ? 'Enviando…' : 'Enviar al cliente'}</Button>
          </form>
        )}
        {canSend && !canDownload && (
          <div className={styles.toolbar}><Button disabled={busy} onClick={() => { void send() }} primary type='button'>{busy ? 'Enviando…' : 'Enviar al correo del cliente'}</Button></div>
        )}
        {canSend && canDownload && current.environment === 'TEST' && <p className={styles.muted}>Es un documento de pruebas: solo se puede enviar al correo del comercio, el de sus datos fiscales.</p>}
        {canDownload && <div className={styles.toolbar}><Button disabled={downloading} onClick={() => { void download() }} type='button'>{downloading ? 'Descargando…' : 'Descargar para el cliente'}</Button></div>}
        {pending && !busy && <AlertInfo message={deliveryStatus('SENDING').help} role='status' size='sm' type='warning' />}
        {notice && <AlertInfo message={notice.text} role={notice.tone === 'error' ? 'alert' : 'status'} size='sm' type={notice.tone === 'success' ? 'info' : notice.tone} />}
        {current.deliveries.length > 0 && (
          <ol className={styles.attempts}>
            {current.deliveries.map(item => {
              const status = deliveryStatus(item.status)
              return (
                <li key={item.id}>
                  <span>{item.recipient || 'Cliente sin correo'} · {formatDateTime(item.createdAt)}{item.source === 'AUTO' ? ' · automático' : ''}</span>
                  <StatusTag label={status.label} size='sm' tone={status.tone} />
                  {item.message && <span className={styles.muted}>{item.message}</span>}
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </CollapsibleSection>
  )
}
