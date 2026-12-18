'use client'

import {
  THIRD_PARTY_DOC_TYPES,
  type ThirdParty,
  type ThirdPartyDocType,
  type ThirdPartyKind,
  useThirdParty
} from 'npm-pkg-hook'
import {
  AlertInfo,
  AwesomeModal,
  CheckboxCube,
  InputDate,
  InputHooks,
  NewSelect,
  Options,
  SegmentedControl,
  type SegmentedOption
} from 'pkg-components'
import {
  type FormEvent, type KeyboardEvent, useCallback, useId, useMemo, useState
} from 'react'

import { MunicipalityField } from './components/MunicipalityField'
import { PaymentTermField } from './components/PaymentTermField'
import { ProfileHistory } from './components/ProfileHistory'
import { TaxFlagsField } from './components/TaxFlagsField'
import { FIELD_SELECT_STYLE } from './fieldStyles'
import {
  docTypeAllowed, nameLabelOf, previewNitDv, type SupplierFormValues
} from './form'
import {
 contactSummary, taxSummary, termsSummary 
} from './sections'
import styles from './SupplierForm.module.css'
import {
 fieldId, type SupplierSaveOutcome, useSupplierForm 
} from './useSupplierForm'
import {
 SECTION_OF_FIELD, type SupplierField, type SupplierSection 
} from './validation'

export type SupplierDialogState = { mode: 'create' } | { mode: 'edit', supplier: ThirdParty }
export type { SupplierSaveOutcome } from './useSupplierForm'

interface SupplierDialogProps {
  state: SupplierDialogState | null
  submitting: boolean
  onClose: () => void
  onSubmit: (values: SupplierFormValues, supplier: ThirdParty | null) => Promise<SupplierSaveOutcome>
  onScheduleProfile: (supplier: ThirdParty, values: SupplierFormValues, validFrom: string, reason: string) => Promise<boolean>
  /** Guardado confirmado por el backend (alta o edición), después de cerrar. */
  onSaved?: (values: SupplierFormValues, mode: SupplierDialogState['mode']) => void
}

const KIND_OPTIONS: ReadonlyArray<SegmentedOption<ThirdPartyKind>> = [
  { value: 'JURIDICA', label: 'Jurídica', icon: 'IconStore', hint: 'Empresa con NIT' },
  { value: 'NATURAL', label: 'Natural', icon: 'IconUser', hint: 'Persona con cédula o NIT' }
]

/** Resumen de una sección cerrada; si tiene errores lo anuncia y lo marca. */
const SectionSummary = ({ text, invalid }: { text: string, invalid: boolean }) => (
  <span className={styles.sectionSummary} data-invalid={invalid || undefined}>
    {invalid && <span className={styles.srOnly}>Tiene datos por corregir. </span>}
    {text}
  </span>
)
const toIsoDate = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/** Controles por los que avanza Enter: texto y combobox visibles, nunca casillas ni botones. */
const ENTER_TARGETS = 'input:not([type=checkbox]):not([type=radio]):not([readonly]):not([disabled]), [data-enter-nav]'

/**
 * Crear o editar un proveedor. Identificación siempre visible (lo obligatorio); contacto, condiciones y RUT en
 * secciones desplegables con resumen. Al editar, las responsabilidades tributarias no se sobrescriben: un cambio
 * se programa como versión nueva desde una fecha (las facturas anteriores conservan el perfil de su fecha).
 */
export const SupplierDialog = ({ state, submitting, onClose, onSubmit, onScheduleProfile, onSaved }: SupplierDialogProps) => {
  const formId = useId().replace(/:/g, '')
  const supplier = state?.mode === 'edit' ? state.supplier : null
  const { profiles, refetch } = useThirdParty(supplier?.id ?? null)
  const [municipalityName, setMunicipalityName] = useState<string | null>(null)

  const form = useSupplierForm({
    formId,
    supplier,
    open: state !== null,
    onSubmit: values => onSubmit(values, supplier),
    onScheduleProfile: async (values, change) => {
      if (!supplier) {return true}
      const scheduled = await onScheduleProfile(supplier, values, change.validFrom, change.reason)
      if (scheduled) {await refetch()}
      return scheduled
    },
    onSaved: values => {
      onClose()
      onSaved?.(values, state?.mode ?? 'create')
    }
  })
  const { values, errors, set, touch } = form
  const busy = submitting || form.pending
  const id = (field: SupplierField): string => fieldId(formId, field)

  const docOptions = useMemo(
    () => THIRD_PARTY_DOC_TYPES.filter(option => docTypeAllowed(values.kind, option.value)),
    [values.kind]
  )
  const dvPreview = values.docType === 'NIT' ? previewNitDv(values.docNumber) : ''
  const invalidIn = (section: SupplierSection): boolean =>
    (Object.keys(errors) as SupplierField[]).some(field => errors[field] && SECTION_OF_FIELD[field] === section)
  const onResolvedMunicipality = useCallback((name: string | null) => setMunicipalityName(name), [])

  const submit = (event: FormEvent): void => {
    event.preventDefault()
    void form.submit()
  }

  /** Enter avanza al siguiente campo; en el último, o con Ctrl/⌘ + Enter, guarda. */
  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>): void => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) {return}
    const target = event.target as HTMLElement
    if (event.metaKey || event.ctrlKey) {
      event.preventDefault()
      event.currentTarget.requestSubmit()
      return
    }
    if (target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON') {return}
    if (target.getAttribute('role') === 'combobox' && target.getAttribute('aria-expanded') === 'true') {return}
    if (!target.matches(ENTER_TARGETS)) {return}
    event.preventDefault()
    const fields = [...event.currentTarget.querySelectorAll<HTMLElement>(ENTER_TARGETS)]
      .filter(element => !element.closest('[inert]'))
    const next = fields[fields.indexOf(target) + 1]
    if (next) {next.focus()} else {event.currentTarget.requestSubmit()}
  }

  const confirmLabel = form.pending ? 'Guardando…' : supplier ? 'Guardar cambios' : 'Guardar proveedor'

  return (
    <AwesomeModal
      borderRadius='16px'
      btnCancel
      btnConfirm
      cancel='Cancelar'
      confirm={confirmLabel}
      customHeight='auto'
      disabled={busy}
      header
      hideOnConfirm={false}
      onConfirm={() => { const element = document.getElementById(formId); if (element instanceof HTMLFormElement) {element.requestSubmit()} }}
      onHide={onClose}
      padding={0}
      preventClose={form.pending}
      show={state !== null}
      size={styles.modal}
      title={supplier ? 'Editar proveedor' : 'Nuevo proveedor'}
    >
      <form aria-busy={form.pending} className={styles.form} id={formId} noValidate onKeyDown={onKeyDown} onSubmit={submit}>
        {form.generalError && (
          <div className={styles.generalError} role='alert'>
            <AlertInfo message={form.generalError} size='sm' title='No se pudo guardar' type='error' />
          </div>
        )}

        <section aria-labelledby={`${formId}-identity`} className={styles.identity}>
          <div className={styles.identityHeader}>
            <h3 className={styles.blockTitle} id={`${formId}-identity`}>Identificación</h3>
            <span className={styles.requiredNote}><span aria-hidden='true' className={styles.required}>*</span> Obligatorio</span>
          </div>

          <span className={styles.srOnly} id={`${formId}-kind-label`}>Tipo de persona</span>
          <SegmentedControl
            ariaLabelledBy={`${formId}-kind-label`}
            id={id('kind')}
            onChange={form.setKind}
            options={KIND_OPTIONS}
            value={values.kind}
          />

          <div className={styles.docRow}>
            <NewSelect
              autoSelectDefault={false}
              error={Boolean(errors.docType)}
              errorMessage={errors.docType}
              getOptionLabel={option => option.label}
              getOptionValue={option => option.value}
              id={id('docType')}
              name='docType'
              onValueChange={value => { if (value) {set('docType', String(value) as ThirdPartyDocType)} }}
              options={docOptions}
              style={FIELD_SELECT_STYLE}
              title='Documento'
              value={values.docType}
            />
            <InputHooks
              autoComplete='off'
              errorMessage={errors.docNumber ?? ''}
              id={id('docNumber')}
              info={values.docType === 'NIT' ? 'Sin puntos. Si lo pegas con guion, separamos el dígito.' : ''}
              inputMode={values.docType === 'NIT' || values.docType === 'CC' || values.docType === 'TI' ? 'numeric' : 'text'}
              name='docNumber'
              onBlur={() => touch('docNumber')}
              onChange={event => form.setDocNumber(event.target.value)}
              title={values.docType === 'NIT' ? 'NIT sin dígito*' : 'Número de documento*'}
              value={values.docNumber}
            />
            {values.docType === 'NIT' && (
              <div aria-live='polite' className={styles.dvField}>
                <InputHooks
                  disabled
                  errorMessage={errors.dv ?? ''}
                  id={id('dv')}
                  info={errors.dv ? '' : 'Automático'}
                  name='dv'
                  title='DV'
                  value={values.dv || dvPreview}
                />
              </div>
            )}
          </div>

          <div className={styles.row}>
            <InputHooks
              autoComplete='organization'
              errorMessage={errors.name ?? ''}
              id={id('name')}
              name='name'
              onBlur={() => touch('name')}
              onChange={event => set('name', event.target.value)}
              title={`${nameLabelOf(values.kind)}*`}
              value={values.name}
            />
            <InputHooks
              errorMessage={errors.tradeName ?? ''}
              id={id('tradeName')}
              name='tradeName'
              onBlur={() => touch('tradeName')}
              onChange={event => set('tradeName', event.target.value)}
              title='Nombre comercial'
              value={values.tradeName}
            />
          </div>

          <div className={styles.customerRow}>
            <CheckboxCube
              checked={values.isCustomer}
              id={`${formId}-isCustomer`}
              label='También es cliente'
              name='isCustomer'
              onChange={event => set('isCustomer', event.target.checked)}
              size='sm'
            />
            <span className={styles.hint}>Usa este mismo registro para venderle; no crees otro tercero.</span>
          </div>
        </section>

        <div className={styles.sections}>
          <Options
            active={form.openSections.has('contact')}
            endAdornment={<SectionSummary invalid={invalidIn('contact')} text={contactSummary(values, municipalityName)} />}
            handleClick={() => form.toggleSection('contact')}
            icon='IconPhone'
            label='Contacto y ubicación'
            overflowVisible
          >
            <div className={styles.sectionBody}>
              <div className={styles.row}>
                <InputHooks autoComplete='name' errorMessage={errors.contactName ?? ''} id={id('contactName')} name='contactName' onBlur={() => touch('contactName')} onChange={event => set('contactName', event.target.value)} title='Persona de contacto' value={values.contactName} />
                <InputHooks autoComplete='tel' errorMessage={errors.phone ?? ''} id={id('phone')} inputMode='tel' name='phone' onBlur={() => touch('phone')} onChange={event => set('phone', event.target.value)} title='Teléfono' type='tel' value={values.phone} />
              </div>
              <InputHooks autoComplete='email' errorMessage={errors.email ?? ''} id={id('email')} inputMode='email' name='email' onBlur={() => touch('email')} onChange={event => set('email', event.target.value)} title='Correo electrónico' type='email' value={values.email} />
              <div className={styles.row}>
                <div className={styles.field}>
                  <MunicipalityField
                    describedBy={`${id('municipalityCode')}-hint`}
                    error={errors.municipalityCode}
                    id={id('municipalityCode')}
                    onBlur={() => touch('municipalityCode')}
                    onChange={code => set('municipalityCode', code)}
                    onResolved={onResolvedMunicipality}
                    value={values.municipalityCode}
                  />
                  {!errors.municipalityCode && <p className={styles.hint} id={`${id('municipalityCode')}-hint`}>Busca por nombre; guardamos el código DIVIPOLA.</p>}
                </div>
                <InputHooks autoComplete='street-address' errorMessage={errors.address ?? ''} id={id('address')} name='address' onBlur={() => touch('address')} onChange={event => set('address', event.target.value)} title='Dirección' value={values.address} />
              </div>
            </div>
          </Options>

          <Options
            active={form.openSections.has('terms')}
            endAdornment={<SectionSummary invalid={invalidIn('terms')} text={termsSummary(values)} />}
            handleClick={() => form.toggleSection('terms')}
            icon='IconCalendar'
            label='Condiciones comerciales'
          >
            <div className={styles.sectionBody}>
              <PaymentTermField
                error={errors.paymentTermDays}
                id={id('paymentTermDays')}
                onBlur={() => touch('paymentTermDays')}
                onChange={value => set('paymentTermDays', value)}
                value={values.paymentTermDays}
              />
              <InputHooks
                as='textarea'
                errorMessage={errors.notes ?? ''}
                id={id('notes')}
                name='notes'
                onBlur={() => touch('notes')}
                onChange={event => set('notes', event.target.value)}
                range={{ min: 0, max: 500 }}
                title='Notas'
                value={values.notes}
              />
            </div>
          </Options>

          <Options
            active={form.openSections.has('tax')}
            endAdornment={<SectionSummary invalid={invalidIn('tax')} text={taxSummary(values)} />}
            handleClick={() => form.toggleSection('tax')}
            icon='IconInvoice'
            label='Responsabilidades del RUT'
          >
            <div className={styles.sectionBody}>
              <p className={styles.hint}>Copia lo que dice el RUT vigente del proveedor. Si no lo tienes, déjalas sin marcar y complétalas después.</p>
              <TaxFlagsField idPrefix={formId} onChange={(key, checked) => set(key, checked)} values={values} />
              {form.flagsChanged && (
                <div className={styles.taxChange}>
                  <AlertInfo
                    message='Las facturas anteriores conservan el perfil que tenían. Indica desde qué fecha aplica el cambio y por qué.'
                    size='sm'
                    title='Cambio tributario'
                    type='warning'
                  />
                  <div className={styles.row}>
                    <div className={styles.field}>
                      <InputDate
                        date={form.profileChange.validFrom ? new Date(`${form.profileChange.validFrom}T12:00:00`) : null}
                        id={id('validFrom')}
                        label='Vigente desde *'
                        onChange={date => form.setProfileChange({ validFrom: toIsoDate(date) })}
                        placeholder='Selecciona fecha'
                        style={{ width: '100%' }}
                        value={form.profileChange.validFrom ? new Date(`${form.profileChange.validFrom}T12:00:00`) : null}
                      />
                      {errors.validFrom && <p className={styles.error} role='alert'>{errors.validFrom}</p>}
                    </div>
                    <InputHooks
                      errorMessage={errors.reason ?? ''}
                      id={id('reason')}
                      name='reason'
                      onChange={event => form.setProfileChange({ reason: event.target.value })}
                      title='Motivo del cambio*'
                      value={form.profileChange.reason}
                    />
                  </div>
                </div>
              )}
              <ProfileHistory profiles={profiles} />
            </div>
          </Options>
        </div>
      </form>
    </AwesomeModal>
  )
}
