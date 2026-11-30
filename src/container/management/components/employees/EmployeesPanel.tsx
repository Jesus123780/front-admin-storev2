'use client'

import {
  type EmployeeMember,
  type EmployeeStatus,
  useEmployeeActions,
  useEmployeeInvitations,
  useEmployeeMembers
} from 'npm-pkg-hook'
import {
  AwesomeModal,
  Button,
  getGlobalStyle,
  Icon,
  InputHooks,
  NewSelect,
  Pagination,
  Tag,
  Text
} from 'pkg-components'
import {
 useContext, useEffect, useMemo, useState 
} from 'react'

import { useAccess } from '../../../../context/AccessContext'
import { Context } from '../../../../context/Context'
import { buildPaginationItems, isProtectedRole } from '../../helpers'
import type { Role } from '../../types'
import { AccessQrModal } from './AccessQrModal'
import { EmployeeActivity } from './EmployeeActivity'
import { InviteEmployeeModal } from './InviteEmployeeModal'
import {
  CHANNEL_LABEL,
  EMPLOYEE_STATUS_LABEL,
  errorMessage,
  formatDateTime,
  INVITATION_STATUS_LABEL,
  SENDER_LABEL
} from './labels'
import styles from './styles.module.css'

const PAGE_SIZE = 20

const STATUS_OPTIONS = [
  { value: '', name: 'Todos los estados' },
  { value: 'ACTIVE', name: 'Activos' },
  { value: 'INVITED', name: 'Invitados' },
  { value: 'SUSPENDED', name: 'Suspendidos' }
]

type Confirm =
  | { kind: 'suspend' | 'reactivate' | 'remove' | 'revoke', employee: EmployeeMember }
  | null

const CONFIRM_COPY = {
  suspend: { title: 'Suspender acceso', body: 'El empleado no podrá ingresar al comercio hasta que lo reactives.', action: 'Suspender' },
  reactivate: { title: 'Reactivar acceso', body: 'El empleado recuperará el acceso con su rol actual.', action: 'Reactivar' },
  remove: { title: 'Quitar empleado', body: 'Se eliminará su acceso a este comercio. Su cuenta personal no se borra.', action: 'Quitar' },
  revoke: { title: 'Revocar invitación', body: 'El enlace enviado dejará de funcionar.', action: 'Revocar' }
}

interface Props {
  roles: Role[]
}

export const EmployeesPanel = ({ roles }: Props) => {
  const { can } = useAccess()
  const { sendNotification } = useContext(Context) as unknown as {
    sendNotification: (payload: { title: string, description: string, backgroundColor: string }) => void
  }

  const [searchDraft, setSearchDraft] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<EmployeeStatus | ''>('')
  const [page, setPage] = useState(1)

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchDraft.trim()
      if (next !== search) { setSearch(next); setPage(1) }
    }, 350)
    return () => { clearTimeout(timer) }
  }, [searchDraft, search])

  const { employees, pagination, loading } = useEmployeeMembers({
    search: search || undefined,
    status: status || undefined,
    page,
    max: PAGE_SIZE
  })

  const actions = useEmployeeActions()

  const assignableRoles = useMemo(() => roles.filter(role => role.state === 1 && !isProtectedRole(role)), [roles])

  const [inviteTarget, setInviteTarget] = useState<EmployeeMember | null | undefined>(undefined)
  const [roleTarget, setRoleTarget] = useState<EmployeeMember | null>(null)
  const [newRole, setNewRole] = useState('')
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [historyTarget, setHistoryTarget] = useState<EmployeeMember | null>(null)
  const [showStoreActivity, setShowStoreActivity] = useState(false)
  const [accessTarget, setAccessTarget] = useState<EmployeeMember | null>(null)
  const { invitations, loading: historyLoading } = useEmployeeInvitations(historyTarget?.eId, !historyTarget)

  const canInvite = can('employees', 'create')
  const canUpdate = can('employees', 'update')
  const canDelete = can('employees', 'delete')

  const notifyError = (error: unknown) => {
    sendNotification({ title: 'Empleados', description: errorMessage(error), backgroundColor: 'error' })
  }

  const runConfirm = async () => {
    if (!confirm) {return}
    const { kind, employee } = confirm
    try {
      if (kind === 'suspend') {await actions.suspend([employee.eId])}
      if (kind === 'reactivate') {await actions.reactivate([employee.eId])}
      if (kind === 'remove') {await actions.remove([employee.eId])}
      if (kind === 'revoke') {await actions.revoke(employee.eId)}
      sendNotification({ title: 'Empleados', description: 'Cambios guardados.', backgroundColor: 'success' })
      setConfirm(null)
    } catch (error) {
      notifyError(error)
    }
  }

  const saveRole = async () => {
    if (!roleTarget || !newRole) {return}
    try {
      await actions.updateRole(roleTarget.eId, newRole)
      sendNotification({ title: 'Empleados', description: 'Rol actualizado.', backgroundColor: 'success' })
      setRoleTarget(null)
    } catch (error) {
      notifyError(error)
    }
  }

  const renderActions = (employee: EmployeeMember) => {
    if (employee.isOwner || employee.isSelf) {
      return <div className={styles.row_actions}><span className={styles.muted}>{employee.isOwner ? 'Propietario' : 'Tú'}</span></div>
    }

    return (
      <div className={styles.row_actions}>
        {employee.status === 'INVITED' && canInvite && (
          <Button type='button' onClick={() => setInviteTarget(employee)}>Reenviar</Button>
        )}
        {employee.status === 'INVITED' && canUpdate && (
          <Button type='button' onClick={() => setConfirm({ kind: 'revoke', employee })}>Revocar</Button>
        )}
        {employee.status !== 'INVITED' && canUpdate && (
          <Button type='button' onClick={() => { setRoleTarget(employee); setNewRole(employee.role?.idRole ?? '') }}>
            Cambiar rol
          </Button>
        )}
        {employee.status === 'ACTIVE' && canUpdate && (
          <Button type='button' onClick={() => setAccessTarget(employee)}>Acceso temporal</Button>
        )}
        {employee.status === 'ACTIVE' && canUpdate && (
          <Button type='button' onClick={() => setConfirm({ kind: 'suspend', employee })}>Suspender</Button>
        )}
        {employee.status === 'SUSPENDED' && canUpdate && (
          <Button type='button' onClick={() => setConfirm({ kind: 'reactivate', employee })}>Reactivar</Button>
        )}
        {canDelete && employee.status !== 'INVITED' && (
          <Button
            aria-label={`Quitar a ${employee.name ?? employee.email}`}
            styles={{ backgroundColor: 'transparent', border: 'none' }}
            type='button'
            onClick={() => setConfirm({ kind: 'remove', employee })}
          >
            <Icon color={getGlobalStyle('--color-icons-error')} icon='IconDelete' size={18} />
          </Button>
        )}
      </div>
    )
  }

  const totalPages = Math.max(1, pagination.totalPages)

  return (
    <section className={styles.panel} aria-label='Empleados'>
      <div className={styles.toolbar}>
        <div className={styles.filters}>
          <div className={styles.search}>
            <InputHooks
              autoComplete='off'
              marginBottom='none'
              name='employeeSearch'
              title='Buscar por nombre, correo o teléfono'
              value={searchDraft}
              onChange={event => setSearchDraft(event.target.value)}
            />
          </div>
          <div className={styles.status_filter}>
            <NewSelect
              id='employee-status'
              name='status'
              optionName='name'
              options={STATUS_OPTIONS}
              title='Estado'
              value={status}
              getOptionValue={option => (option as { value: string }).value}
              onChange={(event: { target?: { value?: unknown } }) => {
                setStatus(String(event?.target?.value ?? '') as EmployeeStatus | '')
                setPage(1)
              }}
            />
          </div>
        </div>

        <div className={styles.toolbar_actions}>
          <Button type='button' onClick={() => setShowStoreActivity(true)}>
            Historial de cambios
          </Button>
          {canInvite && (
            <Button primary type='button' onClick={() => setInviteTarget(null)}>
              Invitar empleado
            </Button>
          )}
        </div>
      </div>

      <div className={styles.table_card}>
        <div className={styles.table_scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope='col'>Empleado</th>
                <th scope='col'>Rol</th>
                <th scope='col'>Estado</th>
                <th scope='col'>Última invitación</th>
                <th scope='col'><span className={styles.visually_hidden}>Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {employees.map(employee => {
                const statusInfo = EMPLOYEE_STATUS_LABEL[employee.status] ?? EMPLOYEE_STATUS_LABEL.ACTIVE
                const invitation = employee.lastInvitation
                return (
                  <tr key={employee.eId}>
                    <th scope='row'>
                      <strong>{employee.name || employee.email || '—'}</strong>
                      <span className={styles.muted}>
                        {[employee.email, employee.phone ? `+${employee.phone}` : null].filter(Boolean).join(' · ')}
                      </span>
                    </th>
                    <td>{employee.role?.name ?? '—'}</td>
                    <td>
                      <Tag
                        backgroundColor={`${statusInfo.color}-light` as 'success-light'}
                        color={statusInfo.color === 'gray' ? 'gray' : 'white'}
                        label={statusInfo.label}
                        rounded='full'
                        size='sm'
                      />
                    </td>
                    <td>
                      {invitation ? (
                        <button className={styles.link_button} type='button' onClick={() => setHistoryTarget(employee)}>
                          {CHANNEL_LABEL[invitation.channel]} · {INVITATION_STATUS_LABEL[invitation.status] ?? invitation.status}
                          <span className={styles.muted}>{formatDateTime(invitation.sentAt ?? invitation.createdAt)}</span>
                        </button>
                      ) : <span className={styles.muted}>—</span>}
                    </td>
                    <td>{renderActions(employee)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {employees.length === 0 && (
          <div className={styles.empty_state} aria-live='polite'>
            <Text as='p' font='bold' size='md'>{loading ? 'Cargando empleados…' : 'No hay empleados'}</Text>
            {!loading && (
              <span className={styles.muted}>
                {canInvite ? 'Invita a tu equipo por correo o WhatsApp.' : 'Aún no hay empleados en este comercio.'}
              </span>
            )}
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className={styles.toolbar}>
          <span className={styles.muted}>{pagination.totalRecords} empleados · página {page} de {totalPages}</span>
          <Pagination
            currentPage={page}
            handleNextPage={() => setPage(Math.min(page + 1, totalPages))}
            handleOnClick={setPage}
            handlePrevPage={() => setPage(Math.max(page - 1, 1))}
            isVisableButtonLeft={page > 1}
            isVisableButtonRight={page < totalPages}
            isVisableButtons
            items={buildPaginationItems(totalPages)}
            loading={loading}
            size='sm'
          />
        </div>
      )}

      <InviteEmployeeModal
        employee={inviteTarget ?? null}
        roles={assignableRoles}
        show={inviteTarget !== undefined}
        onClose={() => setInviteTarget(undefined)}
      />

      {/* Change role */}
      <AwesomeModal
        customHeight='min-content'
        footer={false}
        header
        padding='var(--spacing-2xl)'
        show={roleTarget !== null}
        size='small'
        title='Cambiar rol'
        zIndex={getGlobalStyle('--z-index-99999')}
        onCancel={() => setRoleTarget(null)}
        onHide={() => setRoleTarget(null)}
      >
        <div className={styles.dialog}>
          <p className={styles.muted}>{roleTarget?.name ?? roleTarget?.email}</p>
          <NewSelect
            id='employee-role'
            name='idRole'
            optionName='name'
            options={assignableRoles as unknown as Array<Record<string, unknown>>}
            title='Nuevo rol'
            value={newRole}
            getOptionValue={option => String((option as unknown as Role).idRole ?? '')}
            onChange={(event: { target?: { value?: unknown } }) => setNewRole(String(event?.target?.value ?? ''))}
          />
          <div className={styles.form_actions}>
            <Button disabled={actions.loading} type='button' onClick={() => setRoleTarget(null)}>Cancelar</Button>
            <Button
              disabled={!newRole || newRole === roleTarget?.role?.idRole}
              loading={actions.loading}
              primary
              type='button'
              onClick={() => { void saveRole() }}
            >
              Guardar
            </Button>
          </div>
        </div>
      </AwesomeModal>

      {/* Confirmations */}
      <AwesomeModal
        customHeight='min-content'
        footer={false}
        header
        padding='var(--spacing-2xl)'
        show={confirm !== null}
        size='small'
        title={confirm ? CONFIRM_COPY[confirm.kind].title : ''}
        zIndex={getGlobalStyle('--z-index-99999')}
        onCancel={() => setConfirm(null)}
        onHide={() => setConfirm(null)}
      >
        {confirm && (
          <div className={styles.dialog}>
            <Text as='p' font='bold' size='md'>{confirm.employee.name ?? confirm.employee.email}</Text>
            <p className={styles.muted}>{CONFIRM_COPY[confirm.kind].body}</p>
            <div className={styles.form_actions}>
              <Button disabled={actions.loading} type='button' onClick={() => setConfirm(null)}>Cancelar</Button>
              <Button loading={actions.loading} primary type='button' onClick={() => { void runConfirm() }}>
                {CONFIRM_COPY[confirm.kind].action}
              </Button>
            </div>
          </div>
        )}
      </AwesomeModal>

      {/* Invitation history */}
      <AwesomeModal
        footer={false}
        header
        customHeight='min-content'
        padding='var(--spacing-xl)'
        show={historyTarget !== null}
        size={styles.modal_wide}
        title='Historial del empleado'
        zIndex={getGlobalStyle('--z-index-99999')}
        onCancel={() => setHistoryTarget(null)}
        onHide={() => setHistoryTarget(null)}
      >
        <div className={styles.dialog}>
          <p className={styles.muted}>{historyTarget?.name ?? historyTarget?.email}</p>
          {historyLoading && <p className={styles.muted}>Cargando…</p>}
          <Text as='h3' font='bold' size='md'>Invitaciones</Text>
          <ul className={styles.history}>
            {invitations.map(item => (
              <li key={item.idInvitation}>
                <strong>{CHANNEL_LABEL[item.channel]} · {INVITATION_STATUS_LABEL[item.status] ?? item.status}</strong>
                <span className={styles.muted}>
                  {item.channel === 'WHATSAPP' ? `De ${SENDER_LABEL[item.senderType] ?? item.senderType} a +${item.recipient}` : `A ${item.recipient}`}
                  {' · '}{formatDateTime(item.sentAt ?? item.createdAt)}
                </span>
                {item.error && <span className={styles.field_error}>{item.error}</span>}
              </li>
            ))}
          </ul>
          <Text as='h3' font='bold' size='md'>Cambios</Text>
          {historyTarget && <EmployeeActivity eId={historyTarget.eId} />}
        </div>
      </AwesomeModal>

      {/* Store-wide activity: who did what to which employee */}
      <AwesomeModal
        footer={false}
        header
        customHeight='min-content'
        padding='var(--spacing-xl)'
        show={showStoreActivity}
        size={styles.modal_wide}
        title='Historial de cambios en empleados'
        zIndex={getGlobalStyle('--z-index-99999')}
        onCancel={() => setShowStoreActivity(false)}
        onHide={() => setShowStoreActivity(false)}
      >
        {showStoreActivity && <EmployeeActivity />}
      </AwesomeModal>

      <AccessQrModal employee={accessTarget} onClose={() => setAccessTarget(null)} />
    </section>
  )
}
