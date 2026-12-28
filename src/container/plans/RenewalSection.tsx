'use client'

import { useMutation, useQuery } from '@apollo/client'
import { AwesomeModal, Button } from 'pkg-components'
import {
 useContext, useRef, useState 
} from 'react'

import { Context } from '../../context/Context'
import { LICENSE_RENEWAL, SET_LICENSE_RENEWAL } from '../setup/queries'
import { formatDate } from '../setup/subscription/subscription'
import styles from './RenewalSection.module.css'

interface LicenseRenewal {
  renews: boolean
  coverageEndsAt: string | null
  accessEndsAt: string | null
}

const newKey = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

/**
 * Cancel or resume the renewal of a paid plan (owner). Payments are made by hand, one per period: canceling stops no
 * charge, so no text here speaks of automatic charges being turned off.
 */
export const RenewalSection = () => {
  const { sendNotification } = useContext(Context)
  const { data, error, loading, refetch } = useQuery<{ licenseRenewal: LicenseRenewal }>(LICENSE_RENEWAL, {
    fetchPolicy: 'network-only', notifyOnNetworkStatusChange: true
  })
  const [save, { loading: saving }] = useMutation<{ setLicenseRenewal: LicenseRenewal }>(SET_LICENSE_RENEWAL)
  const [confirming, setConfirming] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  /** Last answer of a change; newer than the query. */
  const [saved, setSaved] = useState<LicenseRenewal | null>(null)
  /** The same intention keeps its key until it is answered, so trying again cannot apply it twice. */
  const pending = useRef<{ renew: boolean, key: string } | null>(null)

  const renewal = saved ?? data?.licenseRenewal ?? null

  const change = async (renew: boolean) => {
    if (saving) {return}
    setConfirming(false)
    setFailure(null)
    if (pending.current?.renew !== renew) {pending.current = { renew, key: newKey() }}
    try {
      const next = (await save({ variables: { renew, idempotencyKey: pending.current?.key } })).data?.setLicenseRenewal
      if (!next) {throw new Error('No pudimos confirmar el cambio. Revisa el estado de tu plan antes de intentarlo de nuevo.')}
      pending.current = null
      setSaved(next)
      if (next.renews === renew) {
        sendNotification({
          title: renew ? 'Renovación reactivada' : 'Renovación cancelada',
          description: renew ? 'No se hizo ningún cobro. El siguiente periodo lo pagas tú.' : `Puedes vender hasta el ${formatDate(next.accessEndsAt)}.`,
          backgroundColor: 'success'
        })
      }
    } catch (cause) {
      setFailure(cause instanceof Error ? cause.message : 'No pudimos confirmar el cambio.')
      // The change may have been applied: what is shown must be what billing has.
      setSaved(null)
      await refetch().catch(() => null)
    }
  }

  if (!renewal) {
    if (!error && !failure) {
      return loading ? <p className={styles.text} role='status'>Consultando la renovación…</p> : null
    }
    return (
      <section aria-labelledby='renewal-title' className={styles.renewal}>
        <h2 className={styles.title} id='renewal-title'>Renovación</h2>
        <p className={styles.error} role='alert'>{failure ?? 'No pudimos consultar la renovación. Revisa la conexión a internet.'}</p>
        <Button className={styles.action} disabled={loading} type='button' onClick={() => { setFailure(null); void refetch().catch(() => null) }}>
          {loading ? 'Consultando…' : 'Consultar de nuevo'}
        </Button>
      </section>
    )
  }

  const until = formatDate(renewal.accessEndsAt ?? renewal.coverageEndsAt)
  return (
    <section aria-labelledby='renewal-title' className={styles.renewal}>
      <h2 className={styles.title} id='renewal-title'>Renovación</h2>
      <p className={styles.text} role='status'>
        {renewal.renews
          ? `No hay cobros automáticos: cada periodo lo pagas tú. Tu plan va hasta el ${until}.`
          : `Cancelaste la renovación. Puedes vender hasta el ${until}; después tendrás que pagar un plan para seguir vendiendo.`}
      </p>
      {failure && <p className={styles.error} role='alert'>{failure}</p>}
      <Button className={styles.action} disabled={saving || loading} type='button' onClick={() => { if (renewal.renews) {setConfirming(true)} else {void change(true)} }}>
        {saving ? 'Guardando…' : renewal.renews ? 'Cancelar renovación' : 'Reactivar renovación'}
      </Button>

      <AwesomeModal
        borderRadius='12px'
        btnCancel
        btnConfirm
        cancel='Conservar'
        confirm='Cancelar renovación'
        customHeight='auto'
        header
        padding={0}
        show={confirming}
        size={styles.dialog}
        title='¿Cancelar la renovación?'
        onCancel={() => { setConfirming(false) }}
        onConfirm={() => { void change(false) }}
        onHide={() => { setConfirming(false) }}
      >
        <div className={styles.dialog_body}>
          <p className={styles.text}>Puedes vender hasta el <strong>{until}</strong>. Después tendrás que pagar un plan para seguir vendiendo.</p>
          <ul className={styles.list}>
            <li>Tus productos, ventas, clientes y reportes se conservan en este equipo y puedes consultarlos.</li>
            <li>Lo que quede abierto se puede cobrar y cerrar.</li>
            <li>No hace ningún cobro ni tramita un reembolso del periodo pagado.</li>
            <li>Puedes reactivarla antes de esa fecha.</li>
          </ul>
        </div>
      </AwesomeModal>
    </section>
  )
}
