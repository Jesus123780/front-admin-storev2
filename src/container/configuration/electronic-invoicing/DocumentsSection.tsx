'use client'

import type {
 FiscalCourtesyPolicy, FiscalEnvironment, FiscalResult, FiscalSaleDocument, FiscalSettings, FiscalSettingsInput 
} from 'npm-pkg-hook'
import {
 AlertInfo, Button, CheckboxCube, OptionCards 
} from 'pkg-components'
import { useState } from 'react'

import { useSavedDraft } from '../../fiscal/useSavedDraft'
import styles from './styles.module.css'

interface DocumentsSectionProps { settings: FiscalSettings, mailConfigured: boolean, saving: boolean, onSave: (input: FiscalSettingsInput) => Promise<FiscalResult> }
interface Draft { environment: FiscalEnvironment, defaultDocument: FiscalSaleDocument, courtesyPolicy: FiscalCourtesyPolicy, emailDelivery: boolean }

const draftOf = (settings: FiscalSettings): Draft => ({ environment: settings.environment, defaultDocument: settings.defaultDocument, courtesyPolicy: settings.courtesyPolicy, emailDelivery: settings.emailDelivery })

/** Ambiente, documento de las ventas de mostrador, cortesías y envío al cliente. */
export const DocumentsSection = ({ settings, mailConfigured, saving, onSave }: DocumentsSectionProps) => {
  const { values: draft, setValues: setDraft, start, dirty, reset, saved } = useSavedDraft<Draft>(draftOf(settings))
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    if (saving) {return}
    // Solo lo que se cambió aquí: el servidor rechaza tocar el ambiente con la facturación activa, y otra sesión pudo guardar lo demás.
    const input = Object.fromEntries(Object.entries(draft).filter(([key, value]) => start[key as keyof Draft] !== value)) as FiscalSettingsInput
    const result = await onSave(input)
    if (result.success) {saved()}
    setError(result.success ? null : result.message)
  }

  return (
    <div className={styles.section}>
      <OptionCards<FiscalEnvironment>
        disabled={settings.enabled || saving}
        hint={settings.enabled ? 'Desactiva la facturación electrónica antes de cambiar de ambiente.' : 'Cada ambiente tiene su propia numeración y su propia clave técnica.'}
        label='Ambiente de la DIAN'
        onChange={environment => { setDraft(current => ({ ...current, environment })) }}
        options={[
          { value: 'TEST', title: 'Habilitación (pruebas)', description: 'Los documentos no tienen validez fiscal. Úsalo hasta que la DIAN apruebe el set de pruebas.' },
          { value: 'PRODUCTION', title: 'Producción', description: 'Los documentos son reales. Requiere que el equipo servidor esté autorizado para producción.' }
        ]}
        value={draft.environment}
      />
      {draft.environment === 'PRODUCTION' && settings.environment === 'TEST' && (
        <AlertInfo message='Lo vendido durante las pruebas no se expedirá en producción. Tendrás que crear los rangos de producción y cargar su clave técnica.' role='status' size='sm' title='Vas a pasar a producción' type='warning' />
      )}
      <OptionCards<FiscalSaleDocument>
        disabled={saving}
        hint='Quien pide factura con sus datos siempre recibe factura electrónica, y también las ventas de más de 5 UVT sin impuestos.'
        label='Documento para las ventas a consumidor final'
        onChange={defaultDocument => { setDraft(current => ({ ...current, defaultDocument })) }}
        options={[
          { value: 'POS', title: 'Documento equivalente POS', description: 'El tiquete electrónico de las ventas de mostrador.' },
          { value: 'INVOICE', title: 'Factura electrónica', description: 'Todas las ventas salen como factura, aunque el cliente no se identifique.' }
        ]}
        value={draft.defaultDocument}
      />
      <OptionCards<FiscalCourtesyPolicy>
        disabled={saving}
        hint='Regalar un producto puede causar IVA o impuesto al consumo. Defínelo con tu contador.'
        label='Productos de cortesía'
        onChange={courtesyPolicy => { setDraft(current => ({ ...current, courtesyPolicy })) }}
        options={[
          { value: 'UNSET', title: 'Sin definir', description: 'Las ventas con cortesías quedan detenidas para revisión; no se expide el documento.' },
          { value: 'REFERENCE_PRICE_WITHOUT_TAX', title: 'Informar el precio de referencia, sin impuesto', description: 'La cortesía aparece con su precio de catálogo y valor cero. Elígelo solo si tu contador lo confirmó.' }
        ]}
        value={draft.courtesyPolicy}
      />
      <div>
        <CheckboxCube
          checked={draft.emailDelivery} disabled={saving || (!mailConfigured && !draft.emailDelivery)} id='fiscal-email-delivery' label='Enviar por correo cada factura validada' name='fiscal-email-delivery'
          onChange={() => { setDraft(current => ({ ...current, emailDelivery: !current.emailDelivery })) }} size='sm'
        />
        <p className={styles.muted}>
          {mailConfigured
            ? 'Solo en producción, a los clientes con correo registrado y desde que lo actives. También puedes enviarla a mano desde cada documento.'
            : 'El equipo servidor no tiene correo configurado. Mientras tanto descarga el archivo desde cada documento y entrégalo al cliente.'}
        </p>
      </div>
      {error && <AlertInfo message={error} role='alert' size='sm' type='error' />}
      <div className={styles.actions}>
        <Button disabled={!dirty || saving} onClick={() => { reset(); setError(null) }} type='button'>Descartar</Button>
        <Button disabled={!dirty || saving} onClick={() => { void save() }} primary type='button'>Guardar</Button>
      </div>
    </div>
  )
}
