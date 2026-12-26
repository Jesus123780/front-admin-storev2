'use client'

import Link from 'next/link'
import { type FiscalDocumentStatus, useFiscalAttention, useFiscalStatusCounts } from 'npm-pkg-hook'
import {
 AlertInfo, Button, SegmentedControl, useDateFormatter 
} from 'pkg-components'
import { useState } from 'react'

import { useAccess } from '@/context/AccessContext'

import { FISCAL_SETTINGS_PATH } from '../../fiscal/catalog'
import shared from '../../fiscal/fiscal.module.css'
import { FiscalDocumentDialog } from '../../fiscal/FiscalDocumentDialog'
import { FiscalUnavailableNotice } from '../../fiscal/FiscalUnavailableNotice'
import { DocumentsList } from './DocumentsList'
import { IntentsList } from './IntentsList'
import { PeriodSummary } from './PeriodSummary'
import styles from './styles.module.css'

type Tab = 'BLOCKED' | 'REJECTED' | 'UNSENT' | 'UNCERTAIN' | 'PENDING' | 'ALL' | 'SUMMARY'

const HELP: Readonly<Record<Tab, string>> = {
  BLOCKED: 'Ventas y devoluciones que no pudieron expedir documento. No se usó ningún número. Si el motivo es un dato que falta, corrígelo y reintenta. Una venta sin impuestos guardados o con un producto sin clasificar no se arregla editándola: consulta con tu contador cómo documentarla.',
  REJECTED: 'La DIAN no los aceptó y su número no se reutiliza. Ábrelos para ver el motivo y expedir otro. Los ya reemplazados se conservan aquí.',
  UNSENT: 'Ya tienen número y firma, pero no han llegado a la DIAN. El sistema reintenta solo; si el motivo es una credencial o el certificado, corrígelo en la configuración. La cuenta incluye los que llevan más de una hora.',
  UNCERTAIN: 'Se enviaron y falta la respuesta definitiva. El sistema consulta solo; no hace falta hacer nada salvo que el estado indique un conflicto.',
  PENDING: 'Se expiden automáticamente. Si algo las detiene, se indica el motivo.',
  ALL: 'Todos los documentos expedidos, del más reciente al más antiguo.',
  SUMMARY: 'Cantidad y valor de lo expedido en un período.'
}
const DOCUMENT_TABS: Readonly<Partial<Record<Tab, FiscalDocumentStatus | null>>> = { REJECTED: 'REJECTED', UNSENT: 'READY', UNCERTAIN: 'UNCERTAIN', ALL: null }

/** Bandeja de documentos electrónicos: primero lo que alguien debe atender. */
const FiscalDocumentsPage = () => {
  const { canOperation, isOwner, ready } = useAccess()
  const allowed = canOperation('fiscalDocuments', 'QUERY')
  const attention = useFiscalAttention({ skip: !allowed })
  const { formatDateTime } = useDateFormatter()
  const { counts, totalOf, error, refetch } = useFiscalStatusCounts({ skip: !allowed })
  const [tab, setTab] = useState<Tab>('BLOCKED')
  const [opened, setOpened] = useState<string | null>(null)

  if (!ready) {return <main aria-busy='true' className={styles.page} />}
  if (!allowed) {return <main className={styles.page}><AlertInfo message='Tu rol no permite consultar los documentos electrónicos.' role='status' type='info' /></main>}

  const refreshCounts = () => { refetch().catch(() => undefined) }
  // Sin respuesta no hay cifra: un 0 diría que no hay nada por corregir.
  const count = (status: string): number | null => counts ? totalOf(status) : null
  const undelivered = count('DELIVERY_FAILED') ?? 0
  const documentStatus = DOCUMENT_TABS[tab]

  return (
    <main className={styles.page}>
      <FiscalUnavailableNotice />
      <div className={styles.top}>
        <SegmentedControl<Tab>
          ariaLabel='Documentos electrónicos'
          onChange={value => { setTab(value); refreshCounts() }}
          options={[
            { value: 'BLOCKED', label: 'Por corregir', count: count('INTENT_BLOCKED') },
            { value: 'REJECTED', label: 'Rechazados', count: count('DOCUMENT_REJECTED') },
            { value: 'UNSENT', label: 'Sin enviar', count: count('DOCUMENT_UNSENT') },
            { value: 'UNCERTAIN', label: 'Sin respuesta', count: count('DOCUMENT_UNCERTAIN') },
            { value: 'PENDING', label: 'En espera', count: count('INTENT_PENDING') },
            { value: 'ALL', label: 'Todos' },
            { value: 'SUMMARY', label: 'Resumen' }
          ]}
          value={tab}
          variant='chips'
        />
        {isOwner && <Link className={shared.link} href={FISCAL_SETTINGS_PATH}>Configuración</Link>}
      </div>
      {error && !counts && <AlertInfo actions={<Button onClick={refreshCounts} type='button'>Reintentar</Button>} message='No se pudieron consultar los totales por estado.' role='status' size='sm' type='warning' />}
      {attention && attention.alerts.length > 0 && (
        <AlertInfo message={attention.alerts.map(alert => alert.message).join(' ')} role='status' size='sm' title='Revisa la numeración o el certificado' type='warning' />
      )}
      {attention && attention.unsent > 0 && attention.unsentSince && (
        <AlertInfo
          message={attention.unsentReason ?? 'El sistema sigue reintentando.'} role='status' size='sm'
          title={`Hay documentos sin enviar a la DIAN desde el ${formatDateTime(attention.unsentSince)}`} type='warning'
        />
      )}
      {undelivered > 0 && (
        <AlertInfo
          message='Ábrelos en «Todos» para ver el motivo. Si no se sabe si el correo salió, confírmalo con el cliente antes de reenviarlo.' role='status' size='sm'
          title={undelivered === 1 ? '1 documento sin entrega confirmada al cliente' : `${undelivered} documentos sin entrega confirmada al cliente`} type='warning'
        />
      )}
      <p className={styles.meta}>{HELP[tab]}</p>
      {(tab === 'BLOCKED' || tab === 'PENDING') && <IntentsList key={tab} onChanged={refreshCounts} status={tab} />}
      {documentStatus !== undefined && <DocumentsList key={tab} onOpen={setOpened} status={documentStatus} />}
      {tab === 'SUMMARY' && <PeriodSummary />}
      {opened && <FiscalDocumentDialog id={opened} onClose={() => { setOpened(null) }} onReissued={refreshCounts} />}
    </main>
  )
}

export default FiscalDocumentsPage
