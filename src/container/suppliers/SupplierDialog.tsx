'use client'

import {
  THIRD_PARTY_DOC_TYPES,
  type ThirdParty,
  type ThirdPartyDocType,
  type ThirdPartyKind,
  useThirdPartyTaxProfiles
} from 'npm-pkg-hook'
import {
  AlertInfo,
  AwesomeModal,
  Button,
  Checkbox,
  Icon,
  InputDate,
  InputHooks,
  NewSelect,
  Stepper
} from 'pkg-components'
import {
  type FormEvent, type KeyboardEvent, useContext, useId, useMemo, useRef, useState
} from 'react'
import { createPortal } from 'react-dom'

import { Context } from '../../context/Context'
import { MunicipalityField } from './components/MunicipalityField'
import { PaymentTermField } from './components/PaymentTermField'
import { ProfileHistory } from './components/ProfileHistory'
import { SupplierReview } from './components/SupplierReview'
import { TaxFlagsField } from './components/TaxFlagsField'
import { FIELD_SELECT_STYLE } from './fieldStyles'
import {
  docTypeAllowed, nameLabelOf, previewNitDv, type SupplierFormValues
} from './form'
import {
  contactSummary, SUPPLIER_STEPS, type SupplierStep, taxSummary, termsSummary
} from './sections'
import styles from './SupplierForm.module.css'
import {
  fieldId, type SupplierSaveOutcome, useSupplierForm
} from './useSupplierForm'
import {
  SECTION_OF_FIELD, type SupplierField, type SupplierSection
} from './validation'

export type SupplierDialogState = { mode: 'create', /** Nombre ya conocido (p. ej. el que traía el archivo importado). */ name?: string } | { mode: 'edit', supplier: ThirdParty }
export type { SupplierSaveOutcome } from './useSupplierForm'

interface SupplierDialogProps {
  state: SupplierDialogState | null
  submitting: boolean
  canScheduleProfile?: boolean
  canReadProfiles?: boolean
  onClose: () => void
  onSubmit: (values: SupplierFormValues, supplier: ThirdParty | null) => Promise<SupplierSaveOutcome>
  onScheduleProfile: (supplier: ThirdParty, values: SupplierFormValues, validFrom: string, reason: string, correctsVersionId?: string | null) => Promise<boolean>
  /** Guardado confirmado por el backend (alta o edición), después de cerrar. */
  onSaved?: (values: SupplierFormValues, mode: SupplierDialogState['mode']) => void
  /** Capa del diálogo; necesaria cuando se abre desde otro modal, porque se monta en <body>. */
  zIndex?: string | number
}

const KIND_OPTIONS: ReadonlyArray<{ value: ThirdPartyKind, label: string, icon: string, hint: string }> = [
  { value: 'JURIDICA', label: 'Jurídica', icon: 'IconStore', hint: 'Empresa con NIT' },
  { value: 'NATURAL', label: 'Natural', icon: 'IconUser', hint: 'Persona con cédula o NIT' }
]

/** Etiquetas del selector de tipo de persona: icono + nombre; la pista queda como título accesible. */
const KIND_STEPS = KIND_OPTIONS.map(option => (
  <span className={styles.kindStep} key={option.value} title={option.hint}>
    <Icon color='currentColor' icon={option.icon} size={16} />
    {option.label}
  </span>
))

const toIsoDate = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/** Controles por los que avanza Enter: texto y combobox visibles, nunca casillas ni botones. */
const ENTER_TARGETS = 'input:not([type=checkbox]):not([type=radio]):not([readonly]):not([disabled]), [data-enter-nav]'

/**
 * Las pestañas permiten editar un dato concreto o avanzar paso a paso hasta la revisión.
 * El guardado rápido conserva el alta desde compras e importación con solo la identificación.
 */
export const SupplierDialog = ({
  state, submitting, onClose, onSubmit, onScheduleProfile, onSaved, canReadProfiles = true, canScheduleProfile = true, zIndex
}: SupplierDialogProps) => {
  const formId = useId().replace(/:/g, '')
  const supplier = state?.mode === 'edit' ? state.supplier : null
  const history = useThirdPartyTaxProfiles(canReadProfiles ? supplier?.id : null)
  const latestValidFrom = history.profiles.reduce((last, profile) => profile.validFrom > last ? profile.validFrom : last, supplier?.currentProfile?.validFrom ?? '')
  const versions = [...history.profiles].sort((a, b) => a.validFrom.localeCompare(b.validFrom))
  const lastVersion = versions[versions.length - 1] ?? null
  const [municipalityName, setMunicipalityName] = useState<string | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const { sendNotification } = useContext(Context)

  /** Avisa por qué no se avanzó: sección y primer error; el foco ya va al campo. */
  const notifyInvalid = (field: SupplierField, message: string, count: number): void => {
    const section = SUPPLIER_STEPS.find(item => item.id === SECTION_OF_FIELD[field])?.label ?? 'el formulario'
    const more = count > 1 ? ` (y ${count - 1} dato${count > 2 ? 's' : ''} más por revisar)` : ''
    sendNotification({ title: `Revisa ${section}`, description: `${message}${more}`, backgroundColor: 'warning' })
  }

  const form = useSupplierForm({
    formId,
    onInvalid: notifyInvalid,
    supplier,
    initialName: state?.mode === 'create' ? state.name : undefined,
    latestValidFrom,
    previousValidFrom: versions[versions.length - 2]?.validFrom,
    open: state !== null,
    onSubmit: values => onSubmit(values, supplier),
    onScheduleProfile: async (values, change) => supplier !== null && canScheduleProfile &&
      onScheduleProfile(supplier, values, change.validFrom, change.reason, change.correct ? lastVersion?.id ?? null : null),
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
  const stepIndex = SUPPLIER_STEPS.findIndex(item => item.id === form.step)
  const currentStep = SUPPLIER_STEPS[stepIndex]
  const previousStep = SUPPLIER_STEPS[stepIndex - 1]
  const nextStep = SUPPLIER_STEPS[stepIndex + 1]
  const summaries = {
    identity: <><span aria-hidden='true' className={styles.required}>*</span> Obligatorio</>,
    contact: contactSummary(values, municipalityName),
    terms: termsSummary(values),
    tax: taxSummary(values),
    review: null
  }

  const navigate = (next: SupplierStep, validateStep = false, keepTabFocus = false): void => {
    if (busy) {return}
    form.navigate(next, validateStep)
    if (body.current) {body.current.scrollTop = 0}
    if (!keepTabFocus) {body.current?.focus({ preventScroll: true })}
  }

  const submit = (event: FormEvent): void => {
    event.preventDefault()
    event.stopPropagation()
    if (!busy) {void form.submit()}
  }

  /** Enter avanza al siguiente campo o paso. Ctrl/⌘ + Enter conserva el guardado rápido. */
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
    if (next) {next.focus()} else if (nextStep) {navigate(nextStep.id, true)}
  }

  const validFrom = form.profileChange.validFrom ? new Date(`${form.profileChange.validFrom}T12:00:00`) : null
  const confirmLabel = form.pending ? 'Guardando…' : supplier ? 'Guardar cambios' : 'Guardar proveedor'

  const renderStep = () => {
    switch (form.step) {
      case 'identity':
        return (
          <>
            <Stepper
              active={Math.max(0, KIND_OPTIONS.findIndex(option => option.value === values.kind))}
              ariaLabel='Tipo de persona'
              disabled={busy}
              id={id('kind')}
              mode='simple'
              onClick={index => {
                const next = KIND_OPTIONS[index]?.value
                if (next && next !== values.kind) {form.setKind(next)}
              }}
              steps={KIND_STEPS}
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
                errorMessage={errors.docNumber ?? errors.dv ?? ''}
                id={id('docNumber')}
                inputMode={values.docType === 'NIT' || values.docType === 'CC' || values.docType === 'TI' ? 'numeric' : 'text'}
                name='docNumber'
                onBlur={() => { touch('docNumber'); touch('dv') }}
                onChange={event => form.setDocNumber(event.target.value)}
                title={values.docType === 'NIT' ? 'NIT sin dígito*' : 'Número de documento*'}
                value={values.docNumber}
              />
              {values.docType === 'NIT' && (
                <div aria-live='polite' className={styles.dvField}>
                  <InputHooks
                    disabled
                    id={id('dv')}
                    name='dv'
                    title='DV'
                    value={values.dv || dvPreview}
                  />
                </div>
              )}
            </div>

            {values.docType === 'NIT' && (
              <p className={styles.nitHint}>El dígito de verificación se calcula automáticamente. También puedes pegar el NIT con guion.</p>
            )}

            <div className={styles.row}>
              <InputHooks
                autoComplete={values.kind === 'JURIDICA' ? 'organization' : 'name'}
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
              <Checkbox
                checked={values.isCustomer}
                id={`${formId}-isCustomer`}
                label='También es cliente'
                name='isCustomer'
                onChange={event => set('isCustomer', event.target.checked)}
              />
              <span className={styles.hint}>Podrás venderle usando el mismo registro.</span>
            </div>
          </>
        )
      case 'contact':
        return (
          <>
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
                  onResolved={setMunicipalityName}
                  value={values.municipalityCode}
                />
                {!errors.municipalityCode && <p className={styles.hint} id={`${id('municipalityCode')}-hint`}>Busca por nombre y elige un municipio de la lista.</p>}
              </div>
              <InputHooks autoComplete='street-address' errorMessage={errors.address ?? ''} id={id('address')} name='address' onBlur={() => touch('address')} onChange={event => set('address', event.target.value)} title='Dirección' value={values.address} />
            </div>
          </>
        )
      case 'terms':
        return (
          <>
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
          </>
        )
      case 'tax':
        return (
          <>
            <p className={styles.hint}>{supplier && !canScheduleProfile
              ? 'Puedes consultar el perfil tributario. Necesitas permiso para programar cambios.'
              : 'Marca solo las responsabilidades que figuran en el RUT vigente del proveedor.'}</p>
            <TaxFlagsField disabled={Boolean(supplier && !canScheduleProfile)} idPrefix={formId} onChange={set} values={values} />
            {errors.simpleRegime && <p className={styles.error} role='alert'>{errors.simpleRegime}</p>}
            {form.flagsChanged && (
              <div className={styles.taxChange}>
                <AlertInfo
                  message='Las facturas anteriores conservan el perfil que tenían. Indica desde qué fecha aplica el cambio y por qué.'
                  size='sm'
                  title='Cambio tributario'
                  type='warning'
                />
                {lastVersion && (
                  <Checkbox
                    checked={form.profileChange.correct === true}
                    disabled={busy}
                    id={`${formId}-correct-profile`}
                    label={`Corregir la vigencia del ${lastVersion.validFrom} porque quedó mal registrada (solo si no tiene facturas)`}
                    name='correct-profile'
                    onChange={() => {
                      const correct = form.profileChange.correct !== true
                      form.setProfileChange({ correct, validFrom: correct ? lastVersion.validFrom : '' })
                    }}
                  />
                )}
                <div className={styles.row}>
                  <div className={styles.dateField} id={id('validFrom')}>
                    <InputDate
                      date={validFrom}
                      disabled={busy}
                      floating
                      id={`${id('validFrom')}-calendar`}
                      label='Vigente desde *'
                      onChange={date => form.setProfileChange({ validFrom: toIsoDate(date) })}
                      placeholder='Selecciona fecha'
                      style={{ width: '100%' }}
                      value={validFrom}
                    />
                    {errors.validFrom && <p className={styles.error} role='alert'>{errors.validFrom}</p>}
                  </div>
                  <InputHooks
                    errorMessage={errors.reason ?? ''}
                    id={id('reason')}
                    name='reason'
                    onBlur={() => touch('reason')}
                    onChange={event => form.setProfileChange({ reason: event.target.value })}
                    title='Motivo del cambio*'
                    value={form.profileChange.reason}
                  />
                </div>
              </div>
            )}
            {supplier && canReadProfiles && (
              <>
                {history.loading && <span className={styles.hint} role='status'>Consultando historial tributario…</span>}
                {history.errorMessage && (
                  <div className={styles.historyError} role='alert'>
                    No se pudo cargar el historial tributario.
                    <button onClick={() => { void history.refetch().catch(() => undefined) }} type='button'>Reintentar</button>
                  </div>
                )}
                <ProfileHistory profiles={history.profiles} />
              </>
            )}
          </>
        )
      case 'review':
        return <SupplierReview change={form.flagsChanged ? form.profileChange : null} onEdit={section => navigate(section)} values={values} />
    }
  }

  // Portal a <body>: una página con `container` (proveedores, órdenes, importación) atrapa el `position: fixed` del modal.
  return typeof document === 'undefined' ? null : createPortal(
    <AwesomeModal
      borderRadius='16px'
      customHeight='auto'
      footer={false}
      header
      onHide={onClose}
      padding={0}
      preventClose={busy}
      show={state !== null}
      size={styles.modal}
      timeOut={200}
      title={supplier ? 'Editar proveedor' : 'Nuevo proveedor'}
      zIndex={zIndex}
    >
      <form aria-busy={busy} className={styles.form} id={formId} noValidate onKeyDown={onKeyDown} onSubmit={submit}>
        <div className={styles.navigation}>
          <Stepper
            active={stepIndex}
            ariaLabel='Pasos del proveedor'
            disabled={busy}
            id={formId}
            mode='line'
            onClick={index => navigate(SUPPLIER_STEPS[index].id, false, true)}
            panelIds={SUPPLIER_STEPS.map(item => `${formId}-${item.id}`)}
            steps={SUPPLIER_STEPS.map(item => (
              <span key={item.id}>
                {item.label}
                {item.id !== 'review' && invalidIn(item.id) && (
                  <span className={styles.stepError}><span className={styles.srOnly}>Tiene datos por corregir</span></span>
                )}
              </span>
            ))}
          />
        </div>
        {form.generalError && (
          <div className={styles.generalError} role='alert'>
            <AlertInfo message={form.generalError} size='sm' title='Revisa el guardado' type='error' />
          </div>
        )}
        <div aria-label={currentStep.title} className={styles.body} ref={body} role='group' tabIndex={-1}>
          {SUPPLIER_STEPS.map((item, index) => (
            <div
              aria-labelledby={`${formId}-tab-${index}`}
              className={styles.panel}
              hidden={item.id !== form.step}
              id={`${formId}-${item.id}`}
              key={item.id}
              role='tabpanel'
            >
              {item.id === form.step && (
                <>
                  <div className={styles.stepHeader}>
                    <h3 className={styles.blockTitle}>{item.title}</h3>
                    <span className={styles.stepSummary}>{summaries[item.id]}</span>
                  </div>
                  <fieldset className={styles.fields} disabled={busy}>
                    {renderStep()}
                  </fieldset>
                </>
              )}
            </div>
          ))}
        </div>
        <footer className={styles.footer}>
          <button
            className={styles.back}
            disabled={busy}
            onClick={() => previousStep ? navigate(previousStep.id) : onClose()}
            type='button'
          >
            {previousStep ? 'Atrás' : 'Cancelar'}
          </button>
          <Button
            borderRadius='10px'
            className={nextStep ? styles.quickSave : styles.confirm}
            disabled={busy}
            primary={!nextStep}
            size='medium'
            styles={nextStep ? { color: 'var(--sf-text)' } : undefined}
            type='submit'
          >
            {confirmLabel}
          </Button>
          {nextStep && (
            <Button borderRadius='10px' className={styles.confirm} disabled={busy} onClick={() => navigate(nextStep.id, true)} primary size='medium' type='button'>
              {nextStep.id === 'review' ? 'Revisar' : 'Continuar'}
            </Button>
          )}
        </footer>
      </form>
    </AwesomeModal>,
    document.body
  )
}
