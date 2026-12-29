'use client'

import type { WalletActionResult, WalletIncident } from 'npm-pkg-hook'
import { getDateFormatter } from 'npm-pkg-hook'
import {
 AlertInfo, Button, InputHooks 
} from 'pkg-components'
import { useState } from 'react'

import refunds from '../refunds/Refunds.module.css'
import { INCIDENT_LABEL } from './labels'
import styles from './QrPayments.module.css'

const RESOLUTION_MIN = 5

export const IncidentCard = ({ incident, reference, canApprove, running, resolve }: {
  incident: WalletIncident, reference: string | null, canApprove: boolean, running: string, resolve: (id: string, resolution: string) => Promise<WalletActionResult>
}) => {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const title = INCIDENT_LABEL[incident.kind] ?? incident.kind
  // Con el dinero adentro no se cierra a mano: se registra la venta desde su cobro.
  const manual = canApprove && incident.kind !== 'SETTLE_FAILED'

  return (
    <article aria-label={title} className={refunds.card}>
      <h3 className={refunds.cardTitle}>{title}</h3>
      <p className={refunds.help}>{[reference, getDateFormatter().formatDateTime(incident.at)].filter(Boolean).join(' · ')}</p>
      {incident.detail && <p className={styles.detail}>{incident.detail}</p>}
      {error && <AlertInfo type='error' message={error} />}
      {manual && (
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void resolve(incident.id, text.trim()).then(result => { setError(result.ok ? '' : result.message) }) }}>
          <InputHooks density='compact' disabled={running !== ''} errorMessage='' maxLength={300} name={`resolve-${incident.id}`} onChange={event => { setText(event.target.value) }} title='Cómo se resolvió' value={text} />
          <div className={styles.actions}><Button disabled={running !== '' || text.trim().length < RESOLUTION_MIN} loading={running === `resolve:${incident.id}`} type='submit'>Cerrar incidencia</Button></div>
        </form>
      )}
    </article>
  )
}
