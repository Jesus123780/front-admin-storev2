'use client'

import {
  THIRD_PARTY_DOC_TYPES,
  type ThirdParty,
  type ThirdPartyTaxProfile,
  useThirdParty
} from 'npm-pkg-hook'
import {
  AlertInfo,
  AwesomeModal,
  Checkbox,
  Icon,
  InputDate,
  InputHooks,
  NewSelect as SelectInput,
  Text,
  Tooltip
} from 'pkg-components'
import { MODAL_SIZES } from 'pkg-components/stories/molecules/Modal/helpers'
import {
  type CSSProperties, type FormEvent, useEffect, useId, useState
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
const PERSON_OPTIONS = [
  { value: 'JURIDICA', label: 'Jurídica' },
  { value: 'NATURAL', label: 'Natural' }
]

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
    if (submitting || (flagsChanged && (!profileChange.validFrom || !profileChange.reason.trim()))) {return}
    const saved = await onSubmit(values, supplier)
    if (saved && supplier && flagsChanged && profileChange.validFrom && profileChange.reason.trim()) {
      const scheduled = await onScheduleProfile(supplier, values, profileChange.validFrom, profileChange.reason)
      if (!scheduled) {return}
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
          <div className={styles.field}>
            <SelectInput
              autoSelectDefault={false}
              getOptionLabel={option => option.label}
              getOptionValue={option => option.value}
              name='kind'
              onValueChange={value => set('kind', String(value) as SupplierFormValues['kind'])}
              options={PERSON_OPTIONS}
              style={{ '--ns-height': '68px' } as CSSProperties}
              title='Tipo de persona'
              value={values.kind}
            />
          </div>
          <div className={styles.field}>
            <SelectInput
              autoSelectDefault={false}
              getOptionLabel={option => option.label}
              getOptionValue={option => option.value}
              name='docType'
              onValueChange={value => set('docType', String(value) as SupplierFormValues['docType'])}
              options={[...THIRD_PARTY_DOC_TYPES]}
              style={{ '--ns-height': '68px' } as CSSProperties}
              title='Tipo de documento'
              value={values.docType}
            />
          </div>
          <InputHooks name='docNumber' onChange={onText} required title='N.º de documento*' value={values.docNumber} />
          {values.docType === 'NIT' && (
            <InputHooks info={dvPreview ? `Vista previa: ${dvPreview}. Se valida al guardar.` : 'Se calcula y valida al guardar'} name='dv' onChange={onText} range={{ min: 0, max: 1 }} title='Dígito de verificación' value={values.dv} />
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

        <div className={styles.taxHeading}>
          <Text as='h4' size='md' weight='bold'>Responsabilidades tributarias (RUT)</Text>
          <Tooltip portal position='top' text='Usa el RUT vigente del proveedor para registrar estas responsabilidades. Si modificas una al editar, el cambio requiere fecha de inicio y motivo; el historial conserva los perfiles anteriores.'>
            <button aria-label='Ayuda sobre responsabilidades tributarias' className={styles.tooltipTrigger} type='button'><Icon color='currentColor' icon='IconInfo' size={16} /></button>
          </Tooltip>
        </div>
        {flagsChanged && (
          <div className={styles.taxChange} role='note'>
            <div className={styles.taxChangeBanner}>
              <AlertInfo
                message='Las facturas anteriores conservan el perfil tributario que tenían. Indica desde qué fecha aplica la nueva información y explica el cambio.'
                size='sm'
                title='Cambio tributario pendiente'
                type='warning'
              />
            </div>
            <div className={styles.grid}>
              <label className={styles.field}>
                <span className={styles.fieldLabelWithHelp}>
                  Vigente desde*
                  <Tooltip portal position='top' text='Fecha desde la que el nuevo perfil tributario debe aplicarse a las operaciones futuras.'>
                    <button aria-label='Ayuda: fecha de vigencia' className={styles.tooltipTrigger} type='button'><Icon color='currentColor' icon='IconInfo' size={15} /></button>
                  </Tooltip>
                </span>
                <InputDate
                  date={profileChange.validFrom ? new Date(`${profileChange.validFrom}T12:00:00`) : null}
                  id='supplier-tax-valid-from'
                  onChange={date => {
                    const year = date.getFullYear()
                    const month = String(date.getMonth() + 1).padStart(2, '0')
                    const day = String(date.getDate()).padStart(2, '0')
                    setProfileChange(current => ({ ...current, validFrom: `${year}-${month}-${day}` }))
                  }}
                  placeholder='Selecciona fecha'
                  style={{ width: '100%', height: '68px' }}
                  value={profileChange.validFrom ? new Date(`${profileChange.validFrom}T12:00:00`) : null}
                />
              </label>
              <InputHooks info='Describe brevemente el cambio; este texto quedará en el historial.' name='reason' onChange={event => setProfileChange(current => ({ ...current, reason: event.target.value }))} required title='Motivo del cambio*' value={profileChange.reason} />
            </div>
          </div>
        )}
        <div className={styles.flags}>
          {TAX_FLAG_LABELS.map(flag => (
            <div className={styles.flagItem} key={flag.key}>
              <Checkbox
                checked={values[flag.key]}
                id={`supplier-${flag.key}`}
                label={flag.label}
                name={flag.key}
                onChange={event => set(flag.key, event.target.checked)}
              />
              <Tooltip portal position='top' text={`${flag.hint}. Verifica la responsabilidad en el RUT del proveedor antes de marcarla.`}>
                <button aria-label={`Ayuda: ${flag.label}`} className={styles.tooltipTrigger} type='button'><Icon color='currentColor' icon='IconInfo' size={15} /></button>
              </Tooltip>
            </div>
          ))}
        </div>
        <ProfileHistory profiles={profiles} />
      </form>
    </AwesomeModal>
  )
}
