'use client'

import { useMutation } from '@apollo/client'
import { getDateFormatter } from 'npm-pkg-hook'
import {
  AlertInfo, Button, CheckboxCube, OptionCards
} from 'pkg-components'
import {
 useEffect, useRef, useState 
} from 'react'

import styles from './FiscalSetup.module.css'
import {
  type BuyerDocument, type BuyerDocumentMode, DECLARE_BUYER_DOCUMENT, FISCAL_SETUP_ID
} from './useFiscalSetup'

export type TaxDecision = 'YES' | 'NO'

export interface FiscalSetupCardProps {
  /** Régimen declarado en el perfil legal, en palabras. */
  regimeText: string
  /** `null`: sin definir. */
  taxDecision: TaxDecision | null
  /** Responsable de IVA o de INC. */
  decisionRequired: boolean
  /** Sin definirlo no puede hacer su primera venta; si ya vende, solo se advierte. */
  blocksSales: boolean
  saving: boolean
  onTaxDecision: (decision: TaxDecision) => void
  buyerDocument: BuyerDocument | null
  loadFailed: boolean
  onDeclared: () => void
}

const TAX_OPTIONS = [
  { value: 'YES' as const, title: 'Sí, cobro impuestos', description: 'Las ventas calculan el IVA o INC de cada producto.' },
  { value: 'NO' as const, title: 'No cobro impuestos', description: 'Las ventas se registran sin IVA ni INC.' }
]
const DOCUMENT_OPTIONS = [
  { value: 'EXTERNAL_SYSTEM' as const, title: 'Facturo con otro sistema', description: 'Expides cada documento allí; te lo recordamos al cerrar la venta.' },
  { value: 'NOT_OBLIGED' as const, title: 'No estoy obligado a facturar', description: 'Lo confirmé con mi contador.' }
]

/** Impuestos y documento al comprador: dos respuestas del propietario. No evalúa si el comercio cumple. */
export const FiscalSetupCard = ({
  regimeText, taxDecision, decisionRequired, blocksSales, saving, onTaxDecision, buyerDocument, loadFailed, onDeclared
}: FiscalSetupCardProps) => {
  const cardRef = useRef<HTMLElement | null>(null)
  const [draft, setDraft] = useState<BuyerDocumentMode | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [declare, { loading: declaring }] = useMutation<{ declareBuyerDocument: { success: boolean, message: string } }>(DECLARE_BUYER_DOCUMENT)

  // Enlace desde la configuración inicial y el cobro: la tarjeta aparece cuando los ajustes terminan de cargar.
  useEffect(() => {
    if (window.location.hash === `#${FISCAL_SETUP_ID}`) {cardRef.current?.scrollIntoView({ block: 'start' })}
  }, [])

  const mode = draft ?? buyerDocument?.mode ?? null
  const warning = mode === 'NOT_OBLIGED' ? buyerDocument?.notObligedWarning ?? null : null
  const unchanged = mode === buyerDocument?.mode && !buyerDocument?.needsReview
  const save = async () => {
    if (mode === null) {return}
    setFailure(null)
    const response = await declare({ variables: { mode, acknowledgeWarning: acknowledged } })
      .then(result => result.data?.declareBuyerDocument ?? null)
      .catch(() => null)
    if (!response?.success) {
      setFailure(response?.message ?? 'No se pudo guardar la declaración. Inténtalo de nuevo.')
      return
    }
    setDraft(null)
    setAcknowledged(false)
    onDeclared()
  }

  return (
    <section aria-labelledby={`${FISCAL_SETUP_ID}-title`} className={styles.card} id={FISCAL_SETUP_ID} ref={cardRef}>
      <h2 className={styles.title} id={`${FISCAL_SETUP_ID}-title`}>Impuestos y facturación</h2>
      <div className={styles.block}>
        <p className={styles.hint}>Régimen declarado: {regimeText}</p>
        {decisionRequired && taxDecision === null && (
          <AlertInfo message={blocksSales ? 'Mientras no lo definas, el comercio no puede registrar ventas.' : 'Mientras no lo definas, las ventas se registran sin impuesto.'} role='status' size='sm' title='Falta definir los impuestos' type='warning' />
        )}
        {decisionRequired && taxDecision === 'NO' && (
          <AlertInfo message='El perfil legal dice que el comercio es responsable de IVA o de INC y las ventas se registran sin impuestos. Revísalo con tu contador.' role='status' size='sm' title='Impuestos definidos en «No»' type='warning' />
        )}
        <OptionCards
          disabled={saving}
          hint='La tarifa y la actividad se ajustan en la sección Impuestos de esta página.'
          label='¿Tus ventas cobran impuestos?'
          options={TAX_OPTIONS}
          value={taxDecision}
          onChange={decision => { if (decision !== taxDecision) {onTaxDecision(decision)} }}
        />
      </div>
      <div className={styles.block}>
        {loadFailed && <AlertInfo message='No se pudo consultar la declaración guardada. Recarga la página.' role='alert' size='sm' type='error' />}
        {buyerDocument?.electronicInvoicing && <p className={styles.hint}>La facturación electrónica está activa: esta declaración no es necesaria.</p>}
        {buyerDocument && !buyerDocument.electronicInvoicing && <>
          <OptionCards
            disabled={declaring}
            hint='Los comprobantes de esta aplicación son internos: no son factura ni documento equivalente.'
            label='¿Qué documento recibe tu cliente?'
            options={DOCUMENT_OPTIONS}
            value={mode}
            onChange={next => { setDraft(next); setAcknowledged(false); setFailure(null) }}
          />
          {warning !== null && !unchanged && <>
            <AlertInfo message={warning} role='alert' size='sm' title='Revisa esta respuesta' type='warning' />
            <CheckboxCube
              checked={acknowledged} disabled={declaring} id='buyer-document-ack' size='sm'
              label='Leí la advertencia y confirmé con mi contador que no estoy obligado.'
              onChange={event => { setAcknowledged(event.target.checked) }}
            />
          </>}
          {failure !== null && <AlertInfo message={failure} role='alert' size='sm' type='error' />}
          {!unchanged && mode !== null && (
            <div className={styles.actions}>
              <Button disabled={declaring || (warning !== null && !acknowledged)} primary type='button' onClick={() => { void save() }}>
                {declaring ? 'Guardando…' : 'Guardar declaración'}
              </Button>
            </div>
          )}
          {buyerDocument.declaredAt && buyerDocument.statement && (
            <p className={styles.hint}>
              Declaración vigente: «{buyerDocument.statement}». {buyerDocument.declaredBy ?? 'El propietario'}, {getDateFormatter().formatDateTime(buyerDocument.declaredAt)}
              {buyerDocument.needsReview ? ' El perfil legal cambió después: confírmala de nuevo.' : ''}
            </p>
          )}
        </>}
      </div>
    </section>
  )
}
