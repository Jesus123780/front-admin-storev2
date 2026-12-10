'use client'

import {
  THIRD_PARTY_DOC_TYPES,
  type ThirdParty,
  type ThirdPartyTaxProfile,
  useThirdParty
} from 'npm-pkg-hook'
import {
  AwesomeModal, Checkbox, InputHooks, StatusTag, Text
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/molecules/Modal/helpers'
import {
  type FormEvent, useEffect, useId, useState
} from 'react'

import {
  EMPTY_SUPPLIER, previewNitDv, type SupplierFormValues, TAX_FLAG_LABELS, valuesFromSupplier
} from './form'
import styles from './styles.module.css'

export type SupplierDialogState = { mode: 'create' } | { mode: 'edit', supplier: ThirdParty }

interface SupplierDialogProps {
  state: SupplierDialogState | null
  submitting: boolean
  onClose: () => void
  onSubmit: (values: SupplierFormValues, supplier: ThirdParty | null) => Promise<boolean>
  onScheduleProfile: (supplier: ThirdParty, values: SupplierFormValues, validFrom: string, reason: string) => Promise<boolean>
}

const yes = (value: boolean): string => (value ? 'Sí' : 'No')

/** Historial de responsabilidades tributarias: append-only, cada versión con su vigencia. */
const ProfileHistory = ({ profiles }: { profiles: ThirdPartyTaxProfile[] }) => {
  if (!profiles.length) {return null}
  return (
    <div className={styles.history}>
      <Text as='h4' size='md' weight='bold'>Historial tributario</Text>
      <table className={styles.table}>
        <thead>
          <tr><th>Vigencia</th><th>IVA</th><th>INC</th><th>Gran contr.</th><th>Autorret.</th><th>SIMPLE</th><th>Motivo</th></tr>
        </thead>
        <tbody>
          {profiles.map(profile => (
            <tr key={profile.id}>
              <td>{profile.validFrom} → {profile.validTo ?? 'vigente'}</td>
              <td>{yes(profile.vatResponsible)}</td>
              <td>{yes(profile.incResponsible)}</td>
              <td>{yes(profile.largeTaxpayer)}</td>
              <td>{yes(profile.selfWithholder)}</td>
              <td>{yes(profile.simpleRegime)}</td>
              <td>{profile.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Crear o editar un proveedor. Al editar, las responsabilidades tributarias no se sobrescriben: un cambio
 * se programa como versión nueva desde una fecha (las facturas anteriores conservan el perfil de su fecha).
 */
export const SupplierDialog = ({ state, submitting, onClose, onSubmit, onScheduleProfile }: SupplierDialogProps) => {
  const formId = useId()
  const supplier = state?.mode === 'edit' ? state.supplier : null
  const { profiles, refetch } = useThirdParty(supplier?.id ?? null)
  const [values, setValues] = useState<SupplierFormValues>(EMPTY_SUPPLIER)
  const [profileChange, setProfileChange] = useState({ validFrom: '', reason: '' })

  useEffect(() => {
    setValues(supplier ? valuesFromSupplier(supplier) : EMPTY_SUPPLIER)
    setProfileChange({ validFrom: '', reason: '' })
  }, [state, supplier])

  const set = <K extends keyof SupplierFormValues>(key: K, value: SupplierFormValues[K]) => setValues(current => ({ ...current, [key]: value }))
  const onText = (event: { target: { name: string, value: string } }) => set(event.target.name as keyof SupplierFormValues, event.target.value as never)
  const flagsChanged = supplier !== null && TAX_FLAG_LABELS.some(({ key }) => values[key] !== Boolean(supplier.currentProfile?.[key]))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const saved = await onSubmit(values, supplier)
    if (saved && supplier && flagsChanged && profileChange.validFrom && profileChange.reason.trim()) {
      await onScheduleProfile(supplier, values, profileChange.validFrom, profileChange.reason)
      await refetch()
    }
    if (saved) {onClose()}
  }

  const dvPreview = values.docType === 'NIT' ? previewNitDv(values.docNumber) : ''

  return (
    <AwesomeModal
      borderRadius='12px'
      btnCancel
      btnConfirm
      cancel='Cancelar'
      confirm={supplier ? 'Guardar cambios' : 'Guardar proveedor'}
      customHeight='auto'
      disabled={submitting || (flagsChanged && (!profileChange.validFrom || !profileChange.reason.trim()))}
      header
      hideOnConfirm={false}
      onConfirm={() => { const form = document.getElementById(formId); if (form instanceof HTMLFormElement) {form.requestSubmit()} }}
      onHide={onClose}
      padding={0}
      show={state !== null}
      size={MODAL_SIZES.medium}
      title={supplier ? 'Editar proveedor' : 'Nuevo proveedor'}
    >
      <form className={styles.dialogBody} id={formId} onSubmit={submit}>
        <div className={styles.grid}>
          <label className={styles.field}>
            <span>Tipo de persona</span>
            <select name='kind' onChange={onText} value={values.kind}>
              <option value='JURIDICA'>Jurídica</option>
              <option value='NATURAL'>Natural</option>
            </select>
          </label>
          <label className={styles.field}>
            <span>Tipo de documento</span>
            <select name='docType' onChange={onText} value={values.docType}>
              {THIRD_PARTY_DOC_TYPES.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}
            </select>
          </label>
          <InputHooks name='docNumber' onChange={onText}  required title='Número de documento*' value={values.docNumber} />
          {values.docType === 'NIT' && (
            <InputHooks info={dvPreview ? `Calculado: ${dvPreview}` : 'Se calcula al guardar'} name='dv' onChange={onText} range={{ min: 0, max: 1 }} title='DV' value={values.dv} />
          )}
          <InputHooks name='name' onChange={onText} required title='Razón social o nombre*' value={values.name} />
          <InputHooks name='tradeName' onChange={onText} title='Nombre comercial' value={values.tradeName} />
          <InputHooks name='contactName' onChange={onText} title='Contacto' value={values.contactName} />
          <InputHooks name='phone' onChange={onText} title='Teléfono' value={values.phone} />
          <InputHooks name='email' onChange={onText} title='Correo' value={values.email} />
          <InputHooks name='address' onChange={onText} title='Dirección' value={values.address} />
          <InputHooks info='Código DIVIPOLA, 5 dígitos' name='municipalityCode' onChange={onText} title='Municipio' value={values.municipalityCode} />
          <InputHooks info='Días para pagar sus facturas' name='paymentTermDays' onChange={onText} title='Plazo de pago (días)' value={values.paymentTermDays} />
        </div>
        <InputHooks name='notes' onChange={onText} title='Notas' value={values.notes} />
        <Checkbox checked={values.isCustomer} id='supplier-is-customer' label='También es cliente' name='isCustomer' onChange={event => set('isCustomer', event.target.checked)} />

        <Text as='h4' size='md' weight='bold'>Responsabilidades tributarias (RUT)</Text>
        <div className={styles.flags}>
          {TAX_FLAG_LABELS.map(flag => (
            <Checkbox
              checked={values[flag.key]}
              id={`supplier-${flag.key}`}
              key={flag.key}
              label={`${flag.label} · ${flag.hint}`}
              name={flag.key}
              onChange={event => set(flag.key, event.target.checked)}
            />
          ))}
        </div>
        {flagsChanged && (
          <div className={styles.notice} role='note'>
            <StatusTag label='Cambio tributario' size='sm' tone='pending' />
            <span>Las facturas anteriores conservan el perfil de su fecha. Indica desde cuándo aplica el cambio.</span>
            <div className={styles.grid}>
              <label className={styles.field}>
                <span>Vigente desde*</span>
                <input onChange={event => setProfileChange(current => ({ ...current, validFrom: event.target.value }))} type='date' value={profileChange.validFrom} />
              </label>
              <InputHooks name='reason' onChange={event => setProfileChange(current => ({ ...current, reason: event.target.value }))} required title='Motivo*' value={profileChange.reason} />
            </div>
          </div>
        )}
        <ProfileHistory profiles={profiles} />
      </form>
    </AwesomeModal>
  )
}
