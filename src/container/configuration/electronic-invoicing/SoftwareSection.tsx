'use client'

import type {
 FiscalResult, FiscalSettings, FiscalSettingsInput 
} from 'npm-pkg-hook'
import {
 AlertInfo, Button, InputHooks 
} from 'pkg-components'
import { useMemo, useState } from 'react'

import { embeddedDigitWarning } from '../../fiscal/partyForm'
import { useSavedDraft } from '../../fiscal/useSavedDraft'
import { previewNitDv } from '../../suppliers/form'
import {
 softwareInput, type SoftwareValues, softwareValues, validateSoftware 
} from './setup'
import styles from './styles.module.css'

interface SoftwareSectionProps { settings: FiscalSettings, saving: boolean, onSave: (input: FiscalSettingsInput) => Promise<FiscalResult> }

const FIELDS: ReadonlyArray<{ key: keyof SoftwareValues, title: string, numeric?: boolean }> = [
  { key: 'softwareId', title: 'Identificador del software *' },
  { key: 'softwareName', title: 'Nombre del software *' },
  { key: 'manufacturerId', title: 'NIT del fabricante, sin dígito *', numeric: true },
  { key: 'manufacturerName', title: 'Razón social del fabricante *' }
]

/** Registro del software propio ante la DIAN. El PIN no se escribe aquí: se carga en el equipo servidor. */
export const SoftwareSection = ({ settings, saving, onSave }: SoftwareSectionProps) => {
  const { values, setValues, dirty, reset, saved } = useSavedDraft<SoftwareValues>(softwareValues(settings))
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const errors = useMemo(() => validateSoftware(values), [values])
  const digitWarning = embeddedDigitWarning(values.manufacturerId)

  const save = async () => {
    setSubmitted(true)
    const first = FIELDS.find(field => errors[field.key]) ?? (errors.testSetId ? { key: 'testSetId' as const } : null)
    if (first) { document.getElementById(`fiscal-${first.key}`)?.focus(); return }
    if (saving) {return}
    const result = await onSave(softwareInput(values))
    if (result.success) { saved(); setSubmitted(false) }
    setError(result.success ? null : result.message)
  }
  const field = (key: keyof SoftwareValues, title: string, numeric = false) => (
    <InputHooks
      density='compact' disabled={saving} errorMessage={submitted ? errors[key] ?? '' : ''} id={`fiscal-${key}`} inputMode={numeric ? 'numeric' : 'text'} key={key} name={`fiscal-${key}`}
      onChange={event => { const { value } = event.target; setValues(current => ({ ...current, [key]: value })) }} title={title} value={values[key]}
    />
  )

  return (
    <div className={styles.section}>
      <p className={styles.muted}>
        Son los datos con los que registraste el software en el portal de la DIAN, en modalidad de software propio. El fabricante es quien desarrolló el programa.
      </p>
      <div className={styles.pairs}>{FIELDS.map(item => field(item.key, item.title, item.numeric))}</div>
      {/^\d{5,15}$/.test(values.manufacturerId.trim()) && <p className={styles.muted} role='status'>Dígito de verificación del fabricante: {previewNitDv(values.manufacturerId)}</p>}
      {digitWarning && <AlertInfo message={digitWarning} role='status' size='sm' type='warning' />}
      {settings.environment === 'TEST' && (
        <>
          {field('testSetId', 'Identificador del set de pruebas (TestSetId)')}
          <p className={styles.muted}>Solo durante la habilitación. Con este dato los documentos se envían al set de pruebas; bórralo cuando la DIAN lo apruebe.</p>
        </>
      )}
      {error && <AlertInfo message={error} role='alert' size='sm' type='error' />}
      <div className={styles.actions}>
        <Button disabled={!dirty || saving} onClick={() => { reset(); setSubmitted(false); setError(null) }} type='button'>Descartar</Button>
        <Button disabled={!dirty || saving} onClick={() => { void save() }} primary type='button'>Guardar software</Button>
      </div>
    </div>
  )
}
