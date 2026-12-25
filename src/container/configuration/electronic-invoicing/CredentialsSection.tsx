'use client'

import type {
 FiscalGrant, FiscalRange, FiscalReadiness, FiscalSettings 
} from 'npm-pkg-hook'
import {
 AlertInfo, Button, CopyToClipboard, StatusTag 
} from 'pkg-components'
import { useEffect, useState } from 'react'

import { type CredentialCommand, credentialCommands, type DesktopCredentials } from './setup'
import styles from './styles.module.css'

interface CredentialsSectionProps {
  storeId: string
  settings: FiscalSettings
  readiness: FiscalReadiness
  ranges: readonly FiscalRange[]
  onAuthorize: () => Promise<FiscalGrant>
  onLoaded: () => void
}

const FAILED = 'No se pudo cargar la credencial. Inténtalo de nuevo.'
const desktopCredentials = (): DesktopCredentials | undefined => (window as Window & { posFiscal?: DesktopCredentials }).posFiscal

/**
 * Qué secretos faltan y cómo cargarlos. No hay campos: en la aplicación de escritorio los piden los diálogos del
 * sistema y en los demás equipos se cargan en el servidor con una orden. Nunca pasan por la página ni por la red.
 */
export const CredentialsSection = ({ storeId, settings, readiness, ranges, onAuthorize, onLoaded }: CredentialsSectionProps) => {
  const [desktop, setDesktop] = useState(false)
  const [loading, setLoading] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ text: string, tone: 'error' | 'success' } | null>(null)
  const done = (code: string) => readiness.checks.find(check => check.code === code)?.done ?? false
  const commands = credentialCommands(storeId, ranges, settings.environment)

  useEffect(() => {
    let current = true
    desktopCredentials()?.isAvailable().then(value => { if (current) {setDesktop(value)} }, () => undefined)
    return () => { current = false }
  }, [])

  const load = async (item: CredentialCommand) => {
    if (loading) {return}
    setLoading(item.id)
    setNotice(null)
    try {
      const { grant, message } = await onAuthorize()
      if (!grant) { setNotice({ text: message, tone: 'error' }); return }
      const result = await desktopCredentials()?.loadCredential({ kind: item.kind, storeId, rangeId: item.rangeId, grant })
      if (result?.cancelled) {return}
      setNotice({ text: result?.message ?? FAILED, tone: result?.ok ? 'success' : 'error' })
      if (result?.ok) {onLoaded()}
    } catch {
      setNotice({ text: FAILED, tone: 'error' })
    } finally {
      setLoading(null)
    }
  }

  return (
    <div className={styles.section}>
      <p className={styles.muted}>
        {desktop
          ? 'Se piden en una ventana del sistema, no en esta pantalla. Quedan cifradas en este equipo y nadie puede volver a verlas.'
          : 'Por seguridad no se escriben en esta pantalla. Quien administra el equipo servidor los carga allí con estas órdenes, desde la carpeta del servidor. Quedan cifrados y nadie puede volver a verlos.'}
      </p>
      {!done('VAULT') && (
        <AlertInfo message='El equipo servidor aún no tiene la clave maestra que cifra las credenciales. Hay que configurarla antes de cargarlas.' role='status' size='sm' title='Protección de credenciales sin configurar' type='warning' />
      )}
      {readiness.certificate && <p className={styles.muted}>Certificado cargado: <strong>{readiness.certificate}</strong></p>}
      <ol className={styles.commands}>
        {commands.map(item => {
          const loaded = done(item.check)
          return (
            <li className={styles.command} key={item.id}>
              <div className={styles.rangeHead}>
                <strong>{item.title}</strong>
                <StatusTag label={loaded ? 'Cargado' : 'Pendiente'} size='sm' tone={loaded ? 'success' : 'pending'} />
              </div>
              <p className={styles.muted}>{desktop ? item.summary : item.detail}</p>
              {desktop
                ? <div className={styles.actions}><Button aria-label={`${loaded ? 'Reemplazar' : 'Cargar'}: ${item.title}`} disabled={loading !== null} onClick={() => { void load(item) }} primary={!loaded} type='button'>{loading === item.id ? 'Esperando…' : loaded ? 'Reemplazar' : 'Cargar'}</Button></div>
                : <div className={styles.code}><code>{item.command}</code><CopyToClipboard compact label={`Copiar orden: ${item.title}`} showText={false} text={item.command} /></div>}
            </li>
          )
        })}
      </ol>
      {notice && <AlertInfo message={notice.text} role={notice.tone === 'error' ? 'alert' : 'status'} size='sm' type={notice.tone === 'error' ? 'error' : 'info'} />}
      {!commands.some(item => item.check === 'TECHNICAL_KEY') && <p className={styles.muted}>La clave técnica se carga después de crear el rango de factura.</p>}
    </div>
  )
}
