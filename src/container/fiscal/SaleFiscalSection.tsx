'use client'

import {
 type FiscalDocument, type FiscalIntent, isFiscalModuleMissing, useFiscalActions, useFiscalSaleState 
} from 'npm-pkg-hook'
import {
 AlertInfo, Button, CollapsibleSection, StatusTag 
} from 'pkg-components'
import { useContext, useState } from 'react'

import { useAccess } from '@/context/AccessContext'
import { Context } from '@/context/Context'

import { DOCUMENT_TYPE_LABEL } from './catalog'
import { CustomerFiscalDialog, type FiscalCustomerSource } from './CustomerFiscalDialog'
import styles from './fiscal.module.css'
import { FiscalDocumentDialog } from './FiscalDocumentDialog'
import { FiscalReasons } from './FiscalReasons'
import { isGenericClient } from './partyForm'
import {
 documentStatus, fiscalMoney, intentStatus, resultTone 
} from './presentation'

const isNote = (document: FiscalDocument): boolean => document.docType === 'CREDIT_NOTE' || document.docType === 'POS_ADJUSTMENT'

/**
 * Estado ante la DIAN de una venta y de sus devoluciones. Va aparte del estado del pedido y del pago: un documento
 * rechazado no anula la venta, y una venta pagada puede no tener documento todavía.
 */
export const SaleFiscalSection = ({ reference, client }: { reference: string, client?: FiscalCustomerSource | null }) => {
  const { canOperation, isOwner } = useAccess()
  const { sendNotification } = useContext(Context)
  const allowed = canOperation('fiscalSaleState', 'QUERY')
  const { state, error, loading, refetch } = useFiscalSaleState(reference, { skip: !allowed || !reference }) ?? {}
  const actions = useFiscalActions()
  const [opened, setOpened] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)

  if (!allowed || !reference) {return null}
  if (!state) {
    // Un servidor sin este módulo no conoce la consulta: no hay nada que mostrar ni que reintentar.
    if (!error || loading || isFiscalModuleMissing(error)) {return null}
    return <AlertInfo actions={<Button onClick={() => { refetch().catch(() => undefined) }} type='button'>Reintentar</Button>} message='El pedido no se ve afectado.' role='status' size='sm' title='No se pudo consultar la facturación electrónica' type='warning' />
  }
  const intents = [state.intent, ...state.adjustments].filter((intent): intent is FiscalIntent => intent !== null)
  if (!state.enabled && intents.length === 0) {return null}

  // Las obligaciones ya expedidas se ven por su documento.
  const open = intents.filter(intent => intent.status !== 'ISSUED')
  const needsWork = open.some(intent => intent.status === 'BLOCKED') || state.documents.some(document => document.reissuable)
  const latest = state.documents.find(document => !isNote(document)) ?? state.documents[0]
  const summary = open.some(intent => intent.status === 'BLOCKED') ? 'Necesita corrección' : latest ? documentStatus(latest).label : open[0] ? intentStatus(open[0]).label : 'Sin documento'
  const canEditCustomer = Boolean(client?.cliId) && !isGenericClient(client) && canOperation('setFiscalCustomer')

  const retry = async (intent: FiscalIntent) => {
    const result = await actions.retryIntent(intent.id)
    sendNotification({ title: 'Facturación electrónica', description: result.message, backgroundColor: resultTone(result) })
  }

  return (
    <>
      <CollapsibleSection defaultOpen={needsWork} headingLevel={2} icon='IconInvoice' summary={summary} title='Facturación electrónica'>
        <div className={styles.fields}>
          {intents.length === 0 && <p className={styles.muted}>Esta venta no genera documento electrónico: es anterior a la activación o aún no está cobrada.</p>}
          {state.documents.length > 0 && (
            <ul className={styles.list}>
              {state.documents.map(document => {
                const status = documentStatus(document)
                return (
                  <li className={styles.item} key={document.id}>
                    <span className={styles.itemMain}>
                      <button aria-label={`Ver ${DOCUMENT_TYPE_LABEL[document.docType]} ${document.number}`} className={styles.link} onClick={() => { setOpened(document.id) }} type='button'>{document.number}</button>
                      <span className={styles.muted}>{DOCUMENT_TYPE_LABEL[document.docType]} · {fiscalMoney(document.payable)}</span>
                    </span>
                    <StatusTag label={status.label} size='sm' tone={status.tone} />
                    {document.status !== 'ACCEPTED' && <p className={styles.itemHelp}>{status.help}</p>}
                  </li>
                )
              })}
            </ul>
          )}
          {open.map(intent => {
            const status = intentStatus(intent)
            return (
              <div className={styles.item} key={intent.id}>
                <strong className={styles.itemMain}>{intent.sourceKind === 'SALE' ? 'Documento de la venta' : 'Nota por devolución'}</strong>
                <StatusTag label={status.label} size='sm' tone={status.tone} />
                <p className={styles.itemHelp}>{status.help}</p>
                <FiscalReasons canConfigure={isOwner} reasons={intent.reasons} />
                {intent.status === 'BLOCKED' && canOperation('retryFiscalIntent') && (
                  <div className={styles.toolbar}><Button disabled={actions.busy} onClick={() => { void retry(intent) }} type='button'>{actions.busy ? 'Reintentando…' : 'Reintentar expedición'}</Button></div>
                )}
              </div>
            )
          })}
          {canEditCustomer && <div className={styles.toolbar}><Button onClick={() => { setEditing(true) }} type='button'>Datos fiscales del cliente</Button></div>}
        </div>
      </CollapsibleSection>
      {opened && <FiscalDocumentDialog id={opened} onClose={() => { setOpened(null) }} onReissued={() => { refetch().catch(() => undefined) }} />}
      {editing && client && <CustomerFiscalDialog client={client} onClose={() => { setEditing(false) }} />}
    </>
  )
}
