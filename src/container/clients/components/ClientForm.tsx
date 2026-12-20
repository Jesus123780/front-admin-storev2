'use client'

import {
  Checkbox, Column, getGlobalStyle, InputHooks, PhoneInput, Row, Text
} from 'pkg-components'
import {
  type FormEvent, useEffect, useMemo, useRef, useState
} from 'react'

import styles from '../styles.module.css'
import {
 CLIENT_FORM_LIMITS, type ClientFormErrors, type ClientFormValues,hasClientChanges, validateClientForm 
} from '../validation'

export interface ClientFormProps {
  mode: 'create' | 'edit'
  initialValues: ClientFormValues
  submitting: boolean
  /** Devuelve true si el guardado fue confirmado por el backend (cierra el formulario). */
  onSubmit: (values: ClientFormValues) => Promise<boolean>
  /** Id del <form>: los botones del pie del modal lo envían con requestSubmit. */
  formId: string
  onDirtyChange?: (dirty: boolean) => void
}

const FIELD_LABELS: Record<keyof ClientFormValues, string> = {
  clientName: 'Nombre',
  clientLastName: 'Apellido',
  ClientAddress: 'Dirección o nota',
  clientNumber: 'Teléfono',
  ccClient: 'Documento',
  gender: 'Género'
}

const EMPTY_VALUES: ClientFormValues = {
  clientName: '',
  clientLastName: '',
  ClientAddress: '',
  clientNumber: '',
  ccClient: '',
  gender: 1
}

export const emptyClientFormValues = (): ClientFormValues => ({ ...EMPTY_VALUES })

/**
 * Formulario único de cliente para crear y editar. Valida antes de enviar, detecta cambios
 * reales, impide envíos duplicados y pide confirmación si hay cambios sin guardar.
 */
export const ClientForm = ({ formId, mode, initialValues, submitting, onSubmit, onDirtyChange }: ClientFormProps) => {
  const [values, setValues] = useState<ClientFormValues>(initialValues)
  const [errors, setErrors] = useState<ClientFormErrors>({})
  const [noChangesNotice, setNoChangesNotice] = useState(false)
  const submitLock = useRef(false)

  const dirty = useMemo(
    // En alta la base son los valores iniciales: un prellenado desde la búsqueda no cuenta como cambio pendiente.
    () => hasClientChanges(initialValues, values),
    [initialValues, values]
  )

  // El diálogo necesita saber si hay cambios para avisar antes de cerrar.
  useEffect(() => { onDirtyChange?.(dirty) }, [dirty, onDirtyChange])

  const setField = <K extends keyof ClientFormValues>(name: K, value: ClientFormValues[K]) => {
    setValues(previous => ({ ...previous, [name]: value }))
    setErrors(previous => ({ ...previous, [name]: undefined }))
    setNoChangesNotice(false)
  }

  const handleTextChange = (event: { target: { name: string, value: string } }) => {
    const name = event.target.name as keyof ClientFormValues
    setField(name, event.target.value as never)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting || submitLock.current) {return}

    const found = validateClientForm(values)
    setErrors(found)
    if (Object.values(found).some(Boolean)) {return}
    if (mode === 'edit' && !dirty) {
      setNoChangesNotice(true)
      return
    }

    submitLock.current = true
    try {
      await onSubmit(values)
    } finally {
      submitLock.current = false
    }
  }

  const firstError = Object.values(errors).find(Boolean) ?? null

  return (
    <Column as='form' className={styles.form} id={formId} noValidate onSubmit={handleSubmit}>
      <div className={styles.formGrid}>
        <InputHooks
          error={Boolean(errors.clientName)}
          messageError={errors.clientName ?? ''}
          aria-label={FIELD_LABELS.clientName}
          info='Nombre visible en ventas y listados'
          name='clientName'
          onChange={handleTextChange}
          range={{ max: CLIENT_FORM_LIMITS.name, min: 0 }}
          required
          title='Nombre*'
          value={values.clientName}
          width='100%'
          marginBottom={getGlobalStyle('--spacing-sm')}
        />
        <InputHooks
          error={Boolean(errors.clientLastName)}
          messageError={errors.clientLastName ?? ''}
          aria-label={FIELD_LABELS.clientLastName}
          info='Opcional'
          name='clientLastName'
          onChange={handleTextChange}
          range={{ max: CLIENT_FORM_LIMITS.name, min: 0 }}
          required={false}
          title='Apellido'
          value={values.clientLastName}
          width='100%'
          marginBottom={getGlobalStyle('--spacing-sm')}
        />
        <InputHooks
          error={Boolean(errors.ccClient)}
          messageError={errors.ccClient ?? ''}
          aria-label={FIELD_LABELS.ccClient}
          info='Documento de identidad, opcional'
          name='ccClient'
          numeric
          onChange={handleTextChange}
          range={{ max: CLIENT_FORM_LIMITS.document, min: 0 }}
          required={false}
          title='Documento'
          value={values.ccClient}
          width='100%'
          marginBottom={getGlobalStyle('--spacing-sm')}
        />
        <div className={styles.fieldBlock}>
          <PhoneInput
            name='clientNumber'
            onChange={(value: string) => setField('clientNumber', value)}
            style={{ width: '100%', marginBottom: '0' }}
            value={values.clientNumber}
          />
          {errors.clientNumber && <span role='alert' className={styles.fieldError}>{errors.clientNumber}</span>}
        </div>
        <InputHooks
          error={Boolean(errors.ClientAddress)}
          messageError={errors.ClientAddress ?? ''}
          aria-label={FIELD_LABELS.ClientAddress}
          info='Dirección o nota visible para el equipo'
          name='ClientAddress'
          onChange={handleTextChange}
          range={{ max: CLIENT_FORM_LIMITS.address, min: 0 }}
          required={false}
          title='Dirección o nota'
          value={values.ClientAddress}
          width='100%'
          marginBottom={getGlobalStyle('--spacing-sm')}
        />
        <Row className={styles.genderRow}>
          <Checkbox
            checked={values.gender === 1}
            disabled={submitting}
            id='client-gender'
            label={values.gender === 1 ? 'Femenino' : 'Masculino'}
            name='gender'
            onChange={event => setField('gender', event.target.checked ? 1 : 0)}
          />
        </Row>
      </div>

      {firstError && (
        <span role='alert' className={styles.fieldError}>{firstError}</span>
      )}

      {noChangesNotice && (
        <Text as='p' color='gray-dark' customSize='0.8125rem' role='status'>No hay cambios para guardar.</Text>
      )}
    </Column>
  )
}
