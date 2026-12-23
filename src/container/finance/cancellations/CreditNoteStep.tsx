'use client'

import {
 Button, CollapsibleSection, InputHooks 
} from 'pkg-components'
import { useState } from 'react'

import { formatMinor } from '../refunds/refundMoney'
import styles from '../refunds/Refunds.module.css'
import { dateInputToIso } from './cancellationFlow'
import local from './CancellationsPage.module.css'
import { FollowUpDateField } from './FollowUpDateField'

const REFERENCE_MAX = 200

export interface CreditNoteStepProps {
  saleReference: string
  /** Importe devuelto al cliente (unidades menores); null si el servidor no lo entregó. */
  refundedMinor: string | null
  canApprove: boolean
  locked: boolean
  onRegister: (input: { documentReference: string, issuedAt: string }) => void
}

/**
 * Último paso de una cancelación con dinero devuelto. La app no emite documentos fiscales: aquí solo se
 * guarda el número de la nota que el comercio emitió en su facturador.
 */
export function CreditNoteStep ({ saleReference, refundedMinor, canApprove, locked, onRegister }: CreditNoteStepProps) {
  const [reference, setReference] = useState('')
  const [issuedDate, setIssuedDate] = useState('')
  const issuedAt = dateInputToIso(issuedDate)
  const documentReference = reference.trim()

  return <div className={local.creditNote}>
    <p className={local.lead}>El dinero ya se devolvió. Falta corregir la factura de la venta.</p>
    <p className={styles.help}>
      La nota crédito es el documento que anula o corrige una factura ya emitida. Emítela en tu facturador electrónico y
      registra aquí su número: esta aplicación no la emite ni la envía a la DIAN.
    </p>
    <dl className={local.facts}>
      <div><dt>Venta que corrige</dt><dd>{saleReference}</dd></div>
      {refundedMinor !== null && <div><dt>Valor devuelto al cliente</dt><dd>{formatMinor(refundedMinor)}</dd></div>}
    </dl>

    <CollapsibleSection title='¿Por qué la necesito y cómo la hago?' density='compact' headingLevel={3}>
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
    </CollapsibleSection>

    {canApprove
      ? <>
        <InputHooks title='Número de la nota crédito' name='creditNote' value={reference} disabled={locked} required
          range={{ min: 0, max: REFERENCE_MAX }} placeholder='Por ejemplo: NC-125'
          onChange={event => { setReference(event.target.value.slice(0, REFERENCE_MAX)) }} />
        <FollowUpDateField id='credit-note-issued' label='Fecha de emisión' value={issuedDate} disabled={locked} onChange={setIssuedDate} />
        <p className={styles.help}>Registrarla no mueve dinero ni inventario. Revisa el número: después no se puede cambiar.</p>
        <Button type='button' primary disabled={locked || documentReference === '' || issuedAt === null}
          onClick={() => { if (issuedAt !== null) {onRegister({ documentReference, issuedAt })} }}>
          Registrar nota crédito
        </Button>
      </>
      : <p className={styles.note}>Un supervisor con permiso de aprobación debe registrar la nota crédito.</p>}
  </div>
}
