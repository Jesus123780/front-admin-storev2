'use client'

import {
 type EmployeeMember, type InvitationDelivery, useEmployeeActions 
} from 'npm-pkg-hook'
import {
  AlertInfo,
  AwesomeModal,
  Button,
  CopyToClipboard,
  getGlobalStyle,
  Icon,
  InputHooks,
  NewSelect,
  PhoneInput,
  Text
} from 'pkg-components'
import {
 type FormEvent, useContext, useEffect, useState 
} from 'react'

import { Context } from '../../../../context/Context'
import type { Role } from '../../types'
import {
 CHANNEL_LABEL, errorMessage, formatDateTime, SENDER_LABEL 
} from './labels'
import styles from './styles.module.css'
import { type SenderScope, WhatsappSenderPicker } from './WhatsappSenderPicker'

type Channel = 'EMAIL' | 'WHATSAPP'

interface Props {
  show: boolean
  roles: Role[]
  /** When present the modal resends the invitation of this employee. */
  employee?: EmployeeMember | null
  onClose: () => void
}

interface FormState {
  name: string
  email: string
  phone: string
  idRole: string
  channel: Channel
}

const EMPTY: FormState = { name: '', email: '', phone: '', idRole: '', channel: 'EMAIL' }

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export const InviteEmployeeModal = ({ show, roles, employee = null, onClose }: Props) => {
  const resend = Boolean(employee)
  const { sendNotification } = useContext(Context) as unknown as {
    sendNotification: (payload: { title: string, description: string, backgroundColor: string }) => void
  }
  const { invite, resend: resendInvitation, inviting } = useEmployeeActions()

  const [form, setForm] = useState<FormState>(EMPTY)
  const [phoneValid, setPhoneValid] = useState(false)
  const [sender, setSender] = useState<SenderScope | null>(null)
  const [errors, setErrors] = useState<Partial<Record<keyof FormState | 'sender', string>>>({})
  const [result, setResult] = useState<InvitationDelivery | null>(null)

  useEffect(() => {
    if (!show) {return}
    setResult(null)
    setErrors({})
    setSender(null)
    setPhoneValid(Boolean(employee?.phone))
    setForm(employee
      ? {
          name: employee.name ?? '',
          email: employee.email ?? '',
          phone: employee.phone ? `+${employee.phone}` : '',
          idRole: employee.role?.idRole ?? '',
          channel: employee.lastInvitation?.channel ?? 'EMAIL'
        }
      : EMPTY)
  }, [show, employee])

  const update = (field: keyof FormState, value: string) => {
    setForm(previous => ({ ...previous, [field]: value }))
    setErrors(previous => ({ ...previous, [field]: undefined }))
  }

  const validate = (): boolean => {
    const next: typeof errors = {}
    if (!resend) {
      if (form.name.trim().length < 2) {next.name = 'Ingresa el nombre del empleado.'}
      if (!EMAIL_PATTERN.test(form.email.trim())) {next.email = 'Ingresa un correo válido.'}
      if (!form.idRole) {next.idRole = 'Selecciona un rol.'}
    }
    if (form.phone && !phoneValid) {next.phone = 'Revisa el número de WhatsApp.'}
    if (form.channel === 'WHATSAPP') {
      if (!form.phone || !phoneValid) {next.phone = 'Ingresa un número de WhatsApp válido.'}
      if (!sender) {next.sender = 'Selecciona un WhatsApp conectado.'}
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault()
    if (inviting || !validate()) {return}

    try {
      const delivery = resend && employee
        ? await resendInvitation(
            employee.eId,
            form.channel,
            form.channel === 'WHATSAPP' ? sender : null,
            // Only when it was corrected in the form.
            form.phone && form.phone !== (employee.phone ? `+${employee.phone}` : '') ? form.phone : null
          )
        : (await invite({
            name: form.name.trim(),
            email: form.email.trim(),
            phone: form.phone.trim() || null,
            idRole: form.idRole,
            channel: form.channel,
            sender: form.channel === 'WHATSAPP' ? sender : null
          })).delivery

      setResult(delivery)
      sendNotification({
        title: 'Invitación',
        description: delivery.status === 'SENT' ? 'Invitación enviada.' : 'No se pudo enviar; comparte el enlace.',
        backgroundColor: delivery.status === 'SENT' ? 'success' : 'warning'
      })
    } catch (error) {
      sendNotification({ title: 'Invitación', description: errorMessage(error), backgroundColor: 'error' })
    }
  }

  const close = () => {
    if (!inviting) {onClose()}
  }

  const phoneRequired = form.channel === 'WHATSAPP'

  return (
    <AwesomeModal
      footer={false}
      header
      customHeight='min-content'
      padding='var(--spacing-xl)'
      show={show}
      size={styles.modal_wide}
      title={resend ? 'Reenviar invitación' : 'Invitar empleado'}
      zIndex={getGlobalStyle('--z-index-99999')}
      onCancel={close}
      onHide={close}
    >
      {result ? (
        <div className={styles.result}>
          <div className={result.status === 'SENT' ? styles.result_icon_ok : styles.result_icon_fail} aria-hidden='true'>
            <Icon
              color={getGlobalStyle(result.status === 'SENT' ? '--color-icons-success' : '--color-icons-warning')}
              icon={result.status === 'SENT' ? 'IconMiniCheck' : 'IconWarning'}
              size={28}
            />
          </div>

          <Text as='h3' font='bold' size='lg'>
            {result.status === 'SENT' ? 'Invitación enviada' : 'No pudimos enviar la invitación'}
          </Text>

          <p className={styles.muted}>
            {result.status === 'SENT'
              ? `Enviada por ${CHANNEL_LABEL[result.channel]}${result.channel === 'WHATSAPP' ? ` desde ${SENDER_LABEL[result.senderType] ?? ''}` : ''}. Vence el ${formatDateTime(result.expiresAt)}.`
              : result.error ?? 'Intenta por otro canal o comparte el enlace manualmente.'}
          </p>

          {/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?=[:/]|$)/i.test(result?.inviteUrl ?? '') && (
            <p className={styles.muted}>Este enlace solo abre en el POS. Activa el acceso en el menú Red local y genera un enlace nuevo.</p>
          )}

          <div className={styles.copy_box}>
            <span className={styles.muted}>Enlace de activación (un solo uso):</span>
            <CopyToClipboard copiedMessage='Enlace copiado' label='Copiar enlace' text={result.inviteUrl} />
          </div>

          <div className={styles.form_actions}>
            <Button type='button' onClick={close}>Cerrar</Button>
          </div>
        </div>
      ) : (
        <form className={styles.invite_form} noValidate onSubmit={event => { void handleSubmit(event) }}>
          {!resend && (
            <div className={styles.form_grid}>
              <InputHooks
                autoComplete='off'
                error={Boolean(errors.name)}
                marginBottom='none'
                messageError={errors.name}
                name='name'
                required
                title='Nombre'
                value={form.name}
                onChange={event => update('name', event.target.value)}
              />
              <InputHooks
                autoComplete='off'
                error={Boolean(errors.email)}
                marginBottom='none'
                messageError={errors.email}
                name='email'
                required
                title='Correo electrónico'
                type='email'
                value={form.email}
                onChange={event => update('email', event.target.value)}
              />
            </div>
          )}

          {resend && employee && (
            <AlertInfo
              message={`${employee.name ?? employee.email} · ${employee.role?.name ?? ''}. Puedes corregir el número antes de reenviar; el enlace anterior dejará de funcionar.`}
              type='info'
            />
          )}

          <div className={styles.form_grid}>
            {!resend && roles.length === 0 && (
              <AlertInfo
                message='Aún no hay roles asignables. Crea un rol en la pestaña Roles (el SUPERADMIN es exclusivo del propietario).'
                type='warning'
              />
            )}

            {!resend && roles.length > 0 && (
              <div>
                <NewSelect
                  id='invite-role'
                  name='idRole'
                  optionName='name'
                  options={roles as unknown as Array<Record<string, unknown>>}
                  title='Rol'
                  value={form.idRole}
                  getOptionValue={option => String((option as unknown as Role)?.idRole ?? '')}
                  onChange={(event: { target?: { value?: unknown } }) => update('idRole', String(event?.target?.value ?? ''))}
                />
                {errors.idRole && <small className={styles.field_error} role='alert'>{errors.idRole}</small>}
              </div>
            )}

            <div className={styles.field}>
              <label className={styles.field_label} htmlFor='invite-phone'>
                WhatsApp del empleado
                {phoneRequired && <span className={styles.required}> *</span>}
              </label>
              <PhoneInput
                allowCountrySelection
                autoComplete='tel'
                defaultCountry='CO'
                id='invite-phone'
                name='phone'
                outputFormat='international'
                preferredCountries={['CO', 'MX', 'PE', 'EC', 'VE', 'US']}
                required={phoneRequired}
                showSearch
                value={form.phone}
                onChangeDetails={details => {
                  setPhoneValid(details.isValid)
                  update('phone', details.internationalNumber)
                }}
              />
              {errors.phone
                ? <small className={styles.field_error} role='alert'>{errors.phone}</small>
                : !phoneRequired && <small className={styles.muted}>Opcional. Necesario para invitar por WhatsApp.</small>}
            </div>
          </div>

          <fieldset className={styles.channel_group}>
            <legend>Enviar invitación por</legend>
            <div className={styles.channel_options}>
              {(['EMAIL', 'WHATSAPP'] as Channel[]).map(channel => (
                <button
                  aria-pressed={form.channel === channel}
                  className={[styles.channel_option, form.channel === channel ? styles.channel_selected : ''].filter(Boolean).join(' ')}
                  disabled={inviting}
                  key={channel}
                  type='button'
                  onClick={() => update('channel', channel)}
                >
                  <Icon
                    color={getGlobalStyle(form.channel === channel ? '--color-icons-primary' : '--color-icons-gray')}
                    icon={channel === 'EMAIL' ? 'IconEmail' : 'IconWhatsApp'}
                    size={20}
                  />
                  {CHANNEL_LABEL[channel]}
                </button>
              ))}
            </div>
          </fieldset>

          {form.channel === 'WHATSAPP' && (
            <div>
              <WhatsappSenderPicker disabled={inviting} value={sender} onChange={setSender} />
              {errors.sender && <small className={styles.field_error} role='alert'>{errors.sender}</small>}
            </div>
          )}

          <div className={styles.form_actions}>
            <Button disabled={inviting} type='button' onClick={close}>Cancelar</Button>
            <Button loading={inviting} primary type='submit'>
              {resend ? 'Reenviar invitación' : 'Enviar invitación'}
            </Button>
          </div>
        </form>
      )}
    </AwesomeModal>
  )
}
