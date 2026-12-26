'use client'

import Link from 'next/link'
import { type FiscalResult, useFiscalSetup } from 'npm-pkg-hook'
import {
 AlertInfo, Button, CollapsibleSection, ContextualEmptyState, Icon, Skeleton, StatusTag 
} from 'pkg-components'
import {
 type ReactNode, useCallback, useContext, useEffect, useRef, useState 
} from 'react'

import { useAccess } from '@/context/AccessContext'
import { Context } from '@/context/Context'

import { FISCAL_DOCUMENTS_PATH } from '../../fiscal/catalog'
import { FiscalDialog } from '../../fiscal/FiscalDialog'
import { FiscalUnavailableNotice } from '../../fiscal/FiscalUnavailableNotice'
import { mediumDate } from '../../purchases/invoices/invoice-format'
import { CredentialsSection } from './CredentialsSection'
import { DocumentsSection } from './DocumentsSection'
import { IssuerSection } from './IssuerSection'
import { RangesSection } from './RangesSection'
import {
 pendingIn, sectionOfCheck, type SetupSection 
} from './setup'
import { SoftwareSection } from './SoftwareSection'
import styles from './styles.module.css'

const CLOSED: Readonly<Record<SetupSection, boolean>> = { issuer: false, software: false, documents: false, ranges: false, credentials: false }

/**
 * Configuración de la facturación electrónica. Solo el propietario: activar o numerar compromete fiscalmente al comercio.
 * La lista de requisitos la calcula el servidor; aquí solo se indica dónde se resuelve cada uno.
 */
const ElectronicInvoicingSettings = () => {
  const { isOwner, ready, loading: accessLoading, storeId } = useAccess()
  const { sendNotification } = useContext(Context)
  const setup = useFiscalSetup({ skip: !isOwner })
  const { settings, readiness, ranges, saving, refetch } = setup
  const [open, setOpen] = useState(CLOSED)
  const [confirming, setConfirming] = useState(false)
  /** Lo que se confirmó al abrir: si otra sesión cambia el estado, el mismo botón no puede hacer lo contrario. */
  const [activating, setActivating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sections = useRef<Partial<Record<SetupSection, HTMLDivElement | null>>>({})

  // Las credenciales se cargan fuera del navegador: al volver a la ventana la lista se actualiza sola.
  useEffect(() => {
    if (!isOwner) {return undefined}
    const refresh = () => { if (document.visibilityState !== 'hidden') {refetch().catch(() => undefined)} }
    window.addEventListener('focus', refresh)
    return () => { window.removeEventListener('focus', refresh) }
  }, [isOwner, refetch])

  const goTo = (section: SetupSection) => {
    setOpen(current => ({ ...current, [section]: true }))
    const target = sections.current[section]
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    target?.scrollIntoView?.({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
    target?.focus({ preventScroll: true })
  }
  const announce = useCallback(async (work: Promise<FiscalResult>): Promise<FiscalResult> => {
    const result = await work
    if (result.success) {sendNotification({ title: 'Facturación electrónica', description: result.message, backgroundColor: 'success' })}
    return result
  }, [sendNotification])

  if (ready && !isOwner) {
    return <main className={styles.page}><AlertInfo message='Solo el propietario del comercio puede ver y modificar la facturación electrónica.' role='status' type='info' /></main>
  }
  if (!settings || !readiness) {
    return (
      <main className={styles.page}>
        <FiscalUnavailableNotice />
        {setup.error && !setup.loading
          ? <ContextualEmptyState actions={[{ id: 'retry', label: 'Reintentar', onClick: () => { refetch().catch(() => undefined) }, variant: 'primary' }]} description='Revisa la conexión con el servidor.' icon='IconWarning' title='No se pudo cargar la facturación electrónica' tone='error' />
          : <div aria-busy={accessLoading || setup.loading} aria-label='Cargando la facturación electrónica' role='status'><Skeleton height={64} numberObject={4} /></div>}
      </main>
    )
  }

  const pending = readiness.checks.filter(check => !check.done)
  const environment = settings.environment === 'TEST' ? 'Pruebas' : 'Producción'
  const toggle = async () => {
    const result = await announce(setup.setEnabled(activating))
    if (result.success) {setConfirming(false)} else {setError(result.message)}
  }
  const section = (id: SetupSection, title: string, subtitle: string, children: ReactNode) => {
    const missing = pendingIn(id, readiness.checks)
    return (
      <div className={styles.anchor} ref={node => { sections.current[id] = node }} tabIndex={-1}>
        <CollapsibleSection
          headingLevel={2} onOpenChange={value => { setOpen(current => ({ ...current, [id]: value })) }} open={open[id]} subtitle={subtitle}
          summary={missing > 0 ? `${missing} pendiente${missing === 1 ? '' : 's'}` : 'Listo'} title={title}
        >
          {children}
        </CollapsibleSection>
      </div>
    )
  }

  return (
    <main className={styles.page}>
      <FiscalUnavailableNotice />
      {readiness.simulated && (
        <AlertInfo message='Las respuestas las genera un simulador en este equipo. Ningún documento llega a la DIAN.' role='status' title='Simulador de desarrollo activo' type='warning' />
      )}
      <section aria-labelledby='fiscal-state' className={styles.card}>
        <div className={styles.stateHead}>
          <div className={styles.stateTitle}>
            <h2 id='fiscal-state'>Facturación electrónica</h2>
            <StatusTag label={settings.enabled ? 'Activada' : 'Desactivada'} size='sm' tone={settings.enabled ? 'success' : 'expired'} />
            <StatusTag hideIcon label={environment} size='sm' tone={settings.environment === 'TEST' ? 'review' : 'submitted'} />
          </div>
          <Button destructive={settings.enabled} disabled={saving || (!settings.enabled && !readiness.ready)} onClick={() => { setError(null); setActivating(!settings.enabled); setConfirming(true) }} primary={!settings.enabled} type='button'>
            {settings.enabled ? 'Desactivar' : 'Activar'}
          </Button>
        </div>
        <p className={styles.muted}>
          {settings.enabled
            ? `Cada venta expide su documento y se envía a la DIAN sin que nadie intervenga.${settings.activatedAt ? ` Activa desde el ${mediumDate(new Date(settings.activatedAt).toLocaleDateString('sv-SE', { timeZone: 'America/Bogota' }))}.` : ''}`
            : 'El sistema se conecta directamente con la DIAN, sin intermediarios. Solo factura las ventas posteriores a la activación.'}
        </p>
        {settings.enabled && pending.length > 0 && (
          <AlertInfo message={`Falta: ${pending.map(check => check.label.toLowerCase()).join('; ')}. Las ventas afectadas quedan detenidas hasta corregirlo.`} role='alert' size='sm' title='Hay requisitos sin cumplir' type='warning' />
        )}
        {settings.emailDelivery && !readiness.mailConfigured && (
          <AlertInfo message='El envío automático está activado, pero el equipo servidor no tiene correo configurado. Mientras tanto descarga el archivo desde cada documento y entrégalo al cliente.' role='alert' size='sm' title='Las facturas no se están enviando a los clientes' type='warning' />
        )}
        <Link className={styles.link} href={FISCAL_DOCUMENTS_PATH}>Ver documentos expedidos</Link>
      </section>

      <section aria-labelledby='fiscal-checks' className={styles.card}>
        <div className={styles.rangeHead}>
          <h2 id='fiscal-checks'>Requisitos</h2>
          <span className={styles.muted}>{readiness.checks.length - pending.length} de {readiness.checks.length} listos</span>
        </div>
        <ul className={styles.checks}>
          {readiness.checks.map(check => {
            const target = sectionOfCheck(check.code)
            return (
              <li className={styles.check} data-done={check.done} key={check.code}>
                <span aria-hidden='true' className={styles.checkIcon}><Icon color='currentColor' icon={check.done ? 'IconMiniCheck' : 'IconWarning'} size={16} /></span>
                <span className={styles.checkLabel}>{check.label}<span className={styles.srOnly}>{check.done ? ': listo' : ': pendiente'}</span></span>
                {!check.done && target && <button aria-label={`Completar: ${check.label}`} className={styles.link} onClick={() => { goTo(target) }} type='button'>Completar</button>}
                {/* Los impuestos se activan y clasifican en su propia pantalla. */}
                {!check.done && check.code === 'TAXES' && <Link aria-label={`Completar: ${check.label}`} className={styles.link} href='/finance/taxes'>Completar</Link>}
              </li>
            )
          })}
        </ul>
      </section>

      {section('issuer', 'Datos fiscales del comercio', 'NIT, razón social, dirección y responsabilidades', <IssuerSection onSave={issuer => announce(setup.updateSettings({ issuer }))} saving={saving} settings={settings} />)}
      {section('software', 'Software registrado en la DIAN', 'Identificador, fabricante y set de pruebas', <SoftwareSection onSave={input => announce(setup.updateSettings(input))} saving={saving} settings={settings} />)}
      {section('documents', 'Ambiente y documentos', 'Pruebas o producción, tiquete o factura, cortesías', <DocumentsSection mailConfigured={readiness.mailConfigured} onSave={input => announce(setup.updateSettings(input))} saving={saving} settings={settings} />)}
      {section('ranges', 'Numeración', 'Resoluciones de la DIAN y consecutivo de notas', (
        <RangesSection
          onClose={id => announce(setup.closeRange(id))} onCreate={input => announce(setup.createRange(input))} onReconcile={(id, next) => announce(setup.reconcileRange(id, next))}
          ranges={ranges} saving={saving} settings={settings}
        />
      ))}
      {section('credentials', 'Credenciales de firma', 'Certificado, PIN y clave técnica', <CredentialsSection onAuthorize={setup.authorizeCredential} onLoaded={() => { refetch().catch(() => undefined) }} ranges={ranges} readiness={readiness} settings={settings} storeId={storeId ?? ''} />)}

      <FiscalDialog
        busy={saving} confirmLabel={activating ? 'Activar' : 'Desactivar'} error={error} onClose={() => { setConfirming(false) }} onConfirm={() => { void toggle() }} show={confirming}
        title={activating ? 'Activar la facturación electrónica' : 'Desactivar la facturación electrónica'}
      >
        {!activating
          ? (
            <>
              <p>Las ventas nuevas dejarán de expedir documentos. Lo ya expedido se seguirá enviando a la DIAN.</p>
              <p>Lo vendido mientras estuvo activa y aún sin expedir queda en espera y se expide al reactivarla. Lo vendido con ella apagada no se factura después.</p>
              {settings.environment === 'PRODUCTION' && <AlertInfo message='Si estás obligado a facturar, vender sin expedir documento puede acarrear sanciones. Consúltalo con tu contador.' size='sm' type='warning' />}
            </>
            )
          : (
            <>
              <p>Desde ahora cada venta expedirá un documento en <strong>{settings.environment === 'TEST' ? 'el ambiente de pruebas' : 'producción'}</strong>. Las ventas anteriores no se facturan.</p>
              {settings.environment === 'PRODUCTION'
                ? <AlertInfo message='Los documentos serán reales y tendrán efectos fiscales. Un número usado no se puede recuperar.' size='sm' title='Ambiente de producción' type='warning' />
                : <p>Los documentos de prueba no tienen validez fiscal.</p>}
            </>
            )}
      </FiscalDialog>
    </main>
  )
}

export default ElectronicInvoicingSettings
