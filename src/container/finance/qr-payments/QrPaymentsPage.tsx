'use client'

import {
 useCashPOS, useFinancialPaymentMethods, useStore, useWalletAdmin 
} from 'npm-pkg-hook'
import { AlertInfo, Stepper } from 'pkg-components'
import { useState } from 'react'

import { useAccess } from '../../../context/AccessContext'
import { walletPaymentsEnabled } from '../../../utils/walletFeature'
import refunds from '../refunds/Refunds.module.css'
import { AccountForm } from './AccountForm'
import { CheckoutCard } from './CheckoutCard'
import { IncidentCard } from './IncidentCard'
import { ManualAccountForm } from './ManualAccountForm'
import styles from './QrPayments.module.css'
import { SettingsForm } from './SettingsForm'

const SECTIONS = ['Pendientes', 'Incidencias', 'Configuración'] as const

/** La clave del comercio vuelve a montar todo al cambiar de tienda. */
export default function QrPaymentsPage () {
  const [store] = useStore()
  if (!walletPaymentsEnabled()) { return <main className={refunds.page}><h1 className={refunds.title}>Cobros con QR</h1><p className={refunds.help}>Esta función no está habilitada en esta versión.</p></main> }
  if (!store?.idStore) {return <main className={refunds.page}><h1 className={refunds.title}>Cobros con QR</h1><p className={refunds.help}>Selecciona un comercio.</p></main>}
  return <Workspace idStore={store.idStore} key={store.idStore} />
}

function Workspace ({ idStore }: { idStore: string }) {
  const { canOperation, isOwner } = useAccess()
  const canAudit = canOperation('walletIncidents', 'QUERY')
  const canApprove = canOperation('requestWalletReversal')
  const [section, setSection] = useState(0)
  const admin = useWalletAdmin({ canAudit })
  const { data, refetch } = useFinancialPaymentMethods(true, false)
  const { session, access } = useCashPOS(idStore)
  const sessionId = session?.status === 'OPEN' && session.openedBy === access?.actorId ? session.id : null
  const references = new Map(admin.pending.map(checkout => [checkout.id, checkout.saleReference]))

  return (
    <main aria-busy={admin.loading} className={refunds.page}>
      <h1 className={refunds.srOnly}>Cobros con QR</h1>
      <nav aria-label='Secciones de cobros con QR' className={refunds.segmented}>
        <Stepper
          active={section} ariaLabel='Secciones de cobros con QR' onClick={setSection} steps={SECTIONS}
          badges={[{ count: admin.pending.length, label: 'cobros por resolver' }, { count: admin.incidents.length, label: 'incidencias' }, null]}
        />
      </nav>

      {section === 0 && <section aria-label='Cobros por resolver' className={styles.list}>
        {admin.pendingError && <AlertInfo type='error' title='No se pudieron consultar los cobros' message={admin.pendingError} />}
        {!admin.pendingError && admin.pending.length === 0 && <div className={refunds.empty} role='status'><h2 className={refunds.cardTitle}>{admin.loading ? 'Consultando…' : 'No hay cobros por resolver'}</h2></div>}
        {admin.pending.map(checkout => <CheckoutCard actions={admin} canApprove={canApprove} setup={admin.setup} checkout={checkout} key={checkout.id} sessionId={sessionId} />)}
      </section>}

      {section === 1 && <section aria-label='Incidencias' className={styles.list}>
        {!canAudit && <AlertInfo type='warning' title='Sin acceso' message='No tienes permiso para ver las incidencias.' />}
        {admin.incidentsError && <AlertInfo type='error' title='No se pudieron consultar las incidencias' message={admin.incidentsError} />}
        {canAudit && !admin.incidentsError && admin.incidents.length === 0 && <div className={refunds.empty} role='status'><h2 className={refunds.cardTitle}>No hay incidencias por resolver</h2></div>}
        {admin.incidents.map(incident => <IncidentCard canApprove={canApprove} incident={incident} key={incident.id} reference={references.get(incident.checkoutId ?? '') ?? null} resolve={admin.resolve} running={admin.running} />)}
      </section>}

      {section === 2 && <section aria-label='Configuración' className={styles.list}>
        {admin.loading && <div className={refunds.empty} role='status'><h2 className={refunds.cardTitle}>Consultando…</h2></div>}
        {admin.setupError && <AlertInfo type='error' title='No se pudo consultar la cuenta' message={admin.setupError} />}
        {admin.setup && <ManualAccountForm inspect={admin.inspect} isOwner={isOwner} methods={data?.getFinancialPaymentMethods ?? []} retire={admin.retireManual} running={admin.running} save={async input => { const result = await admin.saveManual(input); void refetch().catch(() => undefined); return result }} setActive={admin.setManualActive} setup={admin.setup} />}
        {admin.setup && (admin.setup.manual || admin.setup.payId) && <SettingsForm isOwner={isOwner} running={admin.running} save={admin.saveSettings} settings={admin.setup.settings} />}
        {admin.setup && <AccountForm isOwner={isOwner} methods={data?.getFinancialPaymentMethods ?? []} retire={admin.retire} running={admin.running} save={async input => { const result = await admin.save(input); void refetch().catch(() => undefined); return result }} setup={admin.setup} test={admin.test} />}
      </section>}
    </main>
  )
}
