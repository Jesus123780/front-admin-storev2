'use client'

import { useRouter } from 'next/navigation'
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
  CopyToClipboard,
  EmptyData,
  FeatureEligibilityNotice,
  getGlobalStyle,
  Icon,
  NewSelect,
  Pagination,
  SearchBar,
  Section,
  StatusTag,
  Table,
  Tag,
  Text
} from 'pkg-components'
import {
  useContext, useEffect, useMemo, useRef, useState
} from 'react'
import { createPortal } from 'react-dom'

import { useFeatureAvailability } from '@/container/rewards/FeatureGate'

import { useAccess } from '../../../../context/AccessContext'
import { Context } from '../../../../context/Context'
import { buildPaginationItems, isProtectedRole } from '../../helpers'
import type { Role } from '../../types'
import { AccessQrModal } from './AccessQrModal'
import { EmployeeActionButton, type EmployeeRowAction } from './EmployeeActionButton'
import { EmployeeActivity } from './EmployeeActivity'
import { EmployeeHistoryModal } from './EmployeeHistoryModal'
import { InviteEmployeeModal } from './InviteEmployeeModal'
import {
  CHANNEL_LABEL,
  EMPLOYEE_STATUS_LABEL,
  errorMessage,
  formatDateTime,
  INVITATION_STATUS_LABEL
} from './labels'
import styles from './styles.module.css'

const PAGE_SIZE = 20
const TABLE_MIN_WIDTH = 920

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

/** "Quedan 2 de 3 envíos esta hora" / "Sin envíos · disponible en 42 min". Null when the server sends no quota. */
export const invitationQuotaLabel = (employee: EmployeeMember, now: number): { text: string, exhausted: boolean } | null => {
  const quota = employee.invitationQuota
  if (!quota) {return null}
  const retryAt = quota.nextAvailableAt ? new Date(quota.nextAvailableAt).getTime() : 0
  if (quota.remaining > 0 || retryAt <= now) {
    // A slot that already freed up counts as available even before the next refetch.
    const remaining = Math.max(quota.remaining, 1)
    return { text: `${remaining === 1 ? 'Queda 1' : `Quedan ${remaining}`} de ${quota.limit} envíos esta hora`, exhausted: false }
  }
  return { text: `Sin envíos · disponible en ${formatRemaining(retryAt - now)}`, exhausted: true }
}

/** Locks still running at `now`. */
export const activeLocks = (employee: EmployeeMember, now: number) =>
  (employee.accessLocks ?? []).filter(lock => new Date(lock.retryAt).getTime() > now)

interface Props {
  roles: Role[]
  onCreateRole?: () => void
}

interface EmployeeColumn {
  id: string
  key: string
  name: string
  width?: string
  minWidth?: number
  justify?: 'flex-start' | 'flex-end' | 'center'
  sortable?: boolean
  draggable?: boolean
  resizable?: boolean
  arrow?: boolean
}

const BASE_COLUMNS: EmployeeColumn[] = [
  { id: 'employee', key: 'employee', name: 'Empleado', width: '2.2fr' },
  { id: 'role', key: 'role', name: 'Rol', width: '1fr' },
  { id: 'status', key: 'status', name: 'Estado', width: '0.8fr', minWidth: 132 },
  { id: 'invitation', key: 'invitation', name: 'Última invitación', width: '1.4fr', minWidth: 164 },
  { id: 'actions', key: 'actions', name: 'Acciones', width: '216px', justify: 'flex-start' }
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

export const EmployeesPanel = ({ roles, onCreateRole }: Props) => {
  const router = useRouter()
  const { can, isOwner: viewerIsOwner } = useAccess()
  const { sendNotification } = useContext(Context) as unknown as {
    sendNotification: (payload: { title: string, description: string, backgroundColor: string }) => void
  }

  const list = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(true)
  useEffect(() => {
    const container = list.current
    if (!container) {return}
    const measure = () => setCompact(container.offsetWidth < TABLE_MIN_WIDTH)
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  const [searchDraft, setSearchDraft] = useState('')
  const [searchResetKey, setSearchResetKey] = useState(0)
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

  const { employees: fetchedEmployees, pagination: fetchedPagination, loading, refetch: refreshEmployees } = useEmployeeMembers({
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
  // Countdowns on screen: access locks and exhausted invitation quotas.
  const hasLocks = employees.some(employee =>
    (employee.accessLocks ?? []).length > 0 || Boolean(employee.invitationQuota?.nextAvailableAt))
  useEffect(() => {
    if (!hasLocks) {return}
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [hasLocks])

  // A lock can start or clear on another device while this list is open.
  useEffect(() => {
    let refreshingLocks = false
    const refreshLocks = async () => {
      if (refreshingLocks || document.visibilityState !== 'visible') {return}
      refreshingLocks = true
      try {
        await refreshEmployees()
      } catch {
        // Retain the last result and retry on the next tick.
      } finally {
        refreshingLocks = false
      }
    }
    const timer = window.setInterval(() => { void refreshLocks() }, 10_000)
    const onVisible = () => { void refreshLocks() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refreshEmployees])

  const assignableRoles = useMemo(() => roles.filter(role => role.state === 1 && !isProtectedRole(role)), [roles])

  const [inviteTarget, setInviteTarget] = useState<EmployeeMember | null | undefined>(undefined)
  const inviteAvailability = useFeatureAvailability('employees.invite')
  const [roleTarget, setRoleTarget] = useState<EmployeeMember | null>(null)
  const [newRole, setNewRole] = useState('')
  const [confirm, setConfirm] = useState<Confirm>(null)
  const [historyTarget, setHistoryTarget] = useState<EmployeeMember | null>(null)
  const [showStoreActivity, setShowStoreActivity] = useState(false)
  const [accessTarget, setAccessTarget] = useState<EmployeeMember | null>(null)
  const { invitations, loading: historyLoading, error: historyError } = useEmployeeInvitations(historyTarget?.eId, !historyTarget)

  // Fila con una acción en curso (cambiar rol, suspender, quitar…).
  const busyId = actions.loading ? (confirm?.employee.eId ?? roleTarget?.eId ?? null) : null

  useEffect(() => {
    if (confirm?.kind !== 'unlock' || actions.loading) {return}
    const latest = employeesById.get(confirm.employee.eId)
    if (!latest || activeLocks(latest, now).length === 0) {setConfirm(null)}
  }, [actions.loading, confirm, employeesById, now])

  const clearFilters = () => {
    setSearchResetKey(previous => previous + 1)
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
      if (kind === 'unlock') {
        const latest = employeesById.get(employee.eId)
        const result = latest && activeLocks(latest, Date.now()).length > 0
          ? await actions.unlockAccess(employee.eId)
          : null
        if (!result?.affectedCount) {
          setConfirm(null)
          sendNotification({ title: 'Empleados', description: 'El empleado ya no tiene un bloqueo activo.', backgroundColor: 'success' })
          return
        }
      }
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
    const items: EmployeeRowAction[] = []
    const add = (column: number, id: string, label: string, icon: string, run: () => void, danger = false) =>
      items.push({ column, id, label, icon, run, danger })
    const confirmAction = (kind: NonNullable<Confirm>['kind']) => () => setConfirm({ kind, employee })

    if (can('employees', 'read')) {
      add(1, 'profile', 'Ver perfil', 'IconUser', () => router.push(`/management/employees/${encodeURIComponent(employee.eId)}`))
    }

    if (viewerIsOwner && activeLocks(employee, now).length > 0) {
      add(5, 'unlock', 'Desbloquear acceso', 'IconFingerPrint', confirmAction('unlock'))
    }

    if (!employee.isOwner && !employee.isSelf) {
      if (employee.status === 'INVITED') {
        if (canInvite) {add(3, 'resend', 'Reenviar invitación', 'IconSendMessage', () => setInviteTarget(employee))}
        if (canUpdate) {add(6, 'revoke', 'Revocar invitación', 'IconCancel', confirmAction('revoke'), true)}
      } else {
        if (employee.status === 'REVOKED' && canInvite && employee.email) {
          add(3, 'invite-again', 'Volver a invitar', 'IconSendMessage', () => setInviteTarget(employee))
        }
        if (canUpdate) {
          add(2, 'role', 'Cambiar rol', 'IconShield', () => {
            setRoleTarget(employee)
            setNewRole(employee.role?.idRole ?? '')
          })
          if (employee.status === 'ACTIVE') {
            add(3, 'access', 'Acceso temporal (QR)', 'IconQrCode', () => setAccessTarget(employee))
            add(4, 'suspend', 'Suspender acceso', 'IconLock', confirmAction('suspend'))
          }
          if (employee.status === 'SUSPENDED') {
            add(4, 'reactivate', 'Reactivar acceso', 'IconReload', confirmAction('reactivate'))
          }
        }
        if (canDelete) {add(6, 'remove', 'Quitar del comercio', 'IconDelete', confirmAction('remove'), true)}
      }
    }

    const accessExplanation = employee.isOwner
      ? (employee.isSelf ? 'Tu acceso de propietario está protegido.' : 'El acceso del propietario está protegido.')
      : (employee.isSelf ? 'No puedes modificar tu propio acceso.' : null)
    const accessNote = accessExplanation && (
      <span className={styles.employee_access_note}>
        <span aria-hidden='true'><Icon icon='IconInfo' color='currentColor' size={14} /></span>
        <span>{accessExplanation}</span>
      </span>
    )
    if (!items.length) {return accessNote}
    items.sort((left, right) => left.column - right.column)
    const controls = (
      <fieldset aria-label={`Acciones de ${who}`} className={accessExplanation ? styles.protected_actions : compact ? styles.named_actions : styles.row_actions}
        disabled={busyId === employee.eId}>
        {items.map(action => (
          <EmployeeActionButton action={action} compact={compact || Boolean(accessExplanation)} employeeName={who} key={action.id} />
        ))}
      </fieldset>
    )

    const actionList = compact ? (
      <details className={styles.employee_actions}>
        <summary aria-label={`Acciones de ${who}`}>
          Acciones <span aria-hidden='true'><Icon color='currentColor' icon='IconArrowBottom' size={12} /></span>
        </summary>
        {controls}
      </details>
    ) : controls

    return accessNote ? <div className={styles.employee_access_actions}>{accessNote}{actionList}</div> : actionList
  }

  const renderCell = (columnKey: string, employee: EmployeeMember) => {
    switch (columnKey) {
      case 'employee': {
        // Sin nombre: se usa la parte local del correo y el correo completo va debajo.
        const display = employee.name || employee.email?.split('@')[0] || '—'
        const phone = employee.phone ? `+${employee.phone}` : null
        return (
          <div className={styles.person}>
            <span
              aria-hidden='true'
              className={styles.avatar}
              style={{ '--avatar-hue': hueOf(employee.eId) } as React.CSSProperties}
            >
              {initialsOf(display)}
            </span>
            <div className={styles.person_text}>
              <span className={styles.person_name}>
                <Text customSize='0.875rem' truncate={!compact} weight={600}>{display}</Text>
                {employee.isSelf && (
                  <Tag label='Tú · Sesión actual' size='xs' rounded='full' color='primary' backgroundColor='primary-light' className={styles.self_tag} />
                )}
                {employee.isOwner && <span className={`${styles.badge} ${styles.badge_owner}`}>Propietario</span>}
              </span>
              {(employee.email || phone) && (
                <div className={styles.employee_contacts}>
                  {employee.email && (
                    <CopyToClipboard compact copiedMessage='Correo copiado' label={`Copiar correo de ${display}`} text={employee.email} />
                  )}
                  {phone && (
                    <CopyToClipboard compact copiedMessage='Teléfono copiado' label={`Copiar teléfono de ${display}`} text={phone} />
                  )}
                </div>
              )}
            </div>
          </div>
        )
      }
      case 'role': {
        const role = employee.role?.name
          ? <span className={styles.role_pill}>{employee.role.name}</span>
          : <span className={styles.muted}>Sin rol</span>
        return employee.isSelf ? (
          <span className={styles.self_role}>
            <span>Tu rol en este comercio</span>
            {role}
          </span>
        ) : role
      }
      case 'status': {
        const statusInfo = EMPLOYEE_STATUS_LABEL[employee.status] ?? EMPLOYEE_STATUS_LABEL.ACTIVE
        const locks = activeLocks(employee, now)
        const revoked = employee.status === 'REVOKED'
        if (locks.length === 0 && !revoked) {
          return <StatusTag label={statusInfo.label} size='sm' tone={statusInfo.tone} />
        }
        const until = Math.max(...locks.map(lock => new Date(lock.retryAt).getTime()))
        const reasons = locks.map(lock => LOCK_REASON_LABEL[lock.reason] ?? lock.reason).join(' y ')
        return (
          <div className={styles.status_stack}>
            <StatusTag label={statusInfo.label} size='sm' tone={statusInfo.tone} />
            {revoked && <span className={styles.revoked_hint}>Necesita una invitación nueva para entrar.</span>}
            {locks.length > 0 && <span
              className={styles.lock_hint}
              title={`Bloqueado por ${reasons}. Puede reintentar en ${formatRemaining(until - now)}. Ingresar con Google sigue disponible.`}
            >
              <StatusTag label={`Bloqueado · ${formatRemaining(until - now)}`} size='sm' tone='failed' />
            </span>}
          </div>
        )
      }
      case 'invitation': {
        const invitation = employee.lastInvitation
        if (!invitation) {return <span className={styles.muted}>—</span>}
        const sentAt = invitation.sentAt ?? invitation.createdAt
        const quota = employee.status === 'INVITED' ? invitationQuotaLabel(employee, now) : null
        return (
          <button
            className={styles.invitation}
            aria-label={`Ver historial de invitaciones de ${employee.name ?? employee.email ?? 'empleado'}`}
            title={`Ver historial · ${formatDateTime(sentAt)}${quota ? ` · ${quota.text}` : ''}`}
            type='button'
            onClick={() => setHistoryTarget(employee)}
          >
            <Icon
              color={getGlobalStyle('--color-icons-gray')}
              icon={invitation.channel === 'WHATSAPP' ? 'IconWhatsApp' : 'IconEmail'}
              size={16}
            />
            <span className={styles.person_text}>
              <Text customSize='0.8125rem' weight={500}>
                {CHANNEL_LABEL[invitation.channel]} · {INVITATION_STATUS_LABEL[invitation.status] ?? invitation.status}
              </Text>
              <Text color='gray-dark' customSize='0.6875rem'>{relativeTime(sentAt)}</Text>
              {quota && (
                <span className={quota.exhausted ? styles.quota_exhausted : styles.quota_hint}>{quota.text}</span>
              )}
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
            <SearchBar
              key={searchResetKey}
              margin='0'
              padding='0'
              placeholder='Buscar empleados'
              handleChange={value => setSearchDraft(value)}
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
            <Button
              primary
              type='button'
              disabled={!inviteAvailability.available}
              title={inviteAvailability.reason ?? undefined}
              aria-describedby={inviteAvailability.reason ? 'employees-invite-locked' : undefined}
              onClick={() => setInviteTarget(null)}
            >
              Invitar empleado
            </Button>
          )}
          {canInvite && inviteAvailability.reason && <span id='employees-invite-locked' className={styles.muted}>{inviteAvailability.reason}</span>}
        </div>
      </div>
      {canInvite && inviteAvailability.grace && <FeatureEligibilityNotice feature={inviteAvailability.grace} />}

      <div className={styles.results_bar} aria-live='polite'>
        <span className={styles.muted}>
          {typing || loading
            ? (typing || search ? 'Buscando…' : 'Cargando…')
            : `${pagination.totalRecords} ${pagination.totalRecords === 1 ? 'empleado' : 'empleados'}${hasFilters ? (pagination.totalRecords === 1 ? ' encontrado' : ' encontrados') : ''}`}
        </span>
        {(typing || loading) && <span className={styles.spinner} aria-hidden='true' />}
      </div>

      {!viewerIsOwner && employees.some(employee => employee.isSelf) && (
        <p className={styles.account_access_hint}>
          Las acciones dependen de tu cuenta activa. Si tienes vinculada la cuenta propietaria, selecciónala en <strong>Comercio</strong>.
        </p>
      )}

      <div className={styles.table_card} aria-busy={loading} ref={list}>
        {refreshing && <div className={styles.progress} role='progressbar' aria-label='Actualizando empleados' />}
        <div className={refreshing ? styles.tbody_refreshing : undefined}>
          {compact ? (
            <ul aria-label='Lista de empleados' className={styles.employee_list} role='list'>
              {initialLoading ? SKELETON_ROWS.map(row => (
                <li aria-hidden='true' className={styles.employee_card} key={row.eId}>
                  <span className={`${styles.skeleton} ${styles.skeleton_pill}`} />
                  <span className={styles.skeleton} />
                  <span className={styles.skeleton} />
                </li>
              )) : employees.map(employee => (
                <li aria-busy={busyId === employee.eId} className={styles.employee_card} key={employee.eId}>
                  {renderCell('employee', employee)}
                  <div className={styles.employee_meta}>
                    {renderCell('role', employee)}
                    {renderCell('status', employee)}
                  </div>
                  {employee.lastInvitation && (
                    <div className={styles.employee_invitation}>
                      <span className={styles.muted}>Última invitación</span>
                      {renderCell('invitation', employee)}
                    </div>
                  )}
                  {renderActions(employee)}
                </li>
              ))}
            </ul>
          ) : (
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
          )}
        </div>

        {!loading && employees.length === 0 && (
          <div className={styles.empty_state} aria-live='polite'>
            <EmptyData
              variant={hasFilters ? 'surprised' : 'sleeping'}
              height={260}
              width={260}
              title={hasFilters ? 'Sin resultados' : 'No hay empleados'}
              description={hasFilters
                ? 'Ningún empleado coincide con la búsqueda o el estado seleccionado.'
                : canInvite ? 'Invita a tu equipo por correo o WhatsApp.' : 'Aún no hay empleados en este comercio.'}
              showAction={hasFilters}
              actionLabel='Limpiar filtros'
              onClick={clearFilters}
            />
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

      {/* En <body>: el `container` de la página atrapa el `position: fixed` y el fondo no cubre la pantalla. */}
      {typeof document !== 'undefined' && createPortal(
        <div className={styles.dialogs}>
          <InviteEmployeeModal
            employee={inviteTarget ?? null}
            roles={assignableRoles}
            onCreateRole={onCreateRole}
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

          <EmployeeHistoryModal employee={historyTarget} invitations={invitations}
            loading={historyLoading} error={historyError} onClose={() => setHistoryTarget(null)} />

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
        </div>,
        document.body
      )}
    </section>
  )
}
