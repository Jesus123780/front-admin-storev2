'use client'

import Link from 'next/link'
import {
 type FiscalDocument, type FiscalDocumentStatus, type FiscalDocumentType, useFiscalDocuments 
} from 'npm-pkg-hook'
import {
 ContextualEmptyState, CursorPagination, NewSelect, Section, StatusTag, Table, TableCell, type TableTitleColumn, useDateFormatter 
} from 'pkg-components'
import {
 type CSSProperties, useMemo, useState 
} from 'react'

import { DOCUMENT_TYPE_LABEL } from '../../fiscal/catalog'
import shared from '../../fiscal/fiscal.module.css'
import { documentStatus, fiscalMoney } from '../../fiscal/presentation'
import styles from './styles.module.css'

const COLUMNS: TableTitleColumn[] = [
  { id: 'number', key: 'number', name: 'Documento', width: '1.4fr', minWidth: 180 },
  { id: 'reference', key: 'reference', name: 'Venta', width: '1fr', minWidth: 120 },
  { id: 'issuedAt', key: 'issuedAt', name: 'Expedición', width: '1fr', minWidth: 150 },
  { id: 'payable', key: 'payable', name: 'Total', width: '.8fr', minWidth: 110, justify: 'flex-end' },
  { id: 'status', key: 'status', name: 'Estado', width: '1.2fr', minWidth: 170 }
]

type TypeOption = { value: FiscalDocumentType | 'ALL', label: string } & Record<string, unknown>
const TYPES: TypeOption[] = [{ value: 'ALL', label: 'Todos los tipos' }, ...(['POS', 'INVOICE', 'POS_ADJUSTMENT', 'CREDIT_NOTE'] as const).map(value => ({ value, label: DOCUMENT_TYPE_LABEL[value] }))]

const EMPTY: Readonly<Partial<Record<FiscalDocumentStatus | 'ALL', { title: string, description: string }>>> = {
  REJECTED: { title: 'Sin rechazos', description: 'La DIAN no ha rechazado documentos.' },
  READY: { title: 'Nada sin enviar', description: 'Todo lo expedido ya se envió a la DIAN.' },
  UNCERTAIN: { title: 'Todo tiene respuesta', description: 'No hay documentos esperando confirmación de la DIAN.' },
  ALL: { title: 'Aún no hay documentos', description: 'Aparecen aquí al expedirse, de forma automática, con cada venta.' }
}

/** Documentos expedidos, del más reciente al más antiguo. En pantallas angostas cada fila es una tarjeta. */
export const DocumentsList = ({ status, onOpen }: { status: FiscalDocumentStatus | null, onOpen: (id: string) => void }) => {
  const { formatDateTime } = useDateFormatter()
  const [docType, setDocType] = useState<FiscalDocumentType | null>(null)
  const list = useFiscalDocuments({ status, docType })
  const rows = useMemo(() => [...list.items], [list.items])
  const empty = EMPTY[status ?? 'ALL']

  const openButton = (document: FiscalDocument) => (
    <button aria-label={`Ver ${DOCUMENT_TYPE_LABEL[document.docType]} ${document.number}`} className={shared.link} onClick={() => { onOpen(document.id) }} type='button'>{document.number}</button>
  )
  const tag = (document: FiscalDocument) => {
    const view = documentStatus(document)
    const message = document.messages[document.messages.length - 1]
    const waiting = document.status !== 'ACCEPTED' && document.status !== 'REJECTED'
    return (
      <span className={styles.cellStack}>
        <StatusTag label={view.label} size='sm' tone={view.tone} />
        {document.status !== 'ACCEPTED' && message && <span className={styles.meta}>{message}</span>}
        {waiting && document.nextAttemptAt && <span className={styles.meta}>Próximo intento: {formatDateTime(document.nextAttemptAt)}</span>}
      </span>
    )
  }

  return (
    <div aria-busy={list.refreshing} className={styles.stack}>
      <div className={styles.filter}>
        <NewSelect<TypeOption>
          autoSelectDefault={false} getOptionLabel={option => option.label} getOptionValue={option => option.value} id='fiscal-doc-type' onValueChange={value => { setDocType(!value || value === 'ALL' ? null : value as FiscalDocumentType) }}
          options={TYPES} style={{ '--ns-height': '44px' } as CSSProperties} title='Tipo de documento' value={docType ?? 'ALL'}
        />
      </div>
      {list.error && list.items.length === 0 && !list.loading
        ? <ContextualEmptyState actions={[{ id: 'retry', label: 'Reintentar', onClick: () => { list.refetch().catch(() => undefined) }, variant: 'primary' }]} description='Revisa la conexión con el servidor.' icon='IconWarning' title='No se pudieron cargar los documentos' tone='error' />
        : !list.loading && list.items.length === 0 && !list.hasPrevious
            ? <ContextualEmptyState description={docType ? 'Prueba con otro tipo de documento.' : empty?.description ?? ''} icon='IconInvoice' title={docType ? 'Ningún documento de este tipo' : empty?.title ?? ''} />
            : (
              <>
                <div className={styles.table}>
                  <Table
                    data={rows}
                    enableColumnFormatting={false}
                    loading={list.loading}
                    renderBody={(data: FiscalDocument[], titles: TableTitleColumn[]) => data.map((document, row) => (
                      <Section columnWidth={titles} key={document.id}>
                        <TableCell col={0} row={row}><span className={styles.cellStack}>{openButton(document)}<span className={styles.meta}>{DOCUMENT_TYPE_LABEL[document.docType]}</span></span></TableCell>
                        <TableCell col={1} row={row}><Link className={shared.link} href={`/orders/${encodeURIComponent(document.reference)}`}>{document.reference}</Link></TableCell>
                        <TableCell col={2} row={row}><span className={styles.num}>{formatDateTime(document.issuedAt)}</span></TableCell>
                        <TableCell col={3} row={row}><span className={`${styles.num} ${styles.amount}`}>{fiscalMoney(document.payable)}</span></TableCell>
                        <TableCell col={4} row={row}>{tag(document)}</TableCell>
                      </Section>
                    ))}
                    titles={COLUMNS}
                  />
                </div>
                <ul className={`${styles.cards} ${styles.mobile}`}>
                  {list.items.map(document => (
                    <li className={styles.card} key={document.id}>
                      <div className={styles.cardHead}>
                        <span className={styles.cellStack}>{openButton(document)}<span className={styles.meta}>{DOCUMENT_TYPE_LABEL[document.docType]}</span></span>
                        <strong className={styles.num}>{fiscalMoney(document.payable)}</strong>
                      </div>
                      <div className={styles.cardHead}><span className={styles.meta}>{document.reference} · {formatDateTime(document.issuedAt)}</span>{tag(document)}</div>
                    </li>
                  ))}
                </ul>
                {(list.hasPrevious || list.hasNext) && (
                  <CursorPagination hasNext={list.hasNext} hasPrevious={list.hasPrevious} label={`Página ${list.page}`} loading={list.refreshing} onNext={list.next} onPrevious={list.previous} />
                )}
              </>
              )}
    </div>
  )
}
