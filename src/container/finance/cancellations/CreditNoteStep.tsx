'use client'

import Link from 'next/link'
import { isFiscalModuleMissing, useFiscalSaleState } from 'npm-pkg-hook'
import {
 AlertInfo, Button, CollapsibleSection, InputHooks, StatusTag 
} from 'pkg-components'
import { useState } from 'react'

import { useAccess } from '../../../context/AccessContext'
import { FiscalReasons } from '../../fiscal/FiscalReasons'
import { documentStatus, intentStatus } from '../../fiscal/presentation'
import { formatMinor } from '../refunds/refundMoney'
import styles from '../refunds/Refunds.module.css'
import { dateInputToIso } from './cancellationFlow'
import local from './CancellationsPage.module.css'
import { FollowUpDateField } from './FollowUpDateField'

const REFERENCE_MAX = 200

export interface CreditNoteStepProps {
  /** Devolución de esta cancelación; null si el servidor no la entregó. */
  refundId: string | null
  saleReference: string
  /** Importe devuelto al cliente (unidades menores); null si el servidor no lo entregó. */
  refundedMinor: string | null
  canApprove: boolean
  locked: boolean
  onRegister: (input: { documentReference: string, issuedAt: string }) => void | Promise<void>
}

/**
 * Último paso de una cancelación con dinero devuelto. Si la venta se facturó desde el sistema, la nota se expide sola y
 * el paso se cierra al validarla la DIAN. Si no, se guarda el número de la nota emitida en otro facturador. Sin saber
 * cuál de los dos casos es no hay formulario: la venta podría terminar con dos notas.
 */
export function CreditNoteStep (props: CreditNoteStepProps) {
  const { canOperation } = useAccess()
  const allowed = canOperation('fiscalSaleState', 'QUERY')
  const { state, loading, error, refetch } = useFiscalSaleState(props.saleReference, { skip: !allowed })
  if (!allowed) {
    return <p className={local.lead} role='status'>El dinero ya se devolvió. Falta corregir la factura de la venta, y tu rol no permite consultar si la nota se expide sola. Pide a alguien con acceso a la facturación electrónica que complete este paso.</p>
  }
  // Un servidor sin el módulo no factura nada: la nota se emite fuera, como siempre.
  if (isFiscalModuleMissing(error)) {return <ManualCreditNote {...props} origin='ELSEWHERE' />}
  // Una nota de pruebas no corrige nada. La decisión es de esta devolución: otra de la misma venta puede tener ya su nota.
  const intents = state?.adjustments.filter(item => item.environment === 'PRODUCTION') ?? []
  const intent = props.refundId === null ? undefined : intents.find(item => item.sourceId === props.refundId)
  const automatic = intent && intent.status !== 'SKIPPED' && !intent.manualNoteAllowed ? intent : null
  // Lo guardado en caché puede ser anterior a la factura: sin la respuesta actual no se ofrece el formulario.
  if (loading && !automatic) {return <p className={local.lead} role='status'>Consultando la facturación electrónica…</p>}
  if (state && automatic) {return <AutomaticCreditNote documents={state.documents} intent={automatic} saleReference={props.saleReference} />}
  const retry = <Button onClick={() => { refetch().catch(() => undefined) }} type='button'>Reintentar</Button>
  if (error || !state) {
    return <AlertInfo actions={retry} message='Sin ese dato no se puede registrar la nota crédito: podría quedar duplicada.' role='alert' title='No se pudo consultar si la venta se facturó desde aquí' type='error' />
  }
  const origin = saleOrigin(state.documents)
  if (props.refundId === null && (origin !== 'ELSEWHERE' || intents.length > 0)) {
    return <AlertInfo actions={retry} message='La venta tiene documentos electrónicos y no se sabe si su nota se expide sola. Revisa el estado en la venta antes de registrar una.' role='alert' title='No se pudo identificar la devolución' type='error' />
  }
  // El servidor rechaza el registro si la nota la expide el sistema: se relee para mostrar ese estado.
  const register: CreditNoteStepProps['onRegister'] = async input => {
    await props.onRegister(input)
    await refetch().catch(() => undefined)
  }
  return <ManualCreditNote {...props} onRegister={register} origin={origin !== 'REJECTED' && intent?.manualNoteAllowed ? 'RELEASED' : origin} />
}

type SaleState = NonNullable<ReturnType<typeof useFiscalSaleState>['state']>

/**
 * Por qué se registra a mano: ELSEWHERE, la venta no se facturó desde aquí; BILLED, sí, pero sin nota pendiente;
 * RELEASED, el sistema no va a expedir la nota; REJECTED, la DIAN rechazó la factura.
 */
type ManualOrigin = 'ELSEWHERE' | 'BILLED' | 'RELEASED' | 'REJECTED'

const saleOrigin = (documents: SaleState['documents']): ManualOrigin => {
  const own = documents.filter(document => document.environment === 'PRODUCTION' && (document.docType === 'INVOICE' || document.docType === 'POS'))
  if (own.some(document => document.status !== 'REJECTED')) {return 'BILLED'}
  return own.length > 0 ? 'REJECTED' : 'ELSEWHERE'
}

const MANUAL_HELP: Readonly<Record<ManualOrigin, string>> = {
  ELSEWHERE: 'La nota crédito es el documento que anula o corrige una factura ya emitida. Emítela en tu facturador electrónico y registra aquí su número: esta venta no se facturó desde aquí, así que el sistema no la emite ni la envía a la DIAN.',
  BILLED: 'La nota crédito es el documento que anula o corrige una factura ya emitida. Esta venta sí se facturó desde aquí, pero el sistema no tiene pendiente su nota. Antes de registrar un número, confirma en el portal de la DIAN que la factura tenga esa nota: así no quedan dos.',
  RELEASED: 'El sistema no va a expedir esta nota. Revisa primero en la venta si puedes corregir la causa. Si ya la emitiste en otro facturador, registra aquí su número: con eso la nota queda cerrada y el sistema no expedirá otra por esta devolución.',
  REJECTED: 'La DIAN rechazó la factura de esta venta: una factura rechazada no es válida ni admite nota crédito. Revisa primero la venta. Registra un número solo si la facturaste en otro facturador y esa factura ya tiene su nota.'
}

/** Nota que expide el sistema: solo informa su estado; no hay número que escribir. */
function AutomaticCreditNote ({ saleReference, intent, documents }: { saleReference: string, intent: SaleState['adjustments'][number], documents: SaleState['documents'] }) {
  const { isOwner } = useAccess()
  const status = intentStatus(intent)
  // Los documentos no dicen de qué devolución son: solo se listan cuando la nota de esta ya se expidió.
  const notes = intent.status === 'ISSUED'
    ? documents.filter(document => document.environment === 'PRODUCTION' && (document.docType === 'CREDIT_NOTE' || document.docType === 'POS_ADJUSTMENT'))
    : []
  return <div className={local.creditNote}>
    <p className={local.lead}>El dinero ya se devolvió. La nota se expide sola y este paso se cierra cuando la DIAN la valida.</p>
    {notes.length > 1 && <p className={styles.help}>Notas de todas las devoluciones de esta venta:</p>}
    <ul className={styles.stack}>
      {notes.length === 0 && <li><StatusTag label={status.label} size='sm' tone={status.tone} /> <span className={styles.help}>{status.help}</span><FiscalReasons canConfigure={isOwner} reasons={intent.reasons} /></li>}
      {notes.map(note => {
        const view = documentStatus(note)
        return <li key={note.id}><strong>{note.number}</strong> <StatusTag label={view.label} size='sm' tone={view.tone} /> <span className={styles.help}>{view.help}</span></li>
      })}
    </ul>
    <p className={styles.help}>Para corregir un rechazo o reintentar, <Link href={`/orders/${encodeURIComponent(saleReference)}`}>abre la venta</Link>.</p>
  </div>
}

function ManualCreditNote ({ saleReference, refundedMinor, canApprove, locked, origin, onRegister }: CreditNoteStepProps & { origin: ManualOrigin }) {
  const [reference, setReference] = useState('')
  const [issuedDate, setIssuedDate] = useState('')
  const issuedAt = dateInputToIso(issuedDate)
  const documentReference = reference.trim()

  return <div className={local.creditNote}>
    <p className={local.lead}>El dinero ya se devolvió. Falta corregir la factura de la venta.</p>
    <p className={styles.help}>{MANUAL_HELP[origin]}</p>
    {(origin === 'RELEASED' || origin === 'REJECTED') && <p className={styles.help}><Link href={`/orders/${encodeURIComponent(saleReference)}`}>Abrir la venta para corregirla</Link></p>}
    <dl className={local.facts}>
      <div><dt>Venta que corrige</dt><dd>{saleReference}</dd></div>
      {refundedMinor !== null && <div><dt>Valor devuelto al cliente</dt><dd>{formatMinor(refundedMinor)}</dd></div>}
    </dl>

    {origin === 'ELSEWHERE' && <CollapsibleSection title='¿Por qué la necesito y cómo la hago?' density='compact' headingLevel={3}>
      <div className={local.guide}>
        <p><strong>Por qué.</strong> Al devolver el dinero se corrigió la caja, pero la factura sigue mostrando una venta completa. La nota crédito la corrige.</p>
        <ol>
          <li>En tu facturador, busca la factura de esta venta y crea una nota crédito.</li>
          <li>Copia el prefijo y el número que te asigne, por ejemplo NC-125.</li>
          <li>Escríbelos aquí con la fecha en que la emitiste.</li>
        </ol>
        <p><strong>Si entregaste un tiquete POS electrónico,</strong> el documento se llama nota de ajuste. Registra aquí su número.</p>
        <p><strong>Si no emitiste ningún documento electrónico,</strong> no inventes un número: consulta con tu contador. Este paso puede quedar pendiente y no te impide vender ni cerrar la caja.</p>
      </div>
    </CollapsibleSection>}

    {canApprove
      ? <>
        <InputHooks title='Número de la nota crédito' name='creditNote' value={reference} disabled={locked} required
          range={{ min: 0, max: REFERENCE_MAX }} placeholder='Por ejemplo: NC-125'
          onChange={event => { setReference(event.target.value.slice(0, REFERENCE_MAX)) }} />
        <FollowUpDateField id='credit-note-issued' label='Fecha de emisión' value={issuedDate} disabled={locked} onChange={setIssuedDate} />
        <p className={styles.help}>Registrarla no mueve dinero ni inventario. Revisa el número: después no se puede cambiar.</p>
        <Button type='button' primary disabled={locked || documentReference === '' || issuedAt === null}
          onClick={() => { if (issuedAt !== null) {void onRegister({ documentReference, issuedAt })} }}>
          Registrar nota crédito
        </Button>
      </>
      : <p className={styles.note}>Un supervisor con permiso de aprobación debe registrar la nota crédito.</p>}
  </div>
}
