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
  Section,
  StatusTag,
  Table,
  Text,
  Tooltip
} from 'pkg-components'
import {
  useContext, useEffect, useMemo, useRef, useState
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
  INVITATION_STATUS_TONE,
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
  | { kind: 'suspend' | 'reactivate' | 'remove' | 'revoke' | 'unlock', employee: EmployeeMember }
  | null

const CONFIRM_COPY = {
  suspend: { title: 'Suspender acceso', body: 'El empleado no podrá ingresar al comercio hasta que lo reactives.', action: 'Suspender' },
  reactivate: { title: 'Reactivar acceso', body: 'El empleado recuperará el acceso con su rol actual.', action: 'Reactivar' },
  remove: { title: 'Quitar empleado', body: 'Se eliminará su acceso a este comercio. Su cuenta personal no se borra.', action: 'Quitar' },
  revoke: { title: 'Revocar invitación', body: 'El enlace enviado dejará de funcionar.', action: 'Revocar' },
  unlock: {
    title: 'Desbloquear acceso',
    body: 'Se reinician sus reintentos de contraseña y de códigos por WhatsApp. Hazlo solo si confirmaste con la persona que fue ella quien lo intentó. Queda registrado en el historial.',
    action: 'Desbloquear'
  }
}

const LOCK_REASON_LABEL: Record<string, string> = {
  PASSWORD_ATTEMPTS: 'demasiados intentos de contraseña',
  RECOVERY_CODES: 'demasiados códigos de recuperación por WhatsApp'
}

/** "42 min", "1 h 5 min", "menos de 1 min". */
export const formatRemaining = (ms: number): string => {
  const minutes = Math.ceil(ms / 60_000)
  if (minutes <= 1) {return ms < 60_000 ? 'menos de 1 min' : '1 min'}
  if (minutes < 60) {return `${minutes} min`}
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}

/** Locks still running at `now`. */
export const activeLocks = (employee: EmployeeMember, now: number) =>
  (employee.accessLocks ?? []).filter(lock => new Date(lock.retryAt).getTime() > now)

interface Props {
  roles: Role[]
}

interface EmployeeColumn {
  id: string
  key: string
  name: string
  width?: string
  justify?: 'flex-start' | 'flex-end' | 'center'
  sortable?: boolean
  draggable?: boolean
  resizable?: boolean
  arrow?: boolean
}

const BASE_COLUMNS: EmployeeColumn[] = [
  { id: 'employee', key: 'employee', name: 'Empleado', width: '2.2fr' },
  { id: 'role', key: 'role', name: 'Rol', width: '1fr' },
  { id: 'status', key: 'status', name: 'Estado', width: '0.8fr' },
  { id: 'invitation', key: 'invitation', name: 'Última invitación', width: '1.4fr' },
  { id: 'actions', key: 'actions', name: 'Acciones', width: '1.2fr', justify: 'flex-end' }
]

// Columnas fijas: sin ordenar, arrastrar ni redimensionar.
const COLUMNS: EmployeeColumn[] = BASE_COLUMNS.map(column => ({
  sortable: false, draggable: false, resizable: false, arrow: false, ...column
}))

const SKELETON_ROWS = Array.from({ length: 5 }, (_, index) => ({ eId: `skeleton-${index}`, __skeleton: true }))

/** Iniciales para el avatar ("Ana María" → "AM", "ana@x.com" → "AN"). */
const initialsOf = (value: string): string => {
  const words = value.split('@')[0].split(/[\s._-]+/).filter(Boolean)
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)
  return letters.toUpperCase()
}

/** Tono estable por empleado para el avatar. */
const hueOf = (seed: string): number => Array.from(seed).reduce((acc, char) => (acc * 31 + char.charCodeAt(0)) % 360, 7)

const RELATIVE = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })

/** "hace 2 horas", "ayer"… para fechas recientes; la fecha completa queda en el title. */
const relativeTime = (value?: string | null): string => {
  if (!value) {return ''}
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {return ''}
  const seconds = Math.round((date.getTime() - Date.now()) / 1000)
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]
  ]
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) {return RELATIVE.format(Math.round(seconds / size), unit)}
  }
  return 'hace un momento'
}

export const EmployeesPanel = ({ roles }: Props) => {
  const { can, isOwner: viewerIsOwner } = useAccess()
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

  const { employees: fetchedEmployees, pagination: fetchedPagination, loading } = useEmployeeMembers({
    search: search || undefined,
    status: status || undefined,
    page,
    max: PAGE_SIZE
  })

  // Conserva el último resultado mientras llega otra búsqueda/página: la tabla no
  // parpadea a "vacío"; se atenúa con una barra de progreso.
  const lastResult = useRef<{ employees: typeof fetchedEmployees, pagination: typeof fetchedPagination } | null>(null)
  if (!loading) {lastResult.current = { employees: fetchedEmployees, pagination: fetchedPagination }}
  const employees = loading && lastResult.current ? lastResult.current.employees : fetchedEmployees
  const pagination = loading && lastResult.current ? lastResult.current.pagination : fetchedPagination
  const initialLoading = loading && lastResult.current === null
  const employeesById = useMemo(() => new Map(employees.map(employee => [employee.eId, employee])), [employees])
  const refreshing = loading && lastResult.current !== null
  const typing = searchDraft.trim() !== search.trim()
  const hasFilters = search !== '' || status !== ''

  const actions = useEmployeeActions()

  // Reloj para la cuenta regresiva de los bloqueos (solo corre si hay alguno).
  const [now, setNow] = useState(() => Date.now())
  const hasLocks = employees.some(employee => (employee.accessLocks ?? []).length > 0)
  useEffect(() => {
    if (!hasLocks) {return}
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [hasLocks])

  const assignableRoles = useMemo(() => roles.filter(role => role.state === 1 && !isProtectedRole(role)), [roles])

  const [inviteTarget, setInviteTarget] = useState<EmployeeMember | null | undefined>(undefined)
  const [roleTarget, setRoleTarget] = useState<EmployeeMember | null>(null)
  const [newRole, setNewRole] = useState('')
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [historyTarget, setHistoryTarget] = useState<EmployeeMember | null>(null)
  const [showStoreActivity, setShowStoreActivity] = useState(false)
  const [accessTarget, setAccessTarget] = useState<EmployeeMember | null>(null)
  const { invitations, loading: historyLoading } = useEmployeeInvitations(historyTarget?.eId, !historyTarget)

  // Fila con una acción en curso (cambiar rol, suspender, quitar…).
  const busyId = actions.loading ? (confirm?.employee.eId ?? roleTarget?.eId ?? null) : null

  const clearFilters = () => {
    setSearchDraft('')
    setSearch('')
    setStatus('')
    setPage(1)
  }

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
      if (kind === 'unlock') {await actions.unlockAccess(employee.eId)}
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
    const who = employee.name ?? employee.email ?? 'empleado'
    const unlock = viewerIsOwner && activeLocks(employee, now).length > 0
      ? (
        <Tooltip key='unlock' text='Desbloquear acceso (reinicia sus reintentos)' position='top' hover>
          <button
            aria-label={`Desbloquear acceso: ${who}`}
            className={styles.icon_action}
            type='button'
            onClick={() => setConfirm({ kind: 'unlock', employee })}
          >
            <Icon color={getGlobalStyle('--color-icons-gray')} icon='IconFingerPrint' size={18} />
          </button>
        </Tooltip>
      )
      : null

    if (employee.isOwner || employee.isSelf) {
      return unlock ? <fieldset className={styles.row_actions} disabled={busyId === employee.eId}>{unlock}</fieldset> : null
    }

    const action = (
      key: string,
      label: string,
      icon: string,
      onClick: () => void,
      tone: 'default' | 'danger' = 'default'
    ) => (
      <Tooltip key={key} text={label} position='top' hover>
        <button
          aria-label={`${label}: ${who}`}
          className={`${styles.icon_action} ${tone === 'danger' ? styles.icon_action_danger : ''}`}
          type='button'
          onClick={onClick}
        >
          <Icon
            color={getGlobalStyle(tone === 'danger' ? '--color-icons-error' : '--color-icons-gray')}
            icon={icon}
            size={18}
          />
        </button>
      </Tooltip>
    )

    return (
      <fieldset className={styles.row_actions} disabled={busyId === employee.eId}>
        {unlock}
        {employee.status === 'INVITED' && canInvite && action('resend', 'Reenviar invitación', 'IconSendMessage', () => setInviteTarget(employee))}
        {employee.status === 'INVITED' && canUpdate && action('revoke', 'Revocar invitación', 'IconCancel', () => setConfirm({ kind: 'revoke', employee }), 'danger')}
        {employee.status !== 'INVITED' && canUpdate && action('role', 'Cambiar rol', 'IconShield', () => { setRoleTarget(employee); setNewRole(employee.role?.idRole ?? '') })}
        {employee.status === 'ACTIVE' && canUpdate && action('access', 'Acceso temporal (QR)', 'IconQrCode', () => setAccessTarget(employee))}
        {employee.status === 'ACTIVE' && canUpdate && action('suspend', 'Suspender acceso', 'IconLock', () => setConfirm({ kind: 'suspend', employee }))}
        {employee.status === 'SUSPENDED' && canUpdate && action('reactivate', 'Reactivar acceso', 'IconReload', () => setConfirm({ kind: 'reactivate', employee }))}
        {canDelete && employee.status !== 'INVITED' && action('remove', 'Quitar del comercio', 'IconDelete', () => setConfirm({ kind: 'remove', employee }), 'danger')}
      </fieldset>
    )
  }

  const renderCell = (columnKey: string, employee: EmployeeMember) => {
    switch (columnKey) {
      case 'employee': {
        // Sin nombre: se usa la parte local del correo y el correo completo va debajo.
        const display = employee.name || employee.email?.split('@')[0] || '—'
        const contact = [employee.email, employee.phone ? `+${employee.phone}` : null]
          .filter(Boolean)
          .join(' · ')
        return (
          <div className={styles.person}>
            <span
              aria-hidden='true'
              className={styles.avatar}
              style={{ '--avatar-hue': hueOf(employee.eId) } as React.CSSProperties}
            >
              {initialsOf(display)}
            </span>
            <span className={styles.person_text}>
              <span className={styles.person_name}>
                <Text customSize='0.875rem' truncate weight={600}>{display}</Text>
                {employee.isSelf && <span className={styles.badge}>Tú</span>}
                {employee.isOwner && <span className={`${styles.badge} ${styles.badge_owner}`}>Propietario</span>}
              </span>
              {contact !== '' && <Text color='gray-dark' customSize='0.75rem' truncate>{contact}</Text>}
            </span>
          </div>
        )
      }
      case 'role':
        return employee.role?.name
          ? <span className={styles.role_pill}>{employee.role.name}</span>
          : <span className={styles.muted}>Sin rol</span>
      case 'status': {
        const statusInfo = EMPLOYEE_STATUS_LABEL[employee.status] ?? EMPLOYEE_STATUS_LABEL.ACTIVE
        const locks = activeLocks(employee, now)
        if (locks.length === 0) {
          return <StatusTag label={statusInfo.label} size='sm' tone={statusInfo.tone} />
        }
        const until = Math.max(...locks.map(lock => new Date(lock.retryAt).getTime()))
        const reasons = locks.map(lock => LOCK_REASON_LABEL[lock.reason] ?? lock.reason).join(' y ')
        return (
          <div className={styles.status_stack}>
            <StatusTag label={statusInfo.label} size='sm' tone={statusInfo.tone} />
            <span
              className={styles.lock_hint}
              title={`Bloqueado por ${reasons}. Puede reintentar en ${formatRemaining(until - now)}. Ingresar con Google sigue disponible.`}
            >
              <StatusTag label={`Bloqueado · ${formatRemaining(until - now)}`} size='sm' tone='failed' />
            </span>
          </div>
        )
      }
      case 'invitation': {
        const invitation = employee.lastInvitation
        if (!invitation) {return <span className={styles.muted}>—</span>}
        const sentAt = invitation.sentAt ?? invitation.createdAt
        return (
          <button
            className={styles.invitation}
            title={`Ver historial · ${formatDateTime(sentAt)}`}
            type='button'
            onClick={() => setHistoryTarget(employee)}
          >
            <Icon
              color={getGlobalStyle('--color-icons-gray')}
              icon={invitation.channel === 'WHATSAPP' ? 'IconWhatsApp' : 'IconEmail'}
              size={16}
            />
            <span className={styles.person_text}>
              <Text customSize='0.8125rem' truncate weight={500}>
                {CHANNEL_LABEL[invitation.channel]} · {INVITATION_STATUS_LABEL[invitation.status] ?? invitation.status}
              </Text>
              <Text color='gray-dark' customSize='0.6875rem' truncate>{relativeTime(sentAt)}</Text>
            </span>
          </button>
        )
      }
      case 'actions':
        return renderActions(employee)
      default:
        return null
    }
  }

  const renderBody = (rows: unknown[], tableTitles: unknown[]) => {
    const columns = tableTitles as EmployeeColumn[]
    return (rows as Array<EmployeeMember & { __skeleton?: boolean }>).map(row => {
      if (row.__skeleton) {
        return (
          <Section aria-hidden='true' className={styles.skeleton_row} columnWidth={columns} key={row.eId} odd>
            {columns.map(column => (
              <div className={styles.cell} key={column.id} style={{ justifyContent: column.justify ?? 'flex-start' }}>
                {column.key === 'employee'
                  ? (
                    <div className={styles.person}>
                      <span className={`${styles.skeleton} ${styles.skeleton_avatar}`} />
                      <span className={styles.person_text}>
                        <span className={styles.skeleton} style={{ width: '9rem' }} />
                        <span className={styles.skeleton} style={{ width: '6rem' }} />
                      </span>
                    </div>
                    )
                  : <span className={`${styles.skeleton} ${column.key === 'status' ? styles.skeleton_pill : ''}`} style={{ width: column.key === 'status' ? undefined : '60%' }} />}
              </div>
            ))}
          </Section>
        )
      }
      const employee = employeesById.get(row.eId) ?? row
      const busy = busyId === employee.eId
      return (
        <Section
          aria-busy={busy}
          className={busy ? styles.row_busy : undefined}
          columnWidth={columns}
          key={employee.eId}
          odd
        >
          {columns.map(column => (
            <div
              className={styles.cell}
              data-column-id={column.id}
              key={column.id}
              role='gridcell'
              style={{ justifyContent: column.justify ?? 'flex-start' }}
            >
              {renderCell(column.key, employee)}
            </div>
          ))}
        </Section>
      )
    })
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

      <div className={styles.results_bar} aria-live='polite'>
        <span className={styles.muted}>
          {typing || loading
            ? (typing || search ? 'Buscando…' : 'Cargando…')
            : `${pagination.totalRecords} ${pagination.totalRecords === 1 ? 'empleado' : 'empleados'}${hasFilters ? ' encontrados' : ''}`}
        </span>
        {(typing || loading) && <span className={styles.spinner} aria-hidden='true' />}
      </div>

      <div className={styles.table_card} aria-busy={loading}>
        {refreshing && <div className={styles.progress} role='progressbar' aria-label='Actualizando empleados' />}
        <div className={refreshing ? styles.tbody_refreshing : undefined}>
          <Table
            autoDetectColumnTypes={false}
            checkbox={false}
            data={initialLoading ? SKELETON_ROWS : employees}
            enableColumnDrag={false}
            enableColumnFormatting={false}
            enableColumnResize={false}
            enableKeyboardNav
            header
            loading={false}
            pointer={false}
            renderBody={renderBody}
            reorderBodyChildren={false}
            titles={COLUMNS}
          />
        </div>

        {!loading && employees.length === 0 && (
          <div className={styles.empty_state} aria-live='polite'>
            <Text align='center' as='p' font='bold' size='md'>{hasFilters ? 'Sin resultados' : 'No hay empleados'}</Text>
            <span className={styles.muted}>
              {hasFilters
                ? 'Ningún empleado coincide con la búsqueda o el estado seleccionado.'
                : canInvite ? 'Invita a tu equipo por correo o WhatsApp.' : 'Aún no hay empleados en este comercio.'}
            </span>
            {hasFilters && (
              <Button type='button' onClick={clearFilters}>Limpiar filtros</Button>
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
                <span className={styles.history_heading}>
                  <strong>{CHANNEL_LABEL[item.channel]}</strong>
                  <StatusTag
                    label={INVITATION_STATUS_LABEL[item.status] ?? item.status}
                    size='sm'
                    tone={INVITATION_STATUS_TONE[item.status] ?? 'expired'}
                  />
                </span>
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
        padding='0'
        show={showStoreActivity}
        size={styles.activity_modal}
        title='Historial de cambios en empleados'
        zIndex={getGlobalStyle('--z-index-99999')}
        onCancel={() => setShowStoreActivity(false)}
        onHide={() => setShowStoreActivity(false)}
      >
        {showStoreActivity && (
          <div className={styles.store_activity}>
            <EmployeeActivity />
          </div>
        )}
      </AwesomeModal>

      <AccessQrModal employee={accessTarget} onClose={() => setAccessTarget(null)} />
    </section>
  )
}
