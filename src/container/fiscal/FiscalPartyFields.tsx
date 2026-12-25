'use client'

import {
 Button, CheckboxCube, InputHooks, NewSelect, SegmentedControl 
} from 'pkg-components'
import { type CSSProperties, useId } from 'react'

import { MunicipalityField } from '../suppliers/components/MunicipalityField'
import { previewNitDv } from '../suppliers/form'
import {
 IDENTIFICATION_TYPES, NIT_CODE, RESPONSIBILITIES, TAX_SCHEMES 
} from './catalog'
import styles from './fiscal.module.css'
import {
 cleanDocumentNumber, embeddedDigitWarning, type PartyField, settledDocumentNumber, toggleResponsibility, typedDocumentNumber 
} from './partyForm'
import { type FiscalPartyFormState, partyFieldId } from './useFiscalPartyForm'

type Option = { value: string, label: string } & Record<string, unknown>
/** Misma altura que los campos compactos; la lista se abre en el flujo para que el modal no la recorte. */
export const COMPACT_SELECT = { '--ns-height': '44px', '--new-select-list-position': 'relative' } as CSSProperties

const PERSONS = [{ value: 'NATURAL' as const, label: 'Persona natural' }, { value: 'JURIDICA' as const, label: 'Persona jurídica' }]

/** Campos fiscales de una persona o empresa: los comparten el comercio (emisor) y sus clientes. */
export const FiscalPartyFields = ({ form, disabled = false }: { form: FiscalPartyFormState, disabled?: boolean }) => {
  const { values, errors, set, touch, idPrefix, role } = form
  const personLabel = useId()
  const id = (field: PartyField) => partyFieldId(idPrefix, field)
  const nit = values.documentCode === NIT_CODE
  const text = (field: Exclude<PartyField, 'person' | 'responsibilities'>, title: string, extra: Partial<React.ComponentProps<typeof InputHooks>> = {}) => (
    <InputHooks
      density='compact'
      disabled={disabled}
      errorMessage={errors[field] ?? ''}
      id={id(field)}
      name={id(field)}
      onBlur={() => { touch(field) }}
      onChange={event => { set(field, event.target.value) }}
      title={title}
      value={values[field]}
      {...extra}
    />
  )
  const digitWarning = nit ? embeddedDigitWarning(values.documentNumber) : null

  return (
    <div className={styles.fields}>
      <div className={styles.field}>
        <span className={styles.label} id={personLabel}>Tipo de persona</span>
        <SegmentedControl ariaLabelledBy={personLabel} disabled={disabled} id={id('person')} onChange={value => { set('person', value) }} options={PERSONS} value={values.person} />
      </div>
      <div className={styles.row}>
        {role === 'CUSTOMER' && (
          <NewSelect<Option>
            autoSelectDefault={false}
            disabled={disabled}
            error={Boolean(errors.documentCode)}
            errorMessage={errors.documentCode}
            getOptionLabel={option => option.label}
            getOptionValue={option => option.value}
            id={id('documentCode')}
            onValueChange={value => {
              if (!value) {return}
              set('documentCode', String(value))
              // El dígito se separa con el tipo anterior: al pasar a cédula no puede quedar pegado al número.
              set('documentNumber', cleanDocumentNumber(cleanDocumentNumber(values.documentNumber, values.documentCode), String(value)))
            }}
            options={IDENTIFICATION_TYPES as Option[]}
            style={COMPACT_SELECT}
            title='Tipo de documento'
            value={values.documentCode}
          />
        )}
        <div className={styles.field}>
          {text('documentNumber', nit ? 'NIT (sin dígito de verificación) *' : 'Número de documento *', {
            // El teclado numérico de los teléfonos no trae guion: «tel» sí.
            inputMode: nit ? 'tel' : 'text',
            onBlur: event => {
              set('documentNumber', settledDocumentNumber(typedDocumentNumber(event.target.value, values.documentCode), values.documentCode))
              touch('documentNumber')
            },
            onChange: event => { set('documentNumber', typedDocumentNumber(event.target.value, values.documentCode)) }
          })}
          {nit && values.documentNumber && !errors.documentNumber && <p className={styles.hint} role='status'>Dígito de verificación: {previewNitDv(cleanDocumentNumber(values.documentNumber, NIT_CODE))}</p>}
          {digitWarning && <p className={styles.error} role='status'>{digitWarning}</p>}
        </div>
      </div>
      <div className={styles.row}>
        {text('legalName', values.person === 'JURIDICA' ? 'Razón social *' : 'Nombre completo *', { autoComplete: values.person === 'JURIDICA' ? 'organization' : 'name' })}
        {text('tradeName', 'Nombre comercial')}
      </div>
      <div className={styles.row}>
        {text('email', role === 'CUSTOMER' ? 'Correo para la factura *' : 'Correo', { type: 'email', inputMode: 'email', autoComplete: 'email' })}
        {text('phone', 'Teléfono', { type: 'tel', inputMode: 'tel', autoComplete: 'tel' })}
      </div>
      <div className={styles.row}>
        <div className={styles.field}>
          <MunicipalityField error={errors.municipalityCode} id={id('municipalityCode')} onBlur={() => { touch('municipalityCode') }} onChange={code => { set('municipalityCode', code) }} style={COMPACT_SELECT} title={role === 'ISSUER' ? 'Municipio *' : 'Municipio'} value={values.municipalityCode} />
          {form.municipalityPending && <p className={styles.hint} role='status'>Consultando el municipio…</p>}
          {form.retryMunicipality && <div className={styles.toolbar}><Button onClick={form.retryMunicipality} type='button'>Reintentar</Button></div>}
        </div>
        {text('addressLine', role === 'ISSUER' ? 'Dirección *' : 'Dirección', { autoComplete: 'street-address' })}
      </div>
      <div className={styles.row}>
        {text('postalCode', 'Código postal', { inputMode: 'numeric' })}
        {text('economicActivity', 'Actividad económica (CIIU)', { placeholder: 'Por ejemplo: 4711' })}
      </div>
      <NewSelect<Option>
        autoSelectDefault={false}
        disabled={disabled}
        getOptionLabel={option => option.label}
        getOptionValue={option => option.value}
        id={id('taxScheme')}
        onValueChange={value => { if (value) {set('taxScheme', String(value))} }}
        options={TAX_SCHEMES as Option[]}
        style={COMPACT_SELECT}
        title='Impuesto del que es responsable'
        value={values.taxScheme}
      />
      <fieldset className={styles.checks} disabled={disabled}>
        <legend className={styles.label}>Responsabilidades del RUT (casilla 53)</legend>
        {RESPONSIBILITIES.map(option => (
          <CheckboxCube
            checked={values.responsibilities.includes(option.value)}
            disabled={disabled}
            id={`${id('responsibilities')}-${option.value}`}
            key={option.value}
            label={option.label}
            name={`${id('responsibilities')}-${option.value}`}
            onChange={() => { set('responsibilities', toggleResponsibility(values.responsibilities, option.value)) }}
            size='sm'
          />
        ))}
      </fieldset>
    </div>
  )
}
