'use client'

import type {
 FiscalDocumentType, FiscalEnvironment, FiscalRangeInput, FiscalResult 
} from 'npm-pkg-hook'
import {
 InputDate, InputHooks, NewSelect 
} from 'pkg-components'
import { useState } from 'react'

import { DOCUMENT_TYPE_LABEL, needsResolution } from '../../fiscal/catalog'
import { FiscalDialog } from '../../fiscal/FiscalDialog'
import { COMPACT_SELECT } from '../../fiscal/FiscalPartyFields'
import {
 EMPTY_RANGE, rangeInput, type RangeValues, validateRange 
} from './setup'
import styles from './styles.module.css'

interface RangeDialogProps {
  environment: FiscalEnvironment
  /** AAAA-MM-DD, calendario de Colombia. */
  today: string
  saving: boolean
  onClose: () => void
  onCreate: (input: FiscalRangeInput) => Promise<FiscalResult>
}

type TypeOption = { value: FiscalDocumentType, label: string } & Record<string, unknown>
/** Los documentos soporte no se ofrecen: el sistema aún no los expide. */
const TYPES: TypeOption[] = (['POS', 'INVOICE', 'POS_ADJUSTMENT', 'CREDIT_NOTE'] as const).map(value => ({ value, label: DOCUMENT_TYPE_LABEL[value] }))
const FOCUS_ORDER: ReadonlyArray<keyof RangeValues> = ['resolution', 'prefix', 'fromNumber', 'toNumber', 'validFrom', 'validTo']

const dateOf = (value: string): Date | null => value ? new Date(`${value}T12:00:00`) : null

/** Alta de un rango. No se edita después: un rango mal escrito se cierra y se crea otro. */
export const RangeDialog = ({ environment, today, saving, onClose, onCreate }: RangeDialogProps) => {
  const [values, setValues] = useState<RangeValues>(EMPTY_RANGE)
  const [submitted, setSubmitted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const errors = validateRange(values)
  const shown = submitted ? errors : {}
  const authorized = needsResolution(values.docType)
  const set = (change: Partial<RangeValues>) => { setValues(current => ({ ...current, ...change })) }

  const create = async () => {
    setSubmitted(true)
    const first = FOCUS_ORDER.find(field => errors[field])
    if (first) {
      const id = `fiscal-range-${first}`
      // InputDate no lleva el foco en su id: lo recibe el botón que abre el calendario.
      document.getElementById(first === 'validFrom' || first === 'validTo' ? `input-date_button_${id}` : id)?.focus()
      return
    }
    if (saving) {return}
    const result = await onCreate(rangeInput(values, today))
    if (result.success) {onClose()} else {setError(result.message)}
  }
  const number = (field: 'fromNumber' | 'toNumber' | 'resolution', title: string, max: number) => (
    <InputHooks
      density='compact' disabled={saving} errorMessage={shown[field] ?? ''} id={`fiscal-range-${field}`} inputMode='numeric' name={`fiscal-range-${field}`}
      onChange={event => { set({ [field]: event.target.value.replace(/\D/g, '').slice(0, max) }) }} title={title} value={values[field]}
    />
  )
  const date = (field: 'validFrom' | 'validTo', label: string) => (
    <div className={styles.dateField}>
      <InputDate
        date={dateOf(values[field])} disabled={saving} floating id={`fiscal-range-${field}`} label={label} minDate={field === 'validTo' ? dateOf(values.validFrom) ?? undefined : undefined}
        onChange={value => { set({ [field]: value.toLocaleDateString('sv-SE') }) }} placeholder='Selecciona la fecha' style={{ width: '100%', height: 44 }} value={dateOf(values[field])}
      />
      {shown[field] && <p className={styles.error} role='alert'>{shown[field]}</p>}
    </div>
  )

  return (
    <FiscalDialog busy={saving} confirmLabel='Crear rango' error={error} onClose={onClose} onConfirm={() => { void create() }} show title={environment === 'TEST' ? 'Nuevo rango de pruebas' : 'Nuevo rango de producción'}>
      <NewSelect<TypeOption>
        autoSelectDefault={false} disabled={saving} getOptionLabel={option => option.label} getOptionValue={option => option.value} id='fiscal-range-docType'
        onValueChange={value => { if (value) {set({ docType: value as FiscalDocumentType }); setSubmitted(false)} }} options={TYPES} style={COMPACT_SELECT} title='Tipo de documento' value={values.docType}
      />
      {!authorized && <p className={styles.muted}>Este consecutivo lo defines tú: la DIAN no autoriza un rango para las notas.</p>}
      {authorized && number('resolution', 'Número de la resolución *', 14)}
      <div className={styles.numbers}>
        <InputHooks
          density='compact' disabled={saving} errorMessage={shown.prefix ?? ''} id='fiscal-range-prefix' name='fiscal-range-prefix'
          onChange={event => { set({ prefix: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) }) }} title={authorized ? 'Prefijo' : 'Prefijo *'} value={values.prefix}
        />
        {number('fromNumber', authorized ? 'Desde *' : 'Primer número *', 10)}
        {authorized && number('toNumber', 'Hasta *', 10)}
      </div>
      {authorized && <div className={styles.row}>{date('validFrom', 'Vigente desde *')}{date('validTo', 'Vigente hasta *')}</div>}
      <p className={styles.muted}>Revisa los datos: un rango no se edita. Si queda mal, se cierra y se crea otro.</p>
    </FiscalDialog>
  )
}
