import type { EmployeeMember, useEmployeeInvitations } from 'npm-pkg-hook'
import { AwesomeModal, getGlobalStyle, Icon, StatusTag, Text } from 'pkg-components'

import { EmployeeActivity, HistoryTime } from './EmployeeActivity'
import { CHANNEL_LABEL, INVITATION_STATUS_LABEL, INVITATION_STATUS_TONE, SENDER_LABEL } from './labels'
import styles from './styles.module.css'

const senderLabel: Record<string, string> = { ...SENDER_LABEL, STORE: 'del comercio', USER: 'personal' }

type Props = Pick<ReturnType<typeof useEmployeeInvitations>, 'invitations' | 'loading' | 'error'> & {
  employee: EmployeeMember | null
  onClose: () => void
}

export function EmployeeHistoryModal({ employee, invitations, loading, error, onClose }: Props) {
  return (
    <AwesomeModal
      footer={false}
      header
      customHeight='min-content'
      padding='0'
      sizeIconClose={16}
      show={employee !== null}
      size={styles.history_modal}
      title='Historial del empleado'
      headerContent={<span className={styles.history_name}>{employee?.name || employee?.email}</span>}
      zIndex={getGlobalStyle('--z-index-99999')}
      onCancel={onClose}
      onHide={onClose}
    >
      <div className={styles.history_body}>
        <section aria-label='Invitaciones'>
          <Text as='h3' font='bold' size='lg'>Invitaciones</Text>
          {loading && <p className={styles.muted} role='status'>Cargando invitaciones…</p>}
          {error && <p className={styles.muted} role='alert'>No fue posible cargar las invitaciones.</p>}
          {!loading && !error && !invitations.length && <p className={styles.muted}>Sin invitaciones registradas.</p>}
          <ul className={styles.history}>
            {invitations.map(item => {
              const whatsapp = item.channel === 'WHATSAPP'
              const failed = Boolean(item.error) || item.status === 'FAILED'
              const sender = senderLabel[item.senderType] ?? item.senderType
              return <li key={item.idInvitation}>
                <span className={styles.history_icon} aria-hidden='true'>
                  <Icon icon={whatsapp ? 'IconWhatsApp' : 'IconEmail'} color='currentColor' size={18} />
                </span>
                <div className={styles.invitation_info}>
                  <div className={styles.history_heading}>
                    <strong>{CHANNEL_LABEL[item.channel]}{whatsapp && sender ? ' ' + sender : ''}</strong>
                    <StatusTag label={INVITATION_STATUS_LABEL[item.status] ?? item.status} hideIcon size='md' tone={INVITATION_STATUS_TONE[item.status] ?? 'expired'} />
                  </div>
                  <span>Para {whatsapp && !item.recipient.startsWith('+') ? '+' : ''}{item.recipient}</span>
                  {(failed || item.sentAt) && <span className={styles.history_delivery} data-failed={failed}>
                    <Icon icon={failed ? 'IconError' : 'IconMiniCheck'} color='currentColor' size={14} />
                    <span>{failed ? 'Envío fallido' : 'Mensaje enviado'}{item.error && ' · ' + item.error}</span>
                  </span>}
                </div>
                <HistoryTime at={item.sentAt ?? item.createdAt} />
              </li>
            })}
          </ul>
        </section>
        <section aria-label='Cambios'>
          <Text as='h3' font='bold' size='lg'>Cambios</Text>
          {employee && <EmployeeActivity eId={employee.eId} />}
        </section>
      </div>
    </AwesomeModal>
  )
}
