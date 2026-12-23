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
  isEmail,
  NewSelect,
  PhoneInput,
  StatusTag,
  Text
} from 'pkg-components'
import {
 type FormEvent, useContext, useEffect, useState 
} from 'react'
import { createPortal } from 'react-dom'

import { Context } from '../../../../context/Context'
import type { Role } from '../../types'
import {
 CHANNEL_LABEL, errorMessage, formatDateTime, SENDER_LABEL 
} from './labels'
import styles from './styles.module.css'
import { type SenderScope, WhatsappSenderPicker } from './WhatsappSenderPicker'

interface Props {
  show: boolean
  roles: Role[]
  /** Prefills the existing employee for a resend or a new invitation after revocation. */
  employee?: EmployeeMember | null
  onClose: () => void
  onCreateRole?: () => void
}

interface FormState {
  name: string
  email: string
  phone: string
  idRole: string
}

const EMPTY: FormState = { name: '', email: '', phone: '', idRole: '' }

/** La invitación dejó de estar pendiente antes de enviarse: su enlace no sirve y no se ofrece para copiar. */
const SETTLED: Partial<Record<InvitationDelivery['status'], { title: string, message: string, type: 'info' | 'warning' }>> = {
  REVOKED: {
    title: 'La invitación no se envió',
    message: 'La invitación fue reemplazada o revocada mientras se enviaba. Revisa el estado del empleado.',
    type: 'warning'
  },
  ACCEPTED: {
    title: 'El empleado ya aceptó la invitación',
    message: 'El empleado ya aceptó la invitación. No hace falta enviar otra.',
    type: 'info'
  }
}

export const InviteEmployeeModal = ({ show, roles, employee = null, onClose, onCreateRole }: Props) => {
  const resend = employee?.status === 'INVITED'
  const inviteAgain = employee?.status === 'REVOKED'
  const missingAssignableRoles = !resend && roles.length === 0
  const title = resend ? 'Reenviar invitación' : inviteAgain ? 'Volver a invitar' : 'Invitar empleado'
  const { sendNotification } = useContext(Context) as unknown as {
    sendNotification: (payload: { title: string, description: string, backgroundColor: string }) => void
  }
  const { invite, resend: resendInvitation, inviting } = useEmployeeActions()

  // Portal a <body>: dentro del layout, un ancestro con transform/overflow recortaba el modal fixed.
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])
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
          idRole: employee.role?.idRole ?? ''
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
      const email = form.email.trim()
      if (!email || isEmail(email)) {next.email = 'Ingresa un correo válido.'}
      if (!roles.some(role => role.idRole === form.idRole)) {next.idRole = 'Selecciona un rol asignable.'}
    }
    if (!form.phone || !phoneValid) {next.phone = 'Ingresa un número de WhatsApp válido.'}
    if (!sender) {next.sender = 'Selecciona un WhatsApp conectado.'}
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault()
    if (inviting || missingAssignableRoles || !validate()) {return}

    try {
      const delivery = resend && employee
        ? await resendInvitation(
            employee.eId,
            'WHATSAPP',
            sender,
            // Only when it was corrected in the form.
            form.phone && form.phone !== (employee.phone ? `+${employee.phone}` : '') ? form.phone : null
          )
        : (await invite({
            name: form.name.trim(),
            email: form.email.trim(),
            phone: form.phone.trim() || null,
            idRole: form.idRole,
            channel: 'WHATSAPP',
            sender
          })).delivery

      setResult(delivery)
      sendNotification({
        title: 'Invitación',
        description: SETTLED[delivery.status]?.title ?? (delivery.status === 'SENT' ? 'Invitación enviada.' : 'No se pudo enviar; comparte el enlace.'),
        backgroundColor: delivery.status === 'SENT' ? 'success' : 'warning'
      })
    } catch (error) {
      sendNotification({ title: 'Invitación', description: errorMessage(error), backgroundColor: 'error' })
    }
  }

  const close = () => {
    if (!inviting) {onClose()}
  }

  if (!mounted) return null

  return createPortal(
    <AwesomeModal
      footer={false}
      header
      customHeight='min-content'
      padding='var(--spacing-xl)'
      show={show}
      size={styles.invite_modal}
      title={title}
      zIndex={getGlobalStyle('--z-index-99999')}
      onCancel={close}
      onHide={close}
    >
      {result && SETTLED[result.status] ? (
        <div className={styles.result}>
          <Text as='h3' font='bold' size='lg'>
            {SETTLED[result.status]?.title}
          </Text>

          <AlertInfo message={SETTLED[result.status]?.message ?? ''} type={SETTLED[result.status]?.type ?? 'info'} />

          <div className={styles.form_actions}>
            <Button type='button' onClick={close}>Cerrar</Button>
          </div>
        </div>
      ) : result ? (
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
      ) : missingAssignableRoles ? (
        <div className={styles.invite_empty}>
          <div className={styles.invite_empty_content}>
            <div className={styles.invite_empty_hero}>
              <span className={styles.invite_empty_icon} aria-hidden='true'>
                <Icon color={getGlobalStyle('--color-icons-primary')} icon='IconShield' size={22} />
              </span>
              <div className={styles.invite_empty_title}>
                <StatusTag label='Falta un rol' size='sm' tone='review' />
                <Text as='h3' font='bold' size='lg'>Primero crea un rol</Text>
              </div>
            </div>
            <p className={styles.invite_empty_lead}>
              Cada empleado entra con un rol que define qué puede ver y hacer. Por ejemplo, un rol «Cajero» que solo vende y cobra.
            </p>
            <ol className={styles.invite_steps} id='invite-role-required'>
              <li>
                <span className={styles.invite_step_num} aria-hidden='true'>1</span>
                {onCreateRole
                  ? (
                    <button
                      type='button'
                      className={styles.invite_empty_link}
                      onClick={() => {
                        close()
                        onCreateRole()
                      }}
                    >
                      Crear un rol
                      <Icon color='currentColor' icon='IconLink' size={14} />
                    </button>
                  )
                  : <span>El propietario o un administrador crea un rol</span>}
              </li>
              <li>
                <span className={styles.invite_step_num} aria-hidden='true'>2</span>
                <span>Vuelve a invitar al empleado y asígnale ese rol</span>
              </li>
            </ol>
            <p className={styles.invite_empty_note}>
              SUPERADMIN no aparece porque es exclusivo del propietario: tiene acceso total y no se asigna a empleados.
            </p>
          </div>
          <div className={styles.form_actions}>
            <Button type='button' onClick={close}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <form className={styles.invite_form} noValidate onSubmit={event => { void handleSubmit(event) }}>
          {inviteAgain && (
            <AlertInfo message='Se generará un enlace nuevo. El enlace revocado sigue inválido.' type='info' />
          )}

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
                disabled={inviteAgain}
                email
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
                <span className={styles.required}> *</span>
              </label>
              <PhoneInput
                allowCountrySelection
                autoComplete='tel'
                defaultCountry='CO'
                id='invite-phone'
                name='phone'
                outputFormat='international'
                preferredCountries={['CO', 'MX', 'PE', 'EC', 'VE', 'US']}
                required
                showSearch
                value={form.phone}
                onChangeDetails={details => {
                  setPhoneValid(details.isValid)
                  update('phone', details.internationalNumber)
                }}
              />
              {errors.phone && <small className={styles.field_error} role='alert'>{errors.phone}</small>}
            </div>
          </div>

          <fieldset className={styles.channel_group}>
            <legend>Enviar invitación por</legend>
            <div className={styles.channel_options}>
              <button aria-pressed='true' className={`${styles.channel_option} ${styles.channel_selected}`} disabled={inviting} type='button'>
                <Icon color={getGlobalStyle('--color-icons-primary')} icon='IconWhatsApp' size={20} />
                {CHANNEL_LABEL.WHATSAPP}
              </button>
              <div className={styles.channel_unavailable}>
                <button aria-describedby='invite-email-unavailable' className={styles.channel_option} disabled type='button'>
                  <Icon color={getGlobalStyle('--color-icons-gray')} icon='IconEmail' size={20} />
                  {CHANNEL_LABEL.EMAIL}
                  <StatusTag className={styles.channel_status} label='Deshabilitado' size='sm' tone='review' />
                </button>
                <p className={`${styles.muted} ${styles.channel_note}`} id='invite-email-unavailable'>El envío por correo electrónico aún no está habilitado.</p>
              </div>
            </div>
          </fieldset>

          <div>
            <WhatsappSenderPicker disabled={inviting} value={sender} onChange={setSender} />
            {errors.sender && <small className={styles.field_error} role='alert'>{errors.sender}</small>}
          </div>

          <div className={styles.form_actions}>
            <Button disabled={inviting} type='button' onClick={close}>Cancelar</Button>
            <Button
              className={styles.invite_submit}
              disabled={inviting || missingAssignableRoles}
              loading={inviting}
              primary
              type='submit'
            >
              {resend ? 'Reenviar invitación' : inviteAgain ? 'Enviar nueva invitación' : 'Enviar invitación'}
            </Button>
          </div>
        </form>
      )}
    </AwesomeModal>,
    document.body
  )
}
